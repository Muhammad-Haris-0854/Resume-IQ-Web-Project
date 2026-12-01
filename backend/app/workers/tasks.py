"""Background jobs.

Each task takes ids, re-reads state and no-ops when the work is already terminal, so retries and
duplicate deliveries are safe.
"""

from __future__ import annotations

from celery import Task

from app.core.config import get_settings
from app.core.errors import Unprocessable
from app.core.logging import get_logger
from app.repositories.base import Repositories
from app.repositories.supabase_repo import build_repositories
from app.services.ai import AIProvider, build_provider
from app.services.analysis import run_analysis
from app.services.extraction import extract_document
from app.services.job_match import compute_match, parse_job_description
from app.services.normalizer import normalise
from app.services.pdf import render_pdf
from app.services.taxonomy_catalog import CATALOG
from app.workers.celery_app import celery_app

logger = get_logger(__name__)


class BaseTask(Task):
    autoretry_for = (Exception,)
    dont_autoretry_for = (Unprocessable,)
    retry_backoff = True
    retry_backoff_max = 300
    retry_jitter = True
    max_retries = 3


def _notify(repos: Repositories, user_id: str, *, type: str, title: str, body: str | None = None, link: str | None = None) -> None:
    try:
        repos.users.create_notification(user_id, type=type, title=title, body=body, link=link)
    except Exception:
        logger.warning("notification_write_failed", extra={"extra_fields": {"type": type}})


def run_extract_resume(
    repos: Repositories, resume_id: str, version_id: str, *, ocr_enabled: bool = True
) -> dict[str, str]:
    version = repos.resumes.get_version(version_id)
    if not version:
        return {"status": "missing"}
    if version.get("extracted"):
        repos.resumes.update_by_id(resume_id, {"status": "extracted"})
        return {"status": "already_extracted"}

    repos.resumes.update_by_id(resume_id, {"status": "extracting"})
    try:
        data = repos.storage.download("resumes", version["storage_path"])
        result = extract_document(data, version["mime_type"], ocr_enabled=ocr_enabled)
        extracted = normalise(result.text, result.page_count)
        repos.resumes.update_version(
            version_id,
            {
                "raw_text": result.text,
                "extracted": extracted,
                "page_count": result.page_count,
                "extraction_method": result.method,
            },
        )
        repos.resumes.update_by_id(resume_id, {"status": "extracted"})
        return {"status": "extracted", "method": result.method}
    except Unprocessable as exc:
        logger.warning(
            "extraction_unprocessable",
            extra={"extra_fields": {"resume_id": resume_id, "code": exc.code}},
        )
        repos.resumes.update_by_id(resume_id, {"status": "failed"})
        return {"status": "failed", "code": exc.code}
    except Exception:
        repos.resumes.update_by_id(resume_id, {"status": "failed"})
        raise


@celery_app.task(bind=True, base=BaseTask, name="resumeiq.extract_resume")
def extract_resume(self: Task, resume_id: str, version_id: str) -> dict[str, str]:
    settings = get_settings()
    repos = build_repositories()
    return run_extract_resume(repos, resume_id, version_id, ocr_enabled=settings.ocr_enabled)


@celery_app.task(bind=True, base=BaseTask, name="resumeiq.analyse_resume")
def analyse_resume(self: Task, analysis_id: str) -> dict[str, str]:
    repos = build_repositories()
    weights = _scoring_weights(repos)
    run_analysis(repos, analysis_id=analysis_id, provider=build_provider(), weights=weights)
    return {"status": "ready"}


def run_match_job(repos: Repositories, match_id: str, provider: AIProvider) -> dict[str, str]:
    match = repos.jobs.get_match_by_id(match_id)
    if not match or match.get("status") in {"ready", "failed"}:
        return {"status": "skipped"}
    repos.jobs.update_match(match_id, {"status": "running"})
    try:
        version = repos.resumes.get_version(match["resume_version_id"])
        description = repos.jobs.get_description(match["user_id"], match["job_description_id"])
        if not version or not description:
            raise ValueError("missing resume version or job description")
        parsed = description.get("parsed") or parse_job_description(
            description["raw_text"], provider, CATALOG
        )
        result = compute_match(
            resume_text=version.get("raw_text") or "",
            extracted=version.get("extracted") or {},
            parsed=parsed,
            catalog=CATALOG,
        )
        repos.jobs.update_match(
            match_id,
            {
                "status": "ready",
                "match_score": result["match_score"],
                "matched": result["matched"],
                "partial": result["partial"],
                "missing": result["missing"],
                "recommendations": result["recommendations"],
            },
        )
        _notify(
            repos,
            match["user_id"],
            type="job_match.ready",
            title=f"Job match complete ({result['match_score']}%)",
            body=description.get("title") or "Your job description comparison is ready.",
            link="/job-match",
        )
        return {"status": "ready", "score": str(result["match_score"])}
    except Exception as exc:
        repos.jobs.update_match(match_id, {"status": "failed", "error_message": str(exc)[:400]})
        raise


@celery_app.task(bind=True, base=BaseTask, name="resumeiq.match_job")
def match_job(self: Task, match_id: str) -> dict[str, str]:
    repos = build_repositories()
    return run_match_job(repos, match_id, build_provider())


def run_export_resume(repos: Repositories, generated_id: str) -> dict[str, str]:
    generated = repos.generated.get_by_id(generated_id)
    if not generated:
        return {"status": "missing"}
    repos.generated.update_by_id(generated_id, {"status": "running"})
    try:
        template = repos.templates.get(generated["template_id"]) or {}
        pdf = render_pdf(generated["content"], template)
        path = f"{generated['user_id']}/{generated_id}.pdf"
        repos.storage.upload("generated", path, pdf, "application/pdf")
        repos.generated.update_by_id(
            generated_id, {"status": "ready", "pdf_storage_path": path}
        )
        _notify(
            repos,
            generated["user_id"],
            type="export.ready",
            title="Resume PDF ready",
            body=f"{generated.get('title', 'Resume')} has finished rendering.",
            link=f"/builder/{generated_id}",
        )
        return {"status": "ready", "path": path}
    except Exception as exc:
        repos.generated.update_by_id(generated_id, {"status": "failed"})
        raise exc


@celery_app.task(bind=True, base=BaseTask, name="resumeiq.export_resume")
def export_resume(self: Task, generated_id: str) -> dict[str, str]:
    repos = build_repositories()
    return run_export_resume(repos, generated_id)


def _scoring_weights(repos: Repositories) -> dict[str, int]:
    from app.models.enums import DEFAULT_WEIGHTS

    setting = repos.admin.get_setting("scoring_weights")
    if not setting:
        return DEFAULT_WEIGHTS
    value = setting.get("value") or {}
    try:
        resolved = {key: int(value[key]) for key in DEFAULT_WEIGHTS}
    except (KeyError, TypeError, ValueError):
        return DEFAULT_WEIGHTS
    return resolved if sum(resolved.values()) == 100 else DEFAULT_WEIGHTS

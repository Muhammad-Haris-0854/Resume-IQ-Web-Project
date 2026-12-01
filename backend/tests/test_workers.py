from __future__ import annotations

import fitz

from app.services.ai.deterministic import DeterministicProvider
from app.services.builder import empty_content
from app.workers.tasks import run_export_resume, run_extract_resume, run_match_job
from tests.conftest import RESUME_TEXT, TPL_ATS, USER_ID


def _pdf_bytes(text: str = RESUME_TEXT) -> bytes:
    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((56, 72), text[:1500], fontsize=9)
    data = doc.tobytes()
    doc.close()
    return data


def test_extract_resume_updates_status_and_version(repos):
    resume = repos.resumes.create(user_id=USER_ID, payload={"title": "CV", "status": "uploaded"})
    path = f"{USER_ID}/{resume['id']}/1.pdf"
    repos.storage.upload("resumes", path, _pdf_bytes(), "application/pdf")
    version = repos.resumes.add_version(
        resume["id"],
        {
            "version": 1,
            "storage_path": path,
            "file_name": "cv.pdf",
            "mime_type": "application/pdf",
            "size_bytes": 1000,
        },
    )

    result = run_extract_resume(repos, resume["id"], version["id"], ocr_enabled=False)
    assert result["status"] == "extracted"
    assert repos.resumes.get(USER_ID, resume["id"])["status"] == "extracted"
    assert repos.resumes.get_version(version["id"])["extracted"]["email"] == "haris@example.com"


def test_reprocess_resets_status_when_already_extracted(repos):
    resume = repos.resumes.create(user_id=USER_ID, payload={"title": "CV", "status": "extracting"})
    version = repos.resumes.add_version(
        resume["id"],
        {
            "version": 1,
            "storage_path": "p",
            "file_name": "cv.pdf",
            "mime_type": "application/pdf",
            "size_bytes": 1000,
            "extracted": {"email": "a@b.com"},
        },
    )

    result = run_extract_resume(repos, resume["id"], version["id"])
    assert result["status"] == "already_extracted"
    assert repos.resumes.get(USER_ID, resume["id"])["status"] == "extracted"


def test_extract_resume_marks_failed_on_corrupted_pdf(repos):
    resume = repos.resumes.create(user_id=USER_ID, payload={"title": "Bad", "status": "uploaded"})
    path = f"{USER_ID}/{resume['id']}/1.pdf"
    repos.storage.upload("resumes", path, b"%PDF-broken", "application/pdf")
    version = repos.resumes.add_version(
        resume["id"],
        {
            "version": 1,
            "storage_path": path,
            "file_name": "bad.pdf",
            "mime_type": "application/pdf",
            "size_bytes": 11,
        },
    )

    result = run_extract_resume(repos, resume["id"], version["id"], ocr_enabled=False)
    assert result["status"] == "failed"
    assert repos.resumes.get(USER_ID, resume["id"])["status"] == "failed"


def test_run_match_job_completes_and_notifies(repos):
    resume = repos.resumes.create(user_id=USER_ID, payload={"title": "CV", "status": "extracted"})
    version = repos.resumes.add_version(
        resume["id"],
        {
            "version": 1,
            "storage_path": "p",
            "file_name": "cv.pdf",
            "mime_type": "application/pdf",
            "size_bytes": 500,
            "raw_text": RESUME_TEXT,
            "extracted": {"years_experience": 3.0},
        },
    )
    jd = repos.jobs.create_description(
        USER_ID,
        {
            "title": "Frontend Engineer",
            "company": "Acme",
            "raw_text": "Requirements: React, JavaScript, TypeScript, Git with 2+ years experience.",
            "parsed": None,
        },
    )
    match = repos.jobs.create_match(
        USER_ID,
        {"resume_version_id": version["id"], "job_description_id": jd["id"], "status": "queued"},
    )

    result = run_match_job(repos, match["id"], DeterministicProvider())
    assert result["status"] == "ready"
    updated = repos.jobs.get_match(USER_ID, match["id"])
    assert updated["status"] == "ready"
    assert updated["match_score"] is not None
    assert any(n["type"] == "job_match.ready" for n in repos.users.list_notifications(USER_ID))


def test_run_export_resume_renders_pdf_and_notifies(repos):
    content = empty_content("Muhammad Haris", "haris@example.com")
    content["summary"] = "R&D engineer with <10ms latency systems & TypeScript."
    gen = repos.generated.create(
        USER_ID,
        {
            "template_id": TPL_ATS,
            "title": "Export CV",
            "content": content,
            "version": 1,
            "status": "queued",
        },
    )

    result = run_export_resume(repos, gen["id"])
    assert result["status"] == "ready"
    saved = repos.generated.get(USER_ID, gen["id"])
    assert saved["status"] == "ready"
    assert ("generated", saved["pdf_storage_path"]) in repos.storage.objects
    assert any(n["type"] == "export.ready" for n in repos.users.list_notifications(USER_ID))

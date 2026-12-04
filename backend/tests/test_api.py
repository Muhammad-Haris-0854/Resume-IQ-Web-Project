from __future__ import annotations

import fitz

from app.services.normalizer import normalise
from tests.conftest import DOM_REACT, RESUME_TEXT, TPL_ATS, TPL_PREMIUM


def _pdf() -> bytes:
    document = fitz.open()
    page = document.new_page()
    page.insert_text((56, 72), RESUME_TEXT[:1500], fontsize=9)
    data = document.tobytes()
    document.close()
    return data


def _upload(client, name="resume.pdf"):
    return client.post(
        "/v1/resumes",
        files={"file": (name, _pdf(), "application/pdf")},
        data={"title": "Frontend resume", "career_domain_id": DOM_REACT},
    )


def test_me_returns_profile_and_entitlements(client):
    response = client.get("/v1/me")
    assert response.status_code == 200
    body = response.json()
    assert body["profile"]["plan"] == "free"
    assert body["entitlements"]["analysis_quota"] == 10000
    assert body["entitlements"]["analyses_remaining"] == 10000
    assert body["entitlements"]["features"]["jd_matching"] is True


def test_upload_rejects_non_pdf(client):
    response = client.post(
        "/v1/resumes", files={"file": ("resume.txt", b"just text", "text/plain")}
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "UNSUPPORTED_FORMAT"


def test_upload_creates_resume_and_version(client, repos):
    response = _upload(client)
    assert response.status_code == 202, response.text
    body = response.json()
    assert body["status"] == "uploaded"
    versions = repos.resumes.list_versions(body["id"])
    assert len(versions) == 1
    assert ("resumes", versions[0]["storage_path"]) in repos.storage.objects


def test_resume_list_and_detail(client):
    resume_id = _upload(client).json()["id"]
    listing = client.get("/v1/resumes").json()
    assert listing["total"] == 1
    detail = client.get(f"/v1/resumes/{resume_id}").json()
    assert len(detail["versions"]) == 1


def test_download_returns_signed_url(client):
    resume_id = _upload(client).json()["id"]
    response = client.get(f"/v1/resumes/{resume_id}/download")
    assert response.status_code == 200
    assert response.json()["url"].startswith("https://storage.test/resumes/")


def test_analysis_requires_extracted_text(client):
    resume_id = _upload(client).json()["id"]
    version_id = client.get(f"/v1/resumes/{resume_id}").json()["versions"][0]["id"]
    response = client.post(
        "/v1/analyses",
        json={"resume_version_id": version_id, "career_domain_id": DOM_REACT},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "EXTRACTION_PENDING"


def test_analysis_quota_is_enforced(client, repos):
    from app.api.deps import get_entitlements
    from app.models.enums import PlanCode
    from app.services.entitlements import Entitlements

    resume_id = _upload(client).json()["id"]
    version_id = client.get(f"/v1/resumes/{resume_id}").json()["versions"][0]["id"]
    repos.resumes.versions[version_id]["extracted"] = normalise(RESUME_TEXT)
    repos.resumes.versions[version_id]["raw_text"] = RESUME_TEXT

    payload = {"resume_version_id": version_id, "career_domain_id": DOM_REACT}
    for _ in range(6):
        resp = client.post("/v1/analyses", json=payload)
        assert resp.status_code == 202

    # Finite entitlement guard still rejects when quota is exhausted.
    client.app.dependency_overrides[get_entitlements] = lambda: Entitlements(
        plan=PlanCode.FREE,
        features={"priority_queue": False},
        analysis_quota=2,
        analyses_used=2,
        max_resumes=5,
    )
    try:
        blocked = client.post("/v1/analyses", json=payload)
        assert blocked.status_code == 429
        assert blocked.json()["error"]["code"] == "QUOTA_EXCEEDED"
    finally:
        client.app.dependency_overrides.pop(get_entitlements, None)


def test_analysis_detail_is_scoped_to_owner(client, repos):
    resume_id = _upload(client).json()["id"]
    version_id = client.get(f"/v1/resumes/{resume_id}").json()["versions"][0]["id"]
    repos.resumes.versions[version_id]["extracted"] = normalise(RESUME_TEXT)
    repos.resumes.versions[version_id]["raw_text"] = RESUME_TEXT
    analysis_id = client.post(
        "/v1/analyses", json={"resume_version_id": version_id, "career_domain_id": DOM_REACT}
    ).json()["id"]

    assert client.get(f"/v1/analyses/{analysis_id}").status_code == 200

    repos.analyses.rows[analysis_id]["user_id"] = "someone-else"
    assert client.get(f"/v1/analyses/{analysis_id}").status_code == 404


def test_unknown_domain_is_rejected(client):
    resume_id = _upload(client).json()["id"]
    version_id = client.get(f"/v1/resumes/{resume_id}").json()["versions"][0]["id"]
    response = client.post(
        "/v1/analyses",
        json={"resume_version_id": version_id, "career_domain_id": "00000000-0000-0000-0000-000000000000"},
    )
    assert response.status_code == 422


def test_admin_endpoints_reject_normal_users(client):
    for path in ("/v1/admin/metrics", "/v1/admin/users", "/v1/admin/settings/scoring"):
        response = client.get(path)
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "FORBIDDEN"


def test_admin_can_read_metrics(admin_client):
    response = admin_client.get("/v1/admin/metrics")
    assert response.status_code == 200
    assert response.json()["total_users"] == 1


def test_templates_mark_locked_tiers(client):
    from app.api.deps import get_entitlements
    from app.models.enums import PlanCode
    from app.services.entitlements import Entitlements

    rows = client.get("/v1/templates").json()
    by_slug = {row["slug"]: row for row in rows}
    assert by_slug["ats-friendly"]["locked"] is False
    assert by_slug["experienced-professional"]["locked"] is False

    client.app.dependency_overrides[get_entitlements] = lambda: Entitlements(
        plan=PlanCode.FREE,
        features={"templates": ["ats-friendly"]},
        analysis_quota=2,
        analyses_used=0,
        max_resumes=2,
    )
    try:
        restricted = {row["slug"]: row for row in client.get("/v1/templates").json()}
        assert restricted["ats-friendly"]["locked"] is False
        assert restricted["experienced-professional"]["locked"] is True
    finally:
        client.app.dependency_overrides.pop(get_entitlements, None)


def test_builder_blocks_locked_template(client):
    from app.api.deps import get_entitlements
    from app.models.enums import PlanCode
    from app.services.entitlements import Entitlements

    client.app.dependency_overrides[get_entitlements] = lambda: Entitlements(
        plan=PlanCode.FREE,
        features={"templates": ["ats-friendly"]},
        analysis_quota=2,
        analyses_used=0,
        max_resumes=2,
    )
    try:
        response = client.post(
            "/v1/generated-resumes",
            json={"template_id": TPL_PREMIUM, "title": "Senior CV"},
        )
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "TEMPLATE_LOCKED"
    finally:
        client.app.dependency_overrides.pop(get_entitlements, None)


def test_builder_autosave_and_export(client):
    created = client.post(
        "/v1/generated-resumes",
        json={"template_id": TPL_ATS, "title": "Frontend CV"},
    )
    assert created.status_code == 201
    generated_id = created.json()["id"]
    content = created.json()["content"]
    content["full_name"] = "Muhammad Haris"
    content["summary"] = "Frontend developer focused on accessible interfaces."

    saved = client.put(f"/v1/generated-resumes/{generated_id}", json=content)
    assert saved.status_code == 200
    assert saved.json()["version"] == 2

    exported = client.post(f"/v1/generated-resumes/{generated_id}/export")
    assert exported.status_code == 202


def test_job_matching_is_unlocked_free_and_respects_feature_flag(client, repos):
    from app.api.deps import get_entitlements
    from app.models.enums import PlanCode
    from app.services.entitlements import Entitlements

    resume_id = _upload(client).json()["id"]
    version_id = client.get(f"/v1/resumes/{resume_id}").json()["versions"][0]["id"]
    repos.resumes.versions[version_id]["extracted"] = normalise(RESUME_TEXT)
    repos.resumes.versions[version_id]["raw_text"] = RESUME_TEXT

    allowed_resp = client.post(
        "/v1/job-matches",
        json={"resume_version_id": version_id, "raw_text": "We need React and TypeScript experience. " * 3},
    )
    assert allowed_resp.status_code == 202

    client.app.dependency_overrides[get_entitlements] = lambda: Entitlements(
        plan=PlanCode.FREE,
        features={"jd_matching": False},
        analysis_quota=2,
        analyses_used=0,
        max_resumes=2,
    )
    try:
        response = client.post(
            "/v1/job-matches",
            json={"resume_version_id": version_id, "raw_text": "We need React and TypeScript experience. " * 3},
        )
        assert response.status_code == 403
        assert response.json()["error"]["code"] == "PLAN_UPGRADE_REQUIRED"
    finally:
        client.app.dependency_overrides.pop(get_entitlements, None)


def test_delete_resume_is_soft_and_scoped(client, repos):
    resume_id = _upload(client).json()["id"]
    assert client.delete(f"/v1/resumes/{resume_id}").status_code == 204
    assert client.get(f"/v1/resumes/{resume_id}").status_code == 404
    assert repos.resumes.rows[resume_id]["deleted_at"] is not None


def test_builder_delete_removes_resume_and_pdf(client, repos):
    created = client.post(
        "/v1/generated-resumes",
        json={"template_id": TPL_ATS, "title": "Disposable CV"},
    ).json()
    gen_id = created["id"]
    repos.storage.upload("generated", f"{created['id']}.pdf", b"%PDF-1.4", "application/pdf")
    repos.generated.update("11111111-1111-1111-1111-111111111111", gen_id, {"pdf_storage_path": f"{gen_id}.pdf"})

    deleted = client.delete(f"/v1/generated-resumes/{gen_id}")
    assert deleted.status_code == 204
    assert client.get(f"/v1/generated-resumes/{gen_id}").status_code == 404
    assert ("generated", f"{gen_id}.pdf") not in repos.storage.objects


def test_notifications_list_and_mark_read(client, repos):
    uid = "11111111-1111-1111-1111-111111111111"
    note = repos.users.create_notification(uid, type="analysis.ready", title="Done", link="/analyses/1")
    listing = client.get("/v1/me/notifications")
    assert listing.status_code == 200
    assert len(listing.json()["items"]) == 1

    marked = client.post(f"/v1/me/notifications/{note['id']}/read")
    assert marked.status_code == 200
    assert marked.json()["read_at"] is not None


def test_account_export_and_delete_cleans_storage(client, repos):
    resume_id = _upload(client).json()["id"]
    exported = client.post("/v1/me/export")
    assert exported.status_code == 200
    assert "url" in exported.json()

    created = client.post(
        "/v1/generated-resumes",
        json={"template_id": TPL_ATS, "title": "My CV"},
    ).json()
    repos.storage.upload("generated", f"{created['id']}.pdf", b"%PDF-1.4", "application/pdf")
    repos.generated.update("11111111-1111-1111-1111-111111111111", created["id"], {"pdf_storage_path": f"{created['id']}.pdf"})

    deleted = client.delete("/v1/me")
    assert deleted.status_code == 204
    assert repos.resumes.rows[resume_id]["deleted_at"] is not None
    assert ("generated", f"{created['id']}.pdf") not in repos.storage.objects


def test_rate_limit_preserves_cors_headers(repos, monkeypatch):
    from fastapi.testclient import TestClient

    from app.api.deps import get_principal, get_repositories
    from app.core.config import get_settings
    from app.core.security import Principal
    from app.main import create_app

    monkeypatch.setenv("RATE_LIMIT_PER_MINUTE", "1")
    get_settings.cache_clear()
    try:
        app = create_app()
        app.dependency_overrides[get_repositories] = lambda: repos
        app.dependency_overrides[get_principal] = lambda: Principal(user_id="11111111-1111-1111-1111-111111111111")
        with TestClient(app) as limited:
            headers = {"Origin": "http://localhost:5173"}
            assert limited.get("/v1/me", headers=headers).status_code == 200
            second = limited.get("/v1/me", headers=headers)
            assert second.status_code == 429
            assert second.headers.get("access-control-allow-origin") == "http://localhost:5173"
            assert "retry-after" in second.headers
    finally:
        get_settings.cache_clear()


def test_compare_analyses_returns_dimension_deltas(client, repos):
    uid = "11111111-1111-1111-1111-111111111111"
    repos.users.update_profile(uid, {"plan": "pro"})
    resume_id = _upload(client).json()["id"]
    version_id = client.get(f"/v1/resumes/{resume_id}").json()["versions"][0]["id"]
    a1 = repos.analyses.create(
        {
            "user_id": uid,
            "resume_id": resume_id,
            "resume_version_id": version_id,
            "status": "ready",
            "overall_score": 60,
            "scores": [{"key": "keyword_match", "label": "Keyword Match", "score": 50, "weight": 20, "explanation": "x"}],
        }
    )
    a2 = repos.analyses.create(
        {
            "user_id": uid,
            "resume_id": resume_id,
            "resume_version_id": version_id,
            "status": "ready",
            "overall_score": 78,
            "scores": [{"key": "keyword_match", "label": "Keyword Match", "score": 80, "weight": 20, "explanation": "y"}],
        }
    )
    resp = client.get(f"/v1/analyses/{a1['id']}/compare/{a2['id']}")
    assert resp.status_code == 200
    body = resp.json()
    assert body["overall_delta"] == 18
    assert body["deltas"]["keyword_match"] == 30

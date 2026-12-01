from __future__ import annotations

import json

import httpx

from app.services.job_feed import _FEED_CACHE, find_related_jobs
from tests.conftest import DOM_REACT


def _fake_transport(remotive_jobs: list[dict], arbeitnow_jobs: list[dict], *, fail_remotive: bool = False):
    def handler(request: httpx.Request) -> httpx.Response:
        if "remotive.com" in str(request.url):
            if fail_remotive:
                return httpx.Response(503, text="upstream error")
            return httpx.Response(200, content=json.dumps({"jobs": remotive_jobs}))
        if "arbeitnow.com" in str(request.url):
            return httpx.Response(200, content=json.dumps({"data": arbeitnow_jobs}))
        return httpx.Response(404)

    return httpx.MockTransport(handler)


def test_find_related_jobs_ranks_strips_html_and_dedupes():
    _FEED_CACHE.clear()
    transport = _fake_transport(
        remotive_jobs=[
            {
                "id": 101,
                "url": "https://remotive.com/jobs/101",
                "title": "Senior React Frontend Developer",
                "company_name": "Acme Labs",
                "candidate_required_location": "Worldwide",
                "job_type": "full_time",
                "salary": "$120k - $150k",
                "tags": ["React", "TypeScript"],
                "publication_date": "2026-11-20T00:00:00",
                "description": "<p>We build modern <strong>React</strong> &amp; TypeScript apps with GraphQL.</p>",
            },
            {
                "id": 102,
                "url": "javascript:alert(1)",
                "title": "XSS Trap",
                "company_name": "Bad Corp",
                "description": "<p>React TypeScript</p>",
            },
        ],
        arbeitnow_jobs=[
            {
                "slug": "senior-react-acme",
                "url": "https://www.arbeitnow.com/jobs/1",
                "title": "Senior React Frontend Developer",
                "company_name": "Acme Labs",
                "remote": True,
                "location": "Berlin",
                "job_types": ["full-time"],
                "tags": ["React"],
                "description": "<p>Duplicate posting</p>",
            },
            {
                "slug": "chef-role",
                "url": "https://www.arbeitnow.com/jobs/2",
                "title": "Pastry Chef",
                "company_name": "Bakery",
                "remote": False,
                "location": "Munich",
                "tags": ["Baking"],
                "description": "<p>Croissants and bread</p>",
            },
            {
                "slug": "python-ui",
                "url": "https://www.arbeitnow.com/jobs/3",
                "title": "Frontend UI Engineer",
                "company_name": "Nordic Studio",
                "remote": True,
                "location": "Oslo",
                "job_types": ["contract"],
                "tags": ["TypeScript", "CSS"],
                "description": "<div>Looking for React, TypeScript and accessibility expertise.</div>",
            },
        ],
    )
    with httpx.Client(transport=transport) as stub:
        result = find_related_jobs(
            domain_name="Frontend React",
            detected_skills=["React", "TypeScript", "CSS"],
            listed_skills=["GraphQL"],
            limit=8,
            client=stub,
        )

    assert result["query"] == "Frontend React"
    assert len(result["items"]) == 2
    top = result["items"][0]
    assert top["title"] == "Senior React Frontend Developer"
    assert top["source"] == "Remotive"
    assert "<" not in top["description"]
    assert "React" in top["matched_skills"]
    assert top["match_score"] >= result["items"][1]["match_score"]
    assert len(result["search_links"]) == 4


def test_find_related_jobs_survives_feed_failure():
    _FEED_CACHE.clear()
    transport = _fake_transport(remotive_jobs=[], arbeitnow_jobs=[], fail_remotive=True)
    with httpx.Client(transport=transport) as stub:
        result = find_related_jobs(
            domain_name="Backend Python",
            detected_skills=["Python", "FastAPI"],
            listed_skills=[],
            client=stub,
        )
    assert result["items"] == []
    assert any(link["platform"] == "LinkedIn" for link in result["search_links"])


def test_related_job_posts_endpoint_returns_ranked_posts(client, repos, monkeypatch):
    from app.api.routes import analyses as analyses_route

    resume_resp = client.post(
        "/v1/resumes",
        files={
            "file": (
                "cv.pdf",
                __import__("tests.test_api", fromlist=["_pdf"])._pdf(),
                "application/pdf",
            )
        },
        data={"title": "Frontend CV", "career_domain_id": DOM_REACT},
    )
    resume_id = resume_resp.json()["id"]
    version_id = client.get(f"/v1/resumes/{resume_id}").json()["versions"][0]["id"]
    analysis = repos.analyses.create(
        {
            "user_id": "11111111-1111-1111-1111-111111111111",
            "resume_id": resume_id,
            "resume_version_id": version_id,
            "career_domain_id": DOM_REACT,
            "status": "ready",
            "overall_score": 82,
            "detected_skills": ["React", "TypeScript"],
            "scores": [],
        }
    )

    captured: dict[str, object] = {}

    def fake_find_related_jobs(*, domain_name, detected_skills, listed_skills, limit=8, client=None):
        captured["domain_name"] = domain_name
        captured["detected_skills"] = detected_skills
        captured["limit"] = limit
        return {
            "query": domain_name or "React",
            "items": [
                {
                    "id": "remotive-1",
                    "title": "React Developer",
                    "company": "Example Co",
                    "location": "Remote",
                    "job_type": "full time",
                    "salary": "$100k",
                    "url": "https://remotive.com/jobs/1",
                    "source": "Remotive",
                    "tags": ["React"],
                    "snippet": "Build React apps.",
                    "description": "Build React apps with TypeScript.",
                    "published_at": "2026-11-20",
                    "match_score": 88,
                    "matched_skills": ["React", "TypeScript"],
                }
            ],
            "search_links": [
                {"platform": "LinkedIn", "query": "React", "url": "https://www.linkedin.com/jobs/search/?keywords=React"}
            ],
        }

    monkeypatch.setattr(analyses_route, "find_related_jobs", fake_find_related_jobs)

    resp = client.get(f"/v1/analyses/{analysis['id']}/job-posts?limit=5")
    assert resp.status_code == 200
    body = resp.json()
    assert body["analysis_id"] == analysis["id"]
    assert captured["limit"] == 5
    assert captured["detected_skills"] == ["React", "TypeScript"]
    assert len(body["items"]) == 1
    assert body["items"][0]["company"] == "Example Co"
    assert len(body["search_links"]) == 1


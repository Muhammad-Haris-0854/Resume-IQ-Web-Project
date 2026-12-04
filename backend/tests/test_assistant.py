from __future__ import annotations

import json

import httpx

from app.core.config import Settings
from app.services import assistant as assistant_service
from tests.conftest import DOM_REACT, USER_ID


def test_assistant_chat_allows_anonymous_visitor(repos) -> None:
    from fastapi.testclient import TestClient

    from app.api.deps import get_repositories
    from app.main import create_app

    app = create_app()
    app.dependency_overrides[get_repositories] = lambda: repos
    with TestClient(app) as anon_client:
        resp = anon_client.post(
            "/v1/assistant/chat",
            json={"message": "How is my resume scored?", "history": [], "current_path": "/"},
        )
    assert resp.status_code == 200
    body = resp.json()
    assert "7 deterministic dimensions" in body["reply"]
    assert body["model"] == "resumeiq-instructor-fallback"
    assert any(s["to"] == "/resumes/upload" for s in body["suggestions"])


def test_assistant_chat_includes_signed_in_user_context(client, repos, monkeypatch) -> None:
    resume = repos.resumes.create(USER_ID, {"title": "React CV", "status": "extracted"})
    version = repos.resumes.add_version(resume["id"], {"version": 1, "file_name": "cv.pdf", "mime_type": "application/pdf", "size_bytes": 100, "storage_path": "p"})
    repos.analyses.create(
        {
            "user_id": USER_ID,
            "resume_id": resume["id"],
            "resume_version_id": version["id"],
            "career_domain_id": DOM_REACT,
            "status": "ready",
            "overall_score": 84,
            "scores": [],
        }
    )

    captured: dict[str, object] = {}

    def fake_reply(*, message, history, current_path=None, user_context="", settings=None):
        captured["message"] = message
        captured["user_context"] = user_context
        captured["current_path"] = current_path
        return assistant_service.AssistantChatOut(
            reply="Your latest score is 84/100.",
            suggestions=[assistant_service.AssistantSuggestionOut(label="Upload CV", to="/resumes/upload")],
            model="test-instructor",
        )

    from app.api.routes import assistant as assistant_route

    monkeypatch.setattr(assistant_route, "reply_as_instructor", fake_reply)

    resp = client.post(
        "/v1/assistant/chat",
        json={"message": "What should I do next?", "history": [], "current_path": "/dashboard"},
    )
    assert resp.status_code == 200
    assert "84/100" in str(captured["user_context"])
    assert captured["current_path"] == "/dashboard"


def test_assistant_gemini_sanitizes_invalid_routes(monkeypatch) -> None:
    class FakeClient:
        def __init__(self, timeout=None):
            self.timeout = timeout

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, params=None, json=None):  # noqa: A002
            del params, json
            payload = {
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": '{"reply": "Start with Mock Interview.", "suggestions": [{"label": "Bad", "to": "https://evil.test"}, {"label": "Mock Interview", "to": "/interview"}]}'
                                }
                            ]
                        }
                    }
                ]
            }
            return httpx.Response(200, content=json_lib.dumps(payload), request=httpx.Request("POST", url))

    json_lib = json
    monkeypatch.setattr(assistant_service.httpx, "Client", FakeClient)
    settings = Settings(
        environment="test",
        ai_provider="google",
        ai_model="gemini-3-flash-preview",
        ai_provider_api_key="dummy-key",
    )
    out = assistant_service.reply_as_instructor(
        message="How do I practice?",
        history=[],
        current_path="/",
        settings=settings,
    )
    assert out.reply == "Start with Mock Interview."
    assert [(s.label, s.to) for s in out.suggestions] == [("Mock Interview", "/interview")]

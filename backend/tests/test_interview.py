from __future__ import annotations

import json
import uuid
from unittest.mock import MagicMock

import httpx

from app.core.config import Settings
from app.services import interview as interview_service
from tests.conftest import USER_ID


def test_interview_start_requires_resume_context(client) -> None:
    response = client.post(
        "/v1/interview/start",
        json={"target_role": "Frontend Engineer", "interview_type": "mixed"},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "RESUME_CONTEXT_REQUIRED"


def test_interview_end_to_end_deterministic_flow(client, repos) -> None:
    # Seed a resume + version + analysis weakness for the current user
    resume = repos.resumes.create(
        USER_ID,
        {"title": "Fullstack CV", "status": "extracted", "source": "upload"},
    )
    version = repos.resumes.add_version(
        resume["id"],
        {
            "version": 1,
            "storage_path": "u/r/1.pdf",
            "file_name": "cv.pdf",
            "mime_type": "application/pdf",
            "size_bytes": 1024,
            "raw_text": "Built a real-time analytics dashboard using React, TypeScript, and FastAPI.",
            "extracted": {
                "skills": ["React", "TypeScript", "FastAPI"],
                "projects": ["Real-time Analytics Dashboard"],
                "weak_bullets": ["Worked on backend API endpoints"],
            },
        },
    )
    repos.resumes.update(USER_ID, resume["id"], {"current_version_id": version["id"]})
    analysis = repos.analyses.create(
        {
            "user_id": USER_ID,
            "resume_id": resume["id"],
            "resume_version_id": version["id"],
            "status": "ready",
            "weaknesses": ["Missing quantified latency metrics in FastAPI project"],
            "missing_keywords": ["Docker", "Redis"],
        }
    )
    repos.analyses.update(analysis["id"], {"status": "ready"})

    start_res = client.post(
        "/v1/interview/start",
        json={
            "resume_id": resume["id"],
            "target_role": "Senior Fullstack Engineer",
            "interview_type": "technical",
        },
    )
    assert start_res.status_code == 200
    start_data = start_res.json()
    assert "Real-time Analytics Dashboard" in start_data["resume_summary"]
    assert "Missing quantified latency metrics" in start_data["resume_summary"]
    assert start_data["opening_question"]

    telemetry = {
        "eye_contact_pct": 82.5,
        "posture_status": "Stable",
        "posture_score": 90.0,
        "engagement_label": "Confident & Engaged",
        "engagement_score": 85.0,
        "speaking_duration_sec": 28.0,
        "wpm": 136,
        "pause_count": 1,
        "filler_count": 2,
        "filler_words_found": ["um", "like"],
        "camera_active": True,
    }
    turn_res = client.post(
        "/v1/interview/turn",
        json={
            "target_role": "Senior Fullstack Engineer",
            "resume_summary": start_data["resume_summary"],
            "question_asked": start_data["opening_question"],
            "transcript": (
                "I architected the analytics dashboard in React with WebSockets and FastAPI, "
                "cutting query latency by 42 percent for 5000 daily active users."
            ),
            "telemetry": telemetry,
            "history": [{"role": "interviewer", "text": start_data["opening_question"]}],
            "turn_number": 1,
            "interview_type": "technical",
        },
    )
    assert turn_res.status_code == 200
    turn_data = turn_res.json()
    assert 0 <= turn_data["content_score"] <= 10
    assert 0 <= turn_data["confidence_score"] <= 10
    assert turn_data["spoken_response"]
    assert turn_data["behavioral_remark"]

    scorecard_res = client.post(
        "/v1/interview/scorecard",
        json={
            "target_role": "Senior Fullstack Engineer",
            "resume_summary": start_data["resume_summary"],
            "turns": [
                {
                    "question": start_data["opening_question"],
                    "answer": "I architected the analytics dashboard in React and FastAPI.",
                    "content_score": turn_data["content_score"],
                    "confidence_score": turn_data["confidence_score"],
                    "behavioral_remark": turn_data["behavioral_remark"],
                    "telemetry": telemetry,
                }
            ],
        },
    )
    assert scorecard_res.status_code == 200
    card = scorecard_res.json()
    assert 0 <= card["overall_readiness_score"] <= 100
    assert 0 <= card["technical_content_score"] <= 100
    assert 0 <= card["body_language_confidence_score"] <= 100
    assert card["telemetry_summary"]["avg_eye_contact_pct"] == 82
    assert card["telemetry_summary"]["total_filler_words"] == 2
    assert len(card["question_breakdowns"]) == 1
    assert card["question_breakdowns"][0]["stronger_sample_answer"]


def test_gemini_json_call_falls_back_on_404_and_raises_rate_limit(monkeypatch) -> None:
    settings = Settings(
        _env_file=None,
        environment="test",
        ai_provider="google",
        gemini_api_key="AIza-test-key",
        gemini_interview_model="gemini-3.8-flash",
        ai_model="gemini-3-flash-preview",
    )

    calls: list[str] = []

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url: str, params=None, json=None, timeout=None):
            calls.append(url)
            req = httpx.Request("POST", url)
            if "gemini-3.8-flash" in url:
                return httpx.Response(404, request=req, json={"error": {"message": "not found"}})
            if "gemini-3-flash-preview" in url:
                return httpx.Response(503, request=req, json={"error": {"message": "overloaded"}})
            assert "You are an expert Technical & Behavioral Interviewer for Resume IQ" in json["systemInstruction"]["parts"][0]["text"]
            return httpx.Response(
                200,
                request=req,
                json={
                    "candidates": [
                        {
                            "content": {
                                "parts": [
                                    {
                                        "text": '{"spoken_response": "Nice answer. Next question?", "content_score": 8, "confidence_score": 7, "behavioral_remark": "Good pace"}'
                                    }
                                ]
                            }
                        }
                    ]
                },
            )

    monkeypatch.setattr(interview_service.httpx, "Client", FakeClient)

    out = interview_service.evaluate_interview_turn(
        target_role="Backend Engineer",
        resume_summary="Python, FastAPI, PostgreSQL",
        question_asked="Tell me about your API work.",
        transcript="I built REST APIs with FastAPI and Postgres.",
        telemetry=interview_service.InterviewTelemetryIn(),
        history=[],
        turn_number=1,
        interview_type="technical",
        settings=settings,
    )
    assert out.model == "gemini-2.5-flash"
    assert out.content_score == 8
    assert out.confidence_score == 7
    assert len(calls) == 3

    # Full 503 outage gracefully degrades to deterministic fallback instead of 502 error
    class OutageClient(FakeClient):
        def post(self, url: str, params=None, json=None, timeout=None):
            return httpx.Response(503, request=httpx.Request("POST", url))

    monkeypatch.setattr(interview_service.httpx, "Client", OutageClient)
    outage_out = interview_service.evaluate_interview_turn(
        target_role="Backend Engineer",
        resume_summary="Python, FastAPI, PostgreSQL",
        question_asked="Q",
        transcript="I built an API with FastAPI and PostgreSQL handling 1000 requests per second.",
        telemetry=interview_service.InterviewTelemetryIn(),
        history=[],
        turn_number=1,
        interview_type="mixed",
        settings=settings,
    )
    assert outage_out.model == "deterministic-fallback-v1"
    assert outage_out.spoken_response

    # Rate limit test
    class RateLimitedClient(FakeClient):
        def post(self, url: str, params=None, json=None, timeout=None):
            return httpx.Response(429, request=httpx.Request("POST", url))

    monkeypatch.setattr(interview_service.httpx, "Client", RateLimitedClient)
    try:
        interview_service.evaluate_interview_turn(
            target_role="Backend Engineer",
            resume_summary="Python, FastAPI, PostgreSQL",
            question_asked="Q",
            transcript="Answer",
            telemetry=interview_service.InterviewTelemetryIn(),
            history=[],
            turn_number=1,
            interview_type="mixed",
            settings=settings,
        )
        assert False, "Expected RateLimited"
    except interview_service.RateLimited:
        pass

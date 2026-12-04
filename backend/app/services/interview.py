"""Resume-aware AI Mock Interview & Behavioral Evaluation service.

Uses the Gemini Free Tier API (`GEMINI_API_KEY`, falling back to `AI_PROVIDER_API_KEY`)
with `gemini-3.8-flash` (and automatic fallback to configured `AI_MODEL` / `gemini-2.5-flash`
if a specific model ID is unavailable on the caller's key). When no API key is configured
(such as tests or offline deterministic mode), degrades cleanly to a deterministic mock
interviewer so the full workflow remains testable end-to-end.
"""

from __future__ import annotations

import json
import uuid
from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.core.errors import NotFound, RateLimited, Unprocessable, UpstreamFailure
from app.core.logging import get_logger
from app.repositories.base import Repositories
from app.schemas.core import (
    InterviewCompletedTurnIn,
    InterviewHistoryItem,
    InterviewScorecardOut,
    InterviewStartOut,
    InterviewTelemetryIn,
    InterviewTelemetrySummaryOut,
    InterviewTurnOut,
    QuestionBreakdownOut,
)

logger = get_logger(__name__)

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"

INTERVIEW_SYSTEM_TEMPLATE = """You are an expert Technical & Behavioral Interviewer for Resume IQ. You are interviewing a candidate based on their resume:
{resume_summary}

Target Role: {target_role}

For every turn, you will receive the candidate's spoken answer transcript ALONG WITH real-time webcam & voice telemetry (eye contact percentage, posture stability, speaking pace, and filler word count).

Your job:
1. Evaluate the technical depth and relevance of their answer against their resume.
2. Evaluate their behavioral delivery using the telemetry data (e.g., if eye contact is below 60% or filler words are high, gently coach them like a supportive human interviewer).
3. Ask the next logical follow-up or technical question (one question at a time).

Always respond in valid JSON format:
{{
  "spoken_response": "Your conversational reply including brief behavioral feedback and the next question",
  "content_score": 0-10,
  "confidence_score": 0-10,
  "behavioral_remark": "Specific feedback on their eye contact, posture, and speaking pace"
}}"""

START_SYSTEM_TEMPLATE = """You are an expert Technical & Behavioral Interviewer for Resume IQ. You are preparing to start a realistic, conversational mock interview with a candidate based on their resume:
{resume_summary}

Target Role: {target_role}
Interview Focus: {interview_type}

Rules:
1. Ask ONE concise, natural-sounding opening question suitable for speaking aloud via text-to-speech.
2. Reference a specific project, skill, or gap/weak area from their resume so the interview feels tailored immediately.
3. Keep the greeting + question brief (2-4 sentences total).
4. Always respond in valid JSON format:
{{
  "opening_question": "Brief warm welcome and your first tailored interview question",
  "focus_area": "Short label (2-5 words) of the resume project, skill, or gap being probed"
}}"""

SCORECARD_SYSTEM_TEMPLATE = """You are an expert Technical & Behavioral Interview Coach for Resume IQ.
Candidate Resume Summary:
{resume_summary}

Target Role: {target_role}

You will receive the full interview transcript, per-question scores, and behavioral delivery telemetry.
Produce a constructive, honest final evaluation and provide a stronger sample answer for EACH question tailored specifically to the candidate's actual resume projects and skills (never invent fake employers or credentials).

Always respond in valid JSON format:
{{
  "executive_summary": "2-3 sentence overall coaching summary",
  "top_strengths": ["2 to 4 concrete strengths observed"],
  "priority_improvements": ["2 to 4 specific areas to improve"],
  "question_breakdowns": [
    {{
      "feedback": "Specific critique of their answer and delivery",
      "stronger_sample_answer": "Concise, high-impact sample answer tailored to their resume"
    }}
  ]
}}"""


def _clamp_int(value: Any, low: int, high: int, default: int) -> int:
    try:
        return max(low, min(high, int(round(float(value)))))
    except (TypeError, ValueError):
        return default


def _parse_json_text(raw_text: str) -> dict[str, Any]:
    text = (raw_text or "").strip()
    if text.startswith("```"):
        parts = text.split("```")
        if len(parts) >= 2:
            text = parts[1]
        text = text.lstrip("json").strip()
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise UpstreamFailure("Gemini returned invalid JSON for the interview response.") from exc
    if not isinstance(parsed, dict):
        raise UpstreamFailure("Gemini returned an unexpected non-object response.")
    return parsed


def _resolve_gemini_key(settings: Settings) -> str:
    if settings.ai_provider == "deterministic":
        return ""
    if settings.gemini_api_key.strip():
        return settings.gemini_api_key.strip()
    if settings.ai_provider in {"google", "auto"} and settings.ai_provider_api_key.strip():
        return settings.ai_provider_api_key.strip()
    return ""


def _candidate_models(settings: Settings) -> list[str]:
    models = [
        settings.gemini_interview_model.strip(),
        settings.ai_model.strip(),
        "gemini-2.5-flash",
        "gemini-2.5-flash-lite",
        "gemini-2.0-flash",
    ]
    seen: list[str] = []
    for model in models:
        if model and model not in seen:
            seen.append(model)
    return seen


def _call_gemini_json(
    *,
    settings: Settings,
    system_instruction: str,
    user_prompt: str,
    response_schema: dict[str, Any],
    max_output_tokens: int = 1200,
    temperature: float = 0.4,
    client: httpx.Client | None = None,
) -> tuple[dict[str, Any], str]:
    """Call Gemini generateContent endpoint with model fallback on 404/503/429/timeouts."""
    api_key = _resolve_gemini_key(settings)
    if not api_key:
        raise RuntimeError("NO_GEMINI_KEY")

    payload = {
        "systemInstruction": {"parts": [{"text": system_instruction}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_output_tokens,
            "responseMimeType": "application/json",
            "responseSchema": response_schema,
        },
    }

    models = _candidate_models(settings)
    per_model_timeout = min(float(settings.ai_timeout_seconds or 15.0), 15.0)
    saw_rate_limit = False
    last_status: int | None = None

    for model in models:
        url = f"{GEMINI_API_BASE}/{model}:generateContent"
        try:
            if client is not None:
                response = client.post(
                    url,
                    params={"key": api_key},
                    json=payload,
                    timeout=per_model_timeout,
                )
            else:
                with httpx.Client(timeout=per_model_timeout) as http:
                    response = http.post(url, params={"key": api_key}, json=payload)
        except httpx.HTTPError as exc:
            logger.warning(
                "gemini_model_transport_error",
                extra={"extra_fields": {"model": model, "error": str(exc)[:120]}},
            )
            continue

        if response.status_code in {401, 403}:
            raise UpstreamFailure(
                "Gemini API authentication failed. Verify GEMINI_API_KEY in .env.",
                code="GEMINI_AUTH_ERROR",
            )
        if response.status_code == 429:
            logger.warning("gemini_model_rate_limited", extra={"extra_fields": {"model": model}})
            saw_rate_limit = True
            last_status = 429
            continue
        if response.status_code in {404, 500, 502, 503, 504}:
            logger.warning(
                "gemini_model_unavailable",
                extra={"extra_fields": {"model": model, "status": response.status_code}},
            )
            last_status = response.status_code
            continue
        if response.status_code >= 400:
            last_status = response.status_code
            continue

        body = response.json()
        candidates = body.get("candidates") or []
        if not candidates:
            continue
        parts = ((candidates[0].get("content") or {}).get("parts")) or []
        text = "".join(str(p.get("text") or "") for p in parts)
        if not text.strip():
            continue
        return _parse_json_text(text), model

    if saw_rate_limit and last_status == 429:
        raise RateLimited(
            "Gemini Free Tier rate limit reached across available models. Wait a few seconds and try again."
        )
    raise UpstreamFailure(
        f"Gemini models temporarily unavailable (last status: {last_status or 'timeout'}).",
        code="GEMINI_UNAVAILABLE",
    )


def build_resume_summary(
    *,
    repos: Repositories,
    user_id: str,
    resume_id: str | None,
    resume_text: str | None,
) -> str:
    """Assemble a concise, structured resume summary including parsed projects, skills, and weak areas."""
    sections: list[str] = []

    if resume_id:
        resume = repos.resumes.get(user_id, resume_id)
        if not resume:
            raise NotFound("Resume not found")
        sections.append(f"Resume Title: {resume.get('title') or 'Untitled Resume'}")

        version_id = resume.get("current_version_id")
        version = repos.resumes.get_version(version_id) if version_id else None
        extracted = (version or {}).get("extracted") or {}
        raw_text = (version or {}).get("raw_text") or ""

        if extracted.get("skills"):
            sections.append("Skills: " + ", ".join(str(s) for s in extracted["skills"][:35]))
        if extracted.get("experience_bullets"):
            bullets = [str(b) for b in extracted["experience_bullets"][:8]]
            sections.append("Experience Highlights:\n- " + "\n- ".join(bullets))
        elif extracted.get("experience"):
            exp_lines = [str(item) for item in extracted["experience"][:5]]
            sections.append("Experience:\n- " + "\n- ".join(exp_lines))
        if extracted.get("projects"):
            proj_lines = [str(p) for p in extracted["projects"][:5]]
            sections.append("Projects:\n- " + "\n- ".join(proj_lines))
        if extracted.get("weak_bullets"):
            weak_lines = [str(w) for w in extracted["weak_bullets"][:4]]
            sections.append("Bullets Needing Stronger Impact:\n- " + "\n- ".join(weak_lines))

        # Pull latest ready analysis gaps/weaknesses if available
        analyses, _ = repos.analyses.list(user_id, limit=20, offset=0)
        latest_ready = next(
            (a for a in analyses if a.get("resume_id") == resume_id and a.get("status") == "ready"),
            None,
        )
        if latest_ready:
            if latest_ready.get("weaknesses"):
                sections.append(
                    "Identified Weak Areas:\n- " + "\n- ".join(str(w) for w in latest_ready["weaknesses"][:4])
                )
            if latest_ready.get("missing_keywords"):
                sections.append(
                    "Missing Target Keywords: " + ", ".join(str(k) for k in latest_ready["missing_keywords"][:12])
                )

        if raw_text.strip():
            sections.append("Parsed Resume Excerpt:\n" + raw_text.strip()[:4500])

    if resume_text and resume_text.strip():
        sections.append("Candidate Provided Resume Context:\n" + resume_text.strip()[:5000])

    combined = "\n\n".join(s for s in sections if s.strip()).strip()
    if len(combined) < 20:
        raise Unprocessable(
            "Select a processed resume or paste a brief resume summary before starting the interview.",
            code="RESUME_CONTEXT_REQUIRED",
        )
    return combined[:9000]


def _format_telemetry(t: InterviewTelemetryIn) -> str:
    if t.camera_active:
        cam_part = (
            f"Eye Contact: {round(t.eye_contact_pct)}%, "
            f"Posture: {t.posture_status} ({round(t.posture_score)}/100), "
            f"Facial Engagement: {t.engagement_label} ({round(t.engagement_score)}/100)"
        )
    else:
        cam_part = "Webcam: Disabled (audio/text mode)"

    fillers = ", ".join(t.filler_words_found[:6]) if t.filler_words_found else "none"
    return (
        f"{cam_part} | "
        f"Speaking Duration: {t.speaking_duration_sec:.1f}s, "
        f"Pace: {t.wpm} WPM, "
        f"Hesitation Pauses: {t.pause_count}, "
        f"Filler Words: {t.filler_count} ({fillers})"
    )


def _extract_summary_line(resume_summary: str, prefix: str) -> str:
    for line in resume_summary.splitlines():
        if line.startswith(prefix):
            val = line[len(prefix) :].strip()
            if val:
                return val
    return ""


def _deterministic_start(resume_summary: str, target_role: str, interview_type: str) -> tuple[str, str]:
    skills_line = _extract_summary_line(resume_summary, "Skills:")
    first_skills = ", ".join(s.strip() for s in skills_line.split(",")[:3] if s.strip())
    focus = f"{first_skills} & projects" if first_skills else "Resume project walkthrough"

    if "Identified Weak Areas:" in resume_summary:
        focus = "Resume gap & project depth"

    if interview_type == "behavioral":
        q = (
            f"Welcome! Today we're practicing for the {target_role} role. "
            "To kick off, tell me about a challenging project on your resume where you had to solve an unexpected obstacle and how you handled it."
        )
    elif first_skills:
        q = (
            f"Welcome! Let's begin your mock interview for {target_role}. "
            f"Looking at your resume skills ({first_skills}), walk me through a recent project where you used them—what architecture decisions did you make and why?"
        )
    else:
        q = (
            f"Welcome! Let's begin your mock interview for {target_role}. "
            "Looking at your resume, walk me through the most impactful project you built recently—what architecture decisions did you make and why?"
        )
    return q, focus[:80]


def _deterministic_turn(
    *,
    target_role: str,
    question_asked: str,
    transcript: str,
    telemetry: InterviewTelemetryIn,
    turn_number: int,
) -> InterviewTurnOut:
    words = len(transcript.split())
    content_score = 5
    if words >= 45:
        content_score += 3
    elif words >= 20:
        content_score += 2
    elif words < 10:
        content_score -= 2
    if any(ch.isdigit() for ch in transcript):
        content_score += 1
    content_score = max(1, min(10, content_score))

    eye = telemetry.eye_contact_pct if telemetry.camera_active else 78.0
    conf_raw = (eye / 10.0) * 0.5 + (telemetry.posture_score / 10.0) * 0.3 + (telemetry.engagement_score / 10.0) * 0.2
    if telemetry.filler_count >= 5:
        conf_raw -= 1.2
    confidence_score = max(1, min(10, int(round(conf_raw))))

    notes: list[str] = []
    if telemetry.camera_active:
        if telemetry.eye_contact_pct < 60:
            notes.append(f"Eye contact was {round(telemetry.eye_contact_pct)}% — try looking closer to the webcam lens.")
        else:
            notes.append(f"Strong eye contact at {round(telemetry.eye_contact_pct)}%.")
        if "slouch" in telemetry.posture_status.lower() or "fidget" in telemetry.posture_status.lower() or "tilt" in telemetry.posture_status.lower():
            notes.append(f"Posture showed {telemetry.posture_status.lower()}.")
        else:
            notes.append("Posture remained steady.")
    if telemetry.filler_count > 3:
        notes.append(f"Noticeable filler words ({telemetry.filler_count}); pause silently instead of saying 'um' or 'like'.")
    elif telemetry.wpm > 165:
        notes.append(f"Pace was a bit fast at {telemetry.wpm} WPM; slow down slightly for clarity.")
    elif telemetry.wpm > 0 and telemetry.wpm < 100:
        notes.append(f"Pace was measured at {telemetry.wpm} WPM; try bringing slightly more vocal energy.")

    behavioral_remark = " ".join(notes) or "Clear, steady delivery and composed posture."

    follow_ups = [
        f"Thanks for sharing that. What measurable impact or performance improvement came out of that work for a {target_role}?",
        "Good context. If you had to scale or redesign that solution for ten times the users or traffic, what would you change first?",
        "Got it. Tell me about a time a teammate disagreed with your technical approach—how did you resolve it?",
        "Interesting. Looking at the core requirements for this role, what technical skill are you still actively sharpening, and how are you practicing it?",
        "That makes sense. Walk me through how you debugged the hardest production or integration issue you've faced recently.",
    ]
    next_q = follow_ups[(turn_number - 1) % len(follow_ups)]
    coaching = ""
    if telemetry.camera_active and telemetry.eye_contact_pct < 60:
        coaching = "Quick tip: keep your gaze centered on the camera as you answer. "
    elif telemetry.filler_count > 3:
        coaching = "Try taking a brief pause instead of using filler words. "

    return InterviewTurnOut(
        spoken_response=f"{coaching}{next_q}",
        content_score=content_score,
        confidence_score=confidence_score,
        behavioral_remark=behavioral_remark,
        model="deterministic-interviewer-v1",
    )


def start_interview_session(
    *,
    repos: Repositories,
    user_id: str,
    resume_id: str | None,
    resume_text: str | None,
    target_role: str,
    interview_type: str,
    settings: Settings | None = None,
) -> InterviewStartOut:
    settings = settings or get_settings()
    summary = build_resume_summary(
        repos=repos,
        user_id=user_id,
        resume_id=resume_id,
        resume_text=resume_text,
    )
    session_id = uuid.uuid4()

    if not _resolve_gemini_key(settings):
        q, focus = _deterministic_start(summary, target_role, interview_type)
        return InterviewStartOut(
            session_id=session_id,
            target_role=target_role,
            interview_type=interview_type,  # type: ignore[arg-type]
            resume_summary=summary,
            opening_question=q,
            focus_area=focus,
            model="deterministic-interviewer-v1",
        )

    system_prompt = START_SYSTEM_TEMPLATE.format(
        resume_summary=summary,
        target_role=target_role,
        interview_type=interview_type,
    )
    schema = {
        "type": "OBJECT",
        "properties": {
            "opening_question": {"type": "STRING"},
            "focus_area": {"type": "STRING"},
        },
        "required": ["opening_question", "focus_area"],
    }
    try:
        parsed, model_used = _call_gemini_json(
            settings=settings,
            system_instruction=system_prompt,
            user_prompt="Begin the mock interview now with your greeting and first tailored question.",
            response_schema=schema,
            max_output_tokens=500,
            temperature=0.45,
        )
    except UpstreamFailure as exc:
        if exc.code == "GEMINI_AUTH_ERROR":
            raise
        logger.warning("interview_start_fallback", extra={"extra_fields": {"reason": exc.message}})
        q, focus = _deterministic_start(summary, target_role, interview_type)
        return InterviewStartOut(
            session_id=session_id,
            target_role=target_role,
            interview_type=interview_type,  # type: ignore[arg-type]
            resume_summary=summary,
            opening_question=q,
            focus_area=focus,
            model="deterministic-fallback-v1",
        )
    return InterviewStartOut(
        session_id=session_id,
        target_role=target_role,
        interview_type=interview_type,  # type: ignore[arg-type]
        resume_summary=summary,
        opening_question=str(parsed.get("opening_question") or "").strip()
        or _deterministic_start(summary, target_role, interview_type)[0],
        focus_area=str(parsed.get("focus_area") or "Resume deep dive").strip()[:80],
        model=model_used,
    )


def evaluate_interview_turn(
    *,
    target_role: str,
    resume_summary: str,
    question_asked: str,
    transcript: str,
    telemetry: InterviewTelemetryIn,
    history: list[InterviewHistoryItem],
    turn_number: int,
    interview_type: str,
    settings: Settings | None = None,
) -> InterviewTurnOut:
    settings = settings or get_settings()

    if not _resolve_gemini_key(settings):
        return _deterministic_turn(
            target_role=target_role,
            question_asked=question_asked,
            transcript=transcript,
            telemetry=telemetry,
            turn_number=turn_number,
        )

    system_prompt = INTERVIEW_SYSTEM_TEMPLATE.format(
        resume_summary=resume_summary,
        target_role=target_role,
    )
    history_lines = "\n".join(
        f"{item.role.upper()}: {item.text}" for item in history[-6:]
    )
    user_prompt = (
        f"Interview Mode: {interview_type} | Turn #{turn_number}\n"
        + (f"Recent Context:\n{history_lines}\n\n" if history_lines else "")
        + f"Question Asked: {question_asked}\n"
        + f"Candidate Spoken Answer Transcript:\n<answer>\n{transcript}\n</answer>\n\n"
        + f"Real-Time Behavioral & Voice Telemetry:\n{_format_telemetry(telemetry)}\n\n"
        + "Remember: respond ONLY in valid JSON with spoken_response, content_score, confidence_score, and behavioral_remark."
    )
    schema = {
        "type": "OBJECT",
        "properties": {
            "spoken_response": {"type": "STRING"},
            "content_score": {"type": "INTEGER"},
            "confidence_score": {"type": "INTEGER"},
            "behavioral_remark": {"type": "STRING"},
        },
        "required": ["spoken_response", "content_score", "confidence_score", "behavioral_remark"],
    }
    try:
        parsed, model_used = _call_gemini_json(
            settings=settings,
            system_instruction=system_prompt,
            user_prompt=user_prompt,
            response_schema=schema,
            max_output_tokens=700,
            temperature=0.4,
        )
    except UpstreamFailure as exc:
        if exc.code == "GEMINI_AUTH_ERROR":
            raise
        logger.warning("interview_turn_fallback", extra={"extra_fields": {"reason": exc.message}})
        fallback = _deterministic_turn(
            target_role=target_role,
            question_asked=question_asked,
            transcript=transcript,
            telemetry=telemetry,
            turn_number=turn_number,
        )
        return InterviewTurnOut(
            spoken_response=fallback.spoken_response,
            content_score=fallback.content_score,
            confidence_score=fallback.confidence_score,
            behavioral_remark=fallback.behavioral_remark,
            model="deterministic-fallback-v1",
        )
    return InterviewTurnOut(
        spoken_response=str(parsed.get("spoken_response") or "Thank you. Could you elaborate on the technical trade-offs you made?").strip(),
        content_score=_clamp_int(parsed.get("content_score"), 0, 10, 6),
        confidence_score=_clamp_int(parsed.get("confidence_score"), 0, 10, 6),
        behavioral_remark=str(parsed.get("behavioral_remark") or "Steady delivery.").strip(),
        model=model_used,
    )


def _compute_telemetry_summary(turns: list[InterviewCompletedTurnIn]) -> tuple[InterviewTelemetrySummaryOut, int]:
    cam_turns = [t.telemetry for t in turns if t.telemetry.camera_active]
    wpm_turns = [t.telemetry.wpm for t in turns if t.telemetry.wpm > 0]

    avg_eye = round(sum(t.eye_contact_pct for t in cam_turns) / len(cam_turns)) if cam_turns else 0
    avg_posture = round(sum(t.posture_score for t in cam_turns) / len(cam_turns)) if cam_turns else 0
    avg_engage = round(sum(t.engagement_score for t in cam_turns) / len(cam_turns)) if cam_turns else 0
    avg_wpm = round(sum(wpm_turns) / len(wpm_turns)) if wpm_turns else 0
    total_fillers = sum(t.telemetry.filler_count for t in turns)
    total_pauses = sum(t.telemetry.pause_count for t in turns)
    total_sec = round(sum(t.telemetry.speaking_duration_sec for t in turns))

    avg_conf_10 = sum(t.confidence_score for t in turns) / len(turns)
    # Blend AI confidence rating with local MediaPipe + speech metrics
    speech_penalty = min(20, total_fillers * 2 + max(0, total_pauses - len(turns) * 2) * 2)
    if cam_turns:
        body_raw = (avg_eye * 0.4 + avg_posture * 0.25 + avg_engage * 0.15 + (avg_conf_10 * 10) * 0.2) - speech_penalty * 0.5
    else:
        body_raw = (avg_conf_10 * 10) - speech_penalty * 0.6

    body_score = max(15, min(100, round(body_raw)))
    summary = InterviewTelemetrySummaryOut(
        avg_eye_contact_pct=avg_eye,
        avg_posture_score=avg_posture,
        avg_engagement_score=avg_engage,
        avg_wpm=avg_wpm,
        total_filler_words=total_fillers,
        total_pauses=total_pauses,
        total_speaking_seconds=total_sec,
        camera_used=bool(cam_turns),
    )
    return summary, body_score


def _deterministic_scorecard(
    *,
    target_role: str,
    turns: list[InterviewCompletedTurnIn],
    readiness: int,
    tech_score: int,
    body_score: int,
    telemetry_summary: InterviewTelemetrySummaryOut,
    model_name: str = "deterministic-interviewer-v1",
) -> InterviewScorecardOut:
    breakdowns = [
        QuestionBreakdownOut(
            question=t.question,
            candidate_answer=t.answer,
            content_score=t.content_score,
            confidence_score=t.confidence_score,
            feedback=t.behavioral_remark or "Answer addressed the prompt; adding concrete metrics will strengthen impact.",
            stronger_sample_answer=(
                f"In my work relevant to {target_role}, I led the implementation from design through production, "
                "choosing the architecture to optimize reliability and latency, which resulted in measurable improvements "
                "in system throughput and user experience."
            ),
        )
        for t in turns
    ]
    strengths = [
        f"Completed {len(turns)} interview turn(s) targeting {target_role}.",
        (
            f"Maintained {telemetry_summary.avg_eye_contact_pct}% average eye contact."
            if telemetry_summary.camera_used
            else "Maintained consistent written/spoken responses."
        ),
    ]
    improvements = [
        "Anchor every technical example with a concrete outcome, metric, or latency/scale number from your resume.",
        (
            f"Reduce filler words ({telemetry_summary.total_filler_words} detected) by taking brief silent pauses between ideas."
            if telemetry_summary.total_filler_words > 2
            else "Keep practicing concise STAR-format answers (Situation, Task, Action, Result)."
        ),
    ]
    return InterviewScorecardOut(
        overall_readiness_score=readiness,
        technical_content_score=tech_score,
        body_language_confidence_score=body_score,
        telemetry_summary=telemetry_summary,
        executive_summary=(
            f"You achieved {readiness}% overall readiness for {target_role}, scoring {tech_score}% on technical content "
            f"and {body_score}% on body language & delivery."
        ),
        top_strengths=strengths,
        priority_improvements=improvements,
        question_breakdowns=breakdowns,
        model=model_name,
    )


def generate_interview_scorecard(
    *,
    target_role: str,
    resume_summary: str,
    turns: list[InterviewCompletedTurnIn],
    settings: Settings | None = None,
) -> InterviewScorecardOut:
    settings = settings or get_settings()
    telemetry_summary, body_score = _compute_telemetry_summary(turns)
    tech_score = max(10, min(100, round((sum(t.content_score for t in turns) / len(turns)) * 10)))
    readiness = max(10, min(100, round(tech_score * 0.65 + body_score * 0.35)))

    if not _resolve_gemini_key(settings):
        return _deterministic_scorecard(
            target_role=target_role,
            turns=turns,
            readiness=readiness,
            tech_score=tech_score,
            body_score=body_score,
            telemetry_summary=telemetry_summary,
        )

    system_prompt = SCORECARD_SYSTEM_TEMPLATE.format(
        resume_summary=resume_summary,
        target_role=target_role,
    )
    transcript_block = []
    for idx, t in enumerate(turns, 1):
        transcript_block.append(
            f"Q{idx}: {t.question}\n"
            f"Candidate Answer: {t.answer}\n"
            f"Scores: Content {t.content_score}/10, Confidence {t.confidence_score}/10\n"
            f"Telemetry: {_format_telemetry(t.telemetry)}\n"
            f"Remark: {t.behavioral_remark}"
        )

    user_prompt = (
        f"Overall Metrics: Readiness {readiness}%, Technical Content {tech_score}%, "
        f"Body Language & Delivery {body_score}%, Avg Eye Contact {telemetry_summary.avg_eye_contact_pct}%, "
        f"Avg WPM {telemetry_summary.avg_wpm}, Total Filler Words {telemetry_summary.total_filler_words}.\n\n"
        "Interview Turns:\n" + "\n\n---\n\n".join(transcript_block)
    )
    schema = {
        "type": "OBJECT",
        "properties": {
            "executive_summary": {"type": "STRING"},
            "top_strengths": {"type": "ARRAY", "items": {"type": "STRING"}},
            "priority_improvements": {"type": "ARRAY", "items": {"type": "STRING"}},
            "question_breakdowns": {
                "type": "ARRAY",
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "feedback": {"type": "STRING"},
                        "stronger_sample_answer": {"type": "STRING"},
                    },
                    "required": ["feedback", "stronger_sample_answer"],
                },
            },
        },
        "required": [
            "executive_summary",
            "top_strengths",
            "priority_improvements",
            "question_breakdowns",
        ],
    }

    try:
        parsed, model_used = _call_gemini_json(
            settings=settings,
            system_instruction=system_prompt,
            user_prompt=user_prompt,
            response_schema=schema,
            max_output_tokens=2200,
            temperature=0.35,
        )
    except UpstreamFailure as exc:
        if exc.code == "GEMINI_AUTH_ERROR":
            raise
        logger.warning("interview_scorecard_fallback", extra={"extra_fields": {"reason": exc.message}})
        return _deterministic_scorecard(
            target_role=target_role,
            turns=turns,
            readiness=readiness,
            tech_score=tech_score,
            body_score=body_score,
            telemetry_summary=telemetry_summary,
            model_name="deterministic-fallback-v1",
        )

    raw_breakdowns = parsed.get("question_breakdowns") or []
    breakdowns: list[QuestionBreakdownOut] = []
    for idx, turn in enumerate(turns):
        item = raw_breakdowns[idx] if idx < len(raw_breakdowns) and isinstance(raw_breakdowns[idx], dict) else {}
        breakdowns.append(
            QuestionBreakdownOut(
                question=turn.question,
                candidate_answer=turn.answer,
                content_score=turn.content_score,
                confidence_score=turn.confidence_score,
                feedback=str(item.get("feedback") or turn.behavioral_remark or "Solid attempt; add more specific technical depth.").strip(),
                stronger_sample_answer=str(
                    item.get("stronger_sample_answer")
                    or "Connect your architecture choices directly to measurable performance or user impact from your resume."
                ).strip(),
            )
        )

    return InterviewScorecardOut(
        overall_readiness_score=readiness,
        technical_content_score=tech_score,
        body_language_confidence_score=body_score,
        telemetry_summary=telemetry_summary,
        executive_summary=str(parsed.get("executive_summary") or f"Overall readiness is {readiness}% for {target_role}.").strip(),
        top_strengths=[str(s).strip() for s in (parsed.get("top_strengths") or []) if str(s).strip()][:5]
        or ["Clear communication on core resume experience."],
        priority_improvements=[str(s).strip() for s in (parsed.get("priority_improvements") or []) if str(s).strip()][:5]
        or ["Quantify project results with concrete metrics."],
        question_breakdowns=breakdowns,
        model=model_used,
    )

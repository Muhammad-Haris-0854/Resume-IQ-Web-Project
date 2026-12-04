"""AI Mock Interview & Behavioral Evaluation routes (100% free tier)."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.deps import CurrentUser, current_user, get_repositories
from app.repositories.base import Repositories
from app.schemas.core import (
    InterviewScorecardOut,
    InterviewScorecardRequest,
    InterviewStartOut,
    InterviewStartRequest,
    InterviewTurnOut,
    InterviewTurnRequest,
)
from app.services.interview import (
    evaluate_interview_turn,
    generate_interview_scorecard,
    start_interview_session,
)

router = APIRouter(prefix="/v1/interview", tags=["interview"])


@router.post("/start", response_model=InterviewStartOut)
def start_interview(
    payload: InterviewStartRequest,
    user: CurrentUser = Depends(current_user),
    repos: Repositories = Depends(get_repositories),
) -> InterviewStartOut:
    """Start a resume-aware AI mock interview session (no paid quota required)."""
    out = start_interview_session(
        repos=repos,
        user_id=user.id,
        resume_id=str(payload.resume_id) if payload.resume_id else None,
        resume_text=payload.resume_text,
        target_role=payload.target_role.strip(),
        interview_type=payload.interview_type,
    )
    repos.admin.audit(
        user.id,
        "interview.started",
        "interview",
        str(out.session_id),
        {"target_role": out.target_role, "interview_type": out.interview_type},
    )
    return out


@router.post("/turn", response_model=InterviewTurnOut)
def submit_interview_turn(
    payload: InterviewTurnRequest,
    user: CurrentUser = Depends(current_user),
) -> InterviewTurnOut:
    """Evaluate a candidate's spoken answer + local MediaPipe/speech telemetry."""
    del user
    return evaluate_interview_turn(
        target_role=payload.target_role.strip(),
        resume_summary=payload.resume_summary,
        question_asked=payload.question_asked,
        transcript=payload.transcript.strip(),
        telemetry=payload.telemetry,
        history=payload.history,
        turn_number=payload.turn_number,
        interview_type=payload.interview_type,
    )


@router.post("/scorecard", response_model=InterviewScorecardOut)
def finish_interview_scorecard(
    payload: InterviewScorecardRequest,
    user: CurrentUser = Depends(current_user),
    repos: Repositories = Depends(get_repositories),
) -> InterviewScorecardOut:
    """Generate the final interview readiness, technical, and behavioral scorecard."""
    out = generate_interview_scorecard(
        target_role=payload.target_role.strip(),
        resume_summary=payload.resume_summary,
        turns=payload.turns,
    )
    repos.admin.audit(
        user.id,
        "interview.completed",
        "interview",
        user.id,
        {
            "target_role": payload.target_role,
            "turns": len(payload.turns),
            "readiness": out.overall_readiness_score,
        },
    )
    return out

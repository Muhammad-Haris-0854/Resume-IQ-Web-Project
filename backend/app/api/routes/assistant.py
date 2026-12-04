"""ResumeIQ Personal Instructor chatbot routes."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.api.deps import CurrentUser, get_repositories, optional_user
from app.repositories.base import Repositories
from app.schemas.core import AssistantChatOut, AssistantChatRequest
from app.services.assistant import reply_as_instructor

router = APIRouter(prefix="/v1/assistant", tags=["assistant"])


def _build_user_context(user: CurrentUser | None, repos: Repositories) -> str:
    if not user:
        return ""
    parts: list[str] = []
    name = (user.profile.get("full_name") or "").strip()
    if name:
        parts.append(f"Name: {name}")
    parts.append("Access: 100% Free Unlimited")

    domain_id = user.profile.get("career_domain_id")
    if domain_id:
        domain = repos.taxonomy.get_domain(str(domain_id))
        if domain and domain.get("name"):
            parts.append(f"Target domain: {domain['name']}")

    resume_count = repos.resumes.count_active(user.id)
    parts.append(f"Uploaded resumes: {resume_count}")

    recent, _ = repos.analyses.list(user.id, limit=5, offset=0)
    ready = next((row for row in recent if row.get("status") == "ready" and row.get("overall_score") is not None), None)
    if ready:
        parts.append(f"Latest analysis score: {ready['overall_score']}/100 (analysis id: {ready['id']})")
    return "; ".join(parts)


@router.post("/chat", response_model=AssistantChatOut)
def chat_with_instructor(
    payload: AssistantChatRequest,
    user: CurrentUser | None = Depends(optional_user),
    repos: Repositories = Depends(get_repositories),
) -> AssistantChatOut:
    """Answer any question about ResumeIQ as a trained personal instructor."""
    user_context = _build_user_context(user, repos)
    return reply_as_instructor(
        message=payload.message,
        history=payload.history,
        current_path=payload.current_path,
        user_context=user_context,
    )

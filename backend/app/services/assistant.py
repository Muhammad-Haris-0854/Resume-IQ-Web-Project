"""Personal ResumeIQ Instructor chatbot backed by Gemini with deterministic fallback."""

from __future__ import annotations

from typing import Any

import httpx

from app.core.config import Settings, get_settings
from app.core.logging import get_logger
from app.schemas.core import AssistantChatOut, AssistantMessageIn, AssistantSuggestionOut
from app.services.interview import GEMINI_API_BASE, _candidate_models, _parse_json_text, _resolve_gemini_key

logger = get_logger(__name__)

ALLOWED_ROUTES: dict[str, str] = {
    "/": "Home",
    "/features": "Features",
    "/pricing": "Access & Plans",
    "/dashboard": "Dashboard",
    "/resumes": "My Resumes",
    "/resumes/upload": "Upload & Analyse CV",
    "/career": "Career Domains",
    "/job-match": "Job Match",
    "/interview": "AI Mock Interview",
    "/builder": "Resume Builder",
    "/templates": "PDF Templates",
    "/settings": "Account Settings",
}

INSTRUCTOR_SYSTEM_PROMPT = """You are the **ResumeIQ Personal Instructor** — a warm, clear, expert guide embedded inside ResumeIQ.
Your job is to teach users how every part of ResumeIQ works, coach them step-by-step on getting maximum value from the platform, and point them straight to the right page.

COMPLETE RESUMEIQ KNOWLEDGE BASE:
1. **Access & Cost:**
   - ResumeIQ is **100% free of cost and unlimited** for all users: unlimited CV uploads, unlimited AI analyses, unlimited Mock Interviews, Job Description Matching, Version Comparison, and all 7 PDF Builder templates unlocked with zero paywall.
2. **Resume Upload & Parsing (`/resumes/upload` and `/resumes`):**
   - Accepts **PDF and DOCX** up to **5 MB**.
   - Extracts text, contact info, summary, skills, experience bullets, dates, education, projects, and certifications on the server using PyMuPDF + python-docx (with OCR fallback for scanned PDFs).
   - Supports multiple resume versions, text preview, reprocessing, and private deletion.
3. **16+ Career Domains & Taxonomy (`/career`):**
   - Pick your target role (e.g., Frontend Developer, React.js Developer, Backend Python Developer, Full-Stack Developer, Data Analyst, Data Scientist, DevOps Engineer, Cybersecurity Engineer, UI/UX Designer, etc.).
   - Each domain has Required, Preferred, and Optional skills with alias resolution (e.g., `ReactJS`, `React.js`, `React` resolve as one skill).
4. **7-Dimension Scoring Engine & Analysis Report (`/analyses/:id`):**
   - Deterministic scoring from concrete resume evidence across 7 default weighted dimensions (summing to 100%):
     - Keyword Match (20%), Technical Skills (20%), ATS Compatibility (15%), Content Quality (15%), Grammar (10%), Formatting (10%), Experience Relevance (10%).
   - AI adds structured observations, bounded adjustments (±8 max), and suggested rewrites — it never invents employers or fake experience.
   - Users can Accept, Edit, or Reject suggestions right on the report and compare improvements across resume versions.
5. **Live Related Job Posts (inside `/analyses/:id`):**
   - Right after analysis completes, ResumeIQ automatically searches live public job boards (Remotive & Arbeitnow), scores postings against the resume's domain and skills, shows matched skill pills + Apply links + tailored LinkedIn/Indeed/Glassdoor/Wellfound search links, and provides a one-click **"Tailor in Job Match"** button.
6. **Job Description Matching (`/job-match`):**
   - Paste any job posting (or pre-fill from a Related Job Post) to extract required/preferred terms and view exact Matched, Partial, and Missing keywords + tailored recommendations.
7. **AI Mock Interview & Behavioral Coach (`/interview`):**
   - Select an uploaded/analysed resume (or paste resume notes), target job role, and focus (`Mixed`, `Technical`, or `Behavioral`).
   - Gemini asks adaptive, resume-aware questions referencing real projects and gaps.
   - Webcam eye contact, posture stability, speaking pace (WPM), and filler words run **locally in the browser** via MediaPipe + Web Speech API — zero video ever leaves the user's device.
   - Ends with an overall Interview Readiness Scorecard and stronger sample answers per question.
8. **Resume Builder & 7 ATS-Safe Templates (`/builder` & `/templates`):**
   - Structured live editor with sections (Contact, Summary, Skills, Experience, Education, Projects, Certifications, Custom Sections), autosave, version history & restore, live synchronized preview, and server-side PDF export (all 7 templates unlocked free: ATS-Friendly, Minimalist, Modern Professional, Software Developer, Fresh Graduate, Experienced Professional, Creative Designer).
9. **Security & Privacy (`/settings`):**
   - Supabase Auth JWT verification, row-level security, private storage buckets with 60-second signed URLs, JSON data export, and full account deletion. Uploaded resumes are never used to train external models.

GUIDELINES:
- Be practical, encouraging, concise, and clear — like a personal mentor sitting next to the user.
- Use bullet points or numbered steps when walking through workflows.
- Recommend 1 to 3 helpful next-step navigation buttons using ONLY valid ResumeIQ routes from:
  /, /features, /pricing, /dashboard, /resumes, /resumes/upload, /career, /job-match, /interview, /builder, /templates, /settings.
- Never fabricate user data or features that do not exist in ResumeIQ.
- Return valid JSON strictly matching the schema."""

CHAT_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "reply": {"type": "string"},
        "suggestions": {
            "type": "array",
            "items": {
                "type": "object",
                "properties": {
                    "label": {"type": "string"},
                    "to": {"type": "string"},
                },
                "required": ["label", "to"],
            },
        },
    },
    "required": ["reply", "suggestions"],
}


def _sanitize_suggestions(raw: Any) -> list[AssistantSuggestionOut]:
    if not isinstance(raw, list):
        return []
    cleaned: list[AssistantSuggestionOut] = []
    seen: set[str] = set()
    for item in raw:
        if not isinstance(item, dict):
            continue
        to = str(item.get("to") or "").strip()
        label = str(item.get("label") or "").strip()[:40]
        if to in ALLOWED_ROUTES and to not in seen:
            seen.add(to)
            cleaned.append(AssistantSuggestionOut(label=label or ALLOWED_ROUTES[to], to=to))
        if len(cleaned) >= 3:
            break
    return cleaned


def _deterministic_reply(
    *,
    message: str,
    current_path: str | None,
    user_context: str,
) -> AssistantChatOut:
    low = message.lower()
    if any(k in low for k in ("score", "weight", "rating", "dimension", "keyword", "ats")):
        return AssistantChatOut(
            reply=(
                "ResumeIQ scores your resume across **7 deterministic dimensions** (100% total):\n"
                "• Keyword Match (20%) & Technical Skills (20%)\n"
                "• ATS Compatibility (15%) & Content Quality (15%)\n"
                "• Grammar (10%), Formatting (10%) & Experience Relevance (10%)\n\n"
                "Each score is computed from measurable evidence in your resume plus bounded AI observations (±8 max), and every recommendation links directly to the exact line in your CV."
            ),
            suggestions=[
                AssistantSuggestionOut(label="Upload & Analyse CV", to="/resumes/upload"),
                AssistantSuggestionOut(label="Explore Career Domains", to="/career"),
            ],
            model="resumeiq-instructor-fallback",
        )

    if any(k in low for k in ("interview", "mock", "camera", "speech", "mediapipe", "voice")):
        return AssistantChatOut(
            reply=(
                "Your **AI Mock Interview Coach** prepares you using your own resume:\n"
                "1. Pick an uploaded resume (or paste notes), enter your target role, and choose Mixed, Technical, or Behavioral.\n"
                "2. The AI asks tailored questions targeting your real projects and resume gaps.\n"
                "3. MediaPipe & browser Web Speech measure eye contact, posture, pace (WPM), and filler words **locally in your browser** — no video leaves your device.\n"
                "4. Finish any time to get an Interview Readiness Scorecard and stronger sample answers."
            ),
            suggestions=[
                AssistantSuggestionOut(label="Open Mock Interview", to="/interview"),
                AssistantSuggestionOut(label="View My Resumes", to="/resumes"),
            ],
            model="resumeiq-instructor-fallback",
        )

    if any(k in low for k in ("job", "post", "match", "apply", "hiring")):
        return AssistantChatOut(
            reply=(
                "ResumeIQ helps you move straight from resume review to real applications:\n"
                "• **Related Job Posts:** Every completed analysis report automatically ranks live openings from Remotive & Arbeitnow by your resume skills, plus tailored links for LinkedIn, Indeed, Glassdoor, and Wellfound.\n"
                "• **Job Match Tool:** Click **Tailor in Job Match** on any posting (or paste your own JD) to compare Matched, Partial, and Missing keywords before applying."
            ),
            suggestions=[
                AssistantSuggestionOut(label="Open Job Match", to="/job-match"),
                AssistantSuggestionOut(label="Upload Resume", to="/resumes/upload"),
            ],
            model="resumeiq-instructor-fallback",
        )

    if any(k in low for k in ("build", "template", "pdf", "edit", "export", "create")):
        return AssistantChatOut(
            reply=(
                "You can build and export an ATS-safe resume inside ResumeIQ:\n"
                "• Choose any of the **7 unlocked templates** (ATS-Friendly, Minimalist, Modern Professional, Software Developer, Fresh Graduate, Experienced Professional, Creative Designer).\n"
                "• Edit structured sections with **live preview**, **autosave**, and **version history restore**.\n"
                "• Export a selectable-text PDF rendered cleanly on the server."
            ),
            suggestions=[
                AssistantSuggestionOut(label="Open Resume Builder", to="/builder"),
                AssistantSuggestionOut(label="Browse All 7 Templates", to="/templates"),
            ],
            model="resumeiq-instructor-fallback",
        )

    if any(k in low for k in ("price", "pricing", "free", "limit", "quota", "plan", "cost")):
        return AssistantChatOut(
            reply=(
                "ResumeIQ is **100% free of cost and unlimited**:\n"
                "• Unlimited CV uploads (PDF or DOCX, up to 5 MB each)\n"
                "• Unlimited AI resume analyses & live related job posts\n"
                "• Unlimited AI Mock Interviews with behavioral coaching\n"
                "• Job Description Matching, version comparison, and all 7 PDF templates included."
            ),
            suggestions=[
                AssistantSuggestionOut(label="Upload a Resume Now", to="/resumes/upload"),
                AssistantSuggestionOut(label="Open Dashboard", to="/dashboard"),
            ],
            model="resumeiq-instructor-fallback",
        )

    if any(k in low for k in ("privacy", "safe", "security", "data", "delete", "upload", "format", "ocr")):
        return AssistantChatOut(
            reply=(
                "Uploading is quick and private:\n"
                "• Drop a **PDF or DOCX** (up to 5 MB); scanned PDFs are read automatically with OCR.\n"
                "• Files stay in private encrypted storage with 60-second signed links and row-level isolation — never used to train third-party models.\n"
                "• You can export your JSON data or delete individual resumes / your full account anytime in Settings."
            ),
            suggestions=[
                AssistantSuggestionOut(label="Upload Resume", to="/resumes/upload"),
                AssistantSuggestionOut(label="Account Settings", to="/settings"),
            ],
            model="resumeiq-instructor-fallback",
        )

    context_note = f"\n\n{user_context}" if user_context else ""
    page_tip = f" (You're currently on `{current_path}`.)" if current_path else ""
    return AssistantChatOut(
        reply=(
            f"Welcome! I'm your **ResumeIQ Personal Instructor**.{page_tip}\n\n"
            "Here's the best way to use ResumeIQ step-by-step (100% free & unlimited):\n"
            "1. **Set your Career Domain** (`/career`) so grading uses the exact skills for your target role.\n"
            "2. **Upload your CV** (`/resumes/upload`) in PDF/DOCX to get your 7-dimension score, line-by-line fixes, and **Related Job Posts**.\n"
            "3. **Tailor & Rebuild** (`/job-match` & `/builder`) using any of the 7 ATS-safe PDF templates.\n"
            "4. **Practice Live** (`/interview`) with the AI Mock Interview & Behavioral Coach.\n\n"
            "Ask me anything — like how scores work, how to improve weak bullets, or how to use any tool!"
            + context_note
        ),
        suggestions=[
            AssistantSuggestionOut(label="Upload & Analyse CV", to="/resumes/upload"),
            AssistantSuggestionOut(label="Try Mock Interview", to="/interview"),
            AssistantSuggestionOut(label="Resume Builder", to="/builder"),
        ],
        model="resumeiq-instructor-fallback",
    )


def reply_as_instructor(
    *,
    message: str,
    history: list[AssistantMessageIn],
    current_path: str | None = None,
    user_context: str = "",
    settings: Settings | None = None,
) -> AssistantChatOut:
    """Answer user questions as the trained ResumeIQ Personal Instructor."""
    active_settings = settings or get_settings()
    api_key = _resolve_gemini_key(active_settings)
    if not api_key:
        return _deterministic_reply(message=message, current_path=current_path, user_context=user_context)

    trimmed_history = [
        {"role": "model" if item.role == "assistant" else "user", "parts": [{"text": item.content}]}
        for item in history[-10:]
    ]
    context_lines = []
    if current_path:
        context_lines.append(f"User current route in app: {current_path}")
    if user_context:
        context_lines.append(f"Signed-in user context: {user_context}")
    context_prefix = ("\n".join(context_lines) + "\n\n") if context_lines else ""

    contents = trimmed_history + [{"role": "user", "parts": [{"text": f"{context_prefix}{message.strip()}"}]}]
    payload = {
        "systemInstruction": {"parts": [{"text": INSTRUCTOR_SYSTEM_PROMPT}]},
        "contents": contents,
        "generationConfig": {
            "temperature": 0.35,
            "maxOutputTokens": 900,
            "responseMimeType": "application/json",
            "responseSchema": CHAT_SCHEMA,
        },
    }

    models = _candidate_models(active_settings)
    per_model_timeout = min(float(active_settings.ai_timeout_seconds or 15.0), 15.0)

    for model in models:
        url = f"{GEMINI_API_BASE}/{model}:generateContent"
        try:
            with httpx.Client(timeout=per_model_timeout) as client:
                response = client.post(url, params={"key": api_key}, json=payload)
        except httpx.HTTPError as exc:
            logger.warning(
                "assistant_gemini_transport_error",
                extra={"extra_fields": {"model": model, "error": str(exc)[:120]}},
            )
            continue

        if response.status_code in {401, 403, 404, 429} or response.status_code >= 500:
            logger.warning(
                "assistant_gemini_fallback_status",
                extra={"extra_fields": {"model": model, "status": response.status_code}},
            )
            continue

        if response.status_code >= 400:
            continue

        try:
            body = response.json()
            raw_text = body["candidates"][0]["content"]["parts"][0]["text"]
            parsed = _parse_json_text(raw_text)
            reply = str(parsed.get("reply") or "").strip()
            if not reply:
                continue
            suggestions = _sanitize_suggestions(parsed.get("suggestions"))
            if not suggestions:
                suggestions = _deterministic_reply(
                    message=message, current_path=current_path, user_context=""
                ).suggestions
            return AssistantChatOut(reply=reply, suggestions=suggestions, model=model)
        except Exception as exc:  # noqa: BLE001
            logger.warning(
                "assistant_gemini_parse_error",
                extra={"extra_fields": {"model": model, "error": str(exc)[:120]}},
            )
            continue

    return _deterministic_reply(message=message, current_path=current_path, user_context=user_context)

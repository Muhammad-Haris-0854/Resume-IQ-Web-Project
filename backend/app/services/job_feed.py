"""Related live job postings fetched from public job boards and ranked against a resume."""

from __future__ import annotations

import html
import re
import time
from typing import Any
from urllib.parse import quote_plus

import httpx

from app.core.logging import get_logger
from app.utils.text import normalize_whitespace

logger = get_logger(__name__)

_TAG_RE = re.compile(r"<[^>]+>")
_CACHE_TTL_SECONDS = 300.0
_CACHE_MAX_ENTRIES = 64
_FEED_CACHE: dict[str, tuple[float, list[dict[str, Any]]]] = {}


def _clean_html(raw: str | None) -> str:
    if not raw:
        return ""
    stripped = _TAG_RE.sub(" ", html.unescape(raw))
    return normalize_whitespace(stripped)


def _safe_url(url: str | None) -> str | None:
    if not url:
        return None
    trimmed = url.strip()
    if trimmed.startswith(("https://", "http://")):
        return trimmed
    return None


def _build_search_links(domain_name: str, skills: list[str]) -> list[dict[str, str]]:
    top_terms = [domain_name.strip()] if domain_name.strip() else []
    for skill in skills:
        if len(top_terms) >= 3:
            break
        if skill.strip() and skill.strip().lower() not in {t.lower() for t in top_terms}:
            top_terms.append(skill.strip())
    query = " ".join(top_terms) or "software developer"
    encoded = quote_plus(query)
    return [
        {"platform": "LinkedIn", "query": query, "url": f"https://www.linkedin.com/jobs/search/?keywords={encoded}"},
        {"platform": "Indeed", "query": query, "url": f"https://www.indeed.com/jobs?q={encoded}"},
        {"platform": "Glassdoor", "query": query, "url": f"https://www.glassdoor.com/Job/jobs.htm?sc.keyword={encoded}"},
        {"platform": "Wellfound", "query": query, "url": f"https://wellfound.com/jobs?q={encoded}"},
    ]


def _fetch_remotive(client: httpx.Client, query: str) -> list[dict[str, Any]]:
    resp = client.get(
        "https://remotive.com/api/remote-jobs",
        params={"search": query, "limit": 25},
    )
    resp.raise_for_status()
    jobs = (resp.json() or {}).get("jobs") or []
    items: list[dict[str, Any]] = []
    for job in jobs:
        url = _safe_url(job.get("url"))
        if not url:
            continue
        desc = _clean_html(job.get("description"))
        items.append(
            {
                "id": f"remotive-{job.get('id', '')}",
                "title": str(job.get("title") or "").strip()[:140],
                "company": str(job.get("company_name") or "").strip()[:120],
                "location": str(job.get("candidate_required_location") or "Remote").strip()[:120],
                "job_type": str(job.get("job_type") or "").replace("_", " ").strip()[:40] or None,
                "salary": str(job.get("salary") or "").strip()[:80] or None,
                "url": url,
                "source": "Remotive",
                "tags": [str(t)[:40] for t in (job.get("tags") or []) if t][:8],
                "snippet": desc[:260] + ("…" if len(desc) > 260 else ""),
                "description": desc[:4000],
                "published_at": str(job.get("publication_date") or "")[:40] or None,
            }
        )
    return items


def _fetch_arbeitnow(client: httpx.Client) -> list[dict[str, Any]]:
    resp = client.get("https://www.arbeitnow.com/api/job-board-api")
    resp.raise_for_status()
    jobs = (resp.json() or {}).get("data") or []
    items: list[dict[str, Any]] = []
    for job in jobs[:80]:
        url = _safe_url(job.get("url"))
        if not url:
            continue
        desc = _clean_html(job.get("description"))
        location = str(job.get("location") or ("Remote" if job.get("remote") else "")).strip()[:120]
        if job.get("remote") and "remote" not in location.lower():
            location = f"{location} (Remote)" if location else "Remote"
        job_types = job.get("job_types") or []
        items.append(
            {
                "id": f"arbeitnow-{job.get('slug', '')}",
                "title": str(job.get("title") or "").strip()[:140],
                "company": str(job.get("company_name") or "").strip()[:120],
                "location": location or "Remote",
                "job_type": str(job_types[0])[:40] if job_types else None,
                "salary": None,
                "url": url,
                "source": "Arbeitnow",
                "tags": [str(t)[:40] for t in (job.get("tags") or []) if t][:8],
                "snippet": desc[:260] + ("…" if len(desc) > 260 else ""),
                "description": desc[:4000],
                "published_at": None,
            }
        )
    return items


def _fetch_raw_jobs(query: str, client: httpx.Client | None = None) -> list[dict[str, Any]]:
    now = time.monotonic()
    cache_key = query.lower().strip()
    cached = _FEED_CACHE.get(cache_key)
    if cached and now - cached[0] < _CACHE_TTL_SECONDS:
        return cached[1]

    collected: list[dict[str, Any]] = []
    owns_client = client is None
    http = client or httpx.Client(timeout=6.0, follow_redirects=True)
    try:
        try:
            collected.extend(_fetch_remotive(http, query))
        except Exception as exc:
            logger.warning("remotive_fetch_failed", extra={"extra_fields": {"reason": str(exc)[:200]}})
        try:
            collected.extend(_fetch_arbeitnow(http))
        except Exception as exc:
            logger.warning("arbeitnow_fetch_failed", extra={"extra_fields": {"reason": str(exc)[:200]}})
    finally:
        if owns_client:
            http.close()

    if collected:
        if len(_FEED_CACHE) >= _CACHE_MAX_ENTRIES:
            oldest = min(_FEED_CACHE, key=lambda k: _FEED_CACHE[k][0])
            _FEED_CACHE.pop(oldest, None)
        _FEED_CACHE[cache_key] = (now, collected)
    return collected


def _score_job(
    job: dict[str, Any],
    *,
    domain_terms: list[str],
    candidate_skills: list[str],
) -> tuple[int, list[str]]:
    title_low = job["title"].lower()
    haystack = " ".join(
        [title_low, " ".join(t.lower() for t in job.get("tags", [])), job.get("description", "").lower()]
    )

    domain_hits = sum(1 for term in domain_terms if term in title_low)
    title_overlap = sum(1 for term in domain_terms if term in haystack)

    matched: list[str] = []
    for skill in candidate_skills:
        low = skill.lower()
        if not low:
            continue
        pattern = re.compile(rf"(?<![A-Za-z0-9+#]){re.escape(low)}(?![A-Za-z0-9+#])", re.IGNORECASE)
        if pattern.search(haystack):
            matched.append(skill)

    if not domain_hits and not title_overlap and len(matched) < 2:
        return 0, []

    skill_ratio = len(matched) / max(1, min(len(candidate_skills), 6)) if candidate_skills else 0.0
    title_bonus = min(1.0, (domain_hits * 0.6 + title_overlap * 0.25))
    score = int(round(100 * (0.65 * min(1.0, skill_ratio) + 0.35 * title_bonus)))
    return max(15, min(98, score)), matched[:8]


def find_related_jobs(
    *,
    domain_name: str,
    detected_skills: list[str],
    listed_skills: list[str],
    limit: int = 8,
    client: httpx.Client | None = None,
) -> dict[str, Any]:
    """Return ranked live job postings and tailored job-board search links."""
    merged_skills = list(dict.fromkeys([*detected_skills, *listed_skills]))
    query = domain_name.strip() or (merged_skills[0] if merged_skills else "software developer")
    # Remotive search works best with a broad primary term (e.g. "React" or "Frontend" or "Python").
    search_term = query.split()[0] if query else "developer"
    raw_jobs = _fetch_raw_jobs(search_term, client=client)

    stop = {"developer", "engineer", "designer", "analyst", "manager", "specialist"}
    domain_words = [w.lower() for w in re.findall(r"[A-Za-z0-9+#.]+", domain_name) if len(w) > 1]
    specific_terms = [w for w in domain_words if w not in stop] or domain_words

    ranked: list[tuple[int, dict[str, Any]]] = []
    seen_keys: set[tuple[str, str]] = set()
    for job in raw_jobs:
        dedupe_key = (job["title"].lower(), job["company"].lower())
        if dedupe_key in seen_keys or not job["title"]:
            continue
        score, matched = _score_job(
            job, domain_terms=specific_terms or domain_words, candidate_skills=merged_skills
        )
        if score <= 0:
            continue
        seen_keys.add(dedupe_key)
        ranked.append(
            (
                score,
                {
                    **job,
                    "match_score": score,
                    "matched_skills": matched,
                },
            )
        )

    ranked.sort(key=lambda pair: (-pair[0], -len(pair[1]["matched_skills"])))
    items = [item for _, item in ranked[:limit]]
    return {
        "query": query,
        "items": items,
        "search_links": _build_search_links(domain_name, merged_skills),
    }


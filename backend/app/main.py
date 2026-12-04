"""Application factory."""

from __future__ import annotations

import time
import uuid
from collections import defaultdict, deque
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import (
    account,
    admin,
    analyses,
    assistant,
    billing,
    builder,
    catalog,
    health,
    interview,
    job_matches,
    resumes,
)
from app.core.config import get_settings
from app.core.errors import AppError, RateLimited
from app.core.logging import configure_logging, get_logger, request_id_ctx

logger = get_logger(__name__)


class RateLimitMiddleware:
    """Fixed-window limiter per caller with bounded memory and health bypass."""

    def __init__(self, app, limit_per_minute: int, max_keys: int = 10_000) -> None:
        self.app = app
        self.limit = limit_per_minute
        self.max_keys = max_keys
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._last_prune = 0.0

    def _prune(self, now: float) -> None:
        if len(self._hits) < self.max_keys and now - self._last_prune < 60:
            return
        self._last_prune = now
        stale = [k for k, bucket in self._hits.items() if not bucket or now - bucket[-1] > 60]
        for k in stale:
            del self._hits[k]
        # Hard cap if flooded by distinct keys inside 60s
        if len(self._hits) > self.max_keys:
            excess = len(self._hits) - self.max_keys
            for k in list(self._hits)[:excess]:
                del self._hits[k]

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return
        path = scope.get("path", "")
        if path in {"/health", "/health/ready"}:
            await self.app(scope, receive, send)
            return
        headers = dict(scope.get("headers") or [])
        auth = headers.get(b"authorization", b"").decode()
        key = auth[-32:] if auth else (scope.get("client") or ("unknown",))[0]
        now = time.monotonic()
        self._prune(now)
        bucket = self._hits[key]
        while bucket and now - bucket[0] > 60:
            bucket.popleft()
        if len(bucket) >= self.limit:
            retry_after = max(1, int(60 - (now - bucket[0])))
            response = JSONResponse(
                status_code=429,
                headers={"Retry-After": str(retry_after)},
                content={"error": {"code": "RATE_LIMITED", "message": "Too many requests. Slow down."}},
            )
            await response(scope, receive, send)
            return
        bucket.append(now)
        await self.app(scope, receive, send)


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)
    logger.info(
        "api_starting",
        extra={"extra_fields": {"environment": settings.environment, "version": settings.version}},
    )
    yield
    logger.info("api_stopping")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.version,
        description=(
            "ResumeIQ API: resume extraction, AI analysis, deterministic scoring, job matching "
            "and billing."
        ),
        lifespan=lifespan,
        docs_url="/docs",
        openapi_url="/openapi.json",
    )

    # Rate limiting runs inside CORS so 429 responses always include CORS headers.
    app.add_middleware(RateLimitMiddleware, limit_per_minute=settings.rate_limit_per_minute)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-Id"],
        max_age=600,
    )

    @app.middleware("http")
    async def attach_request_id(request: Request, call_next):
        rid = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
        request.state.request_id = rid
        token = request_id_ctx.set(rid)
        started = time.perf_counter()
        try:
            response = await call_next(request)
        finally:
            request_id_ctx.reset(token)
        response.headers["X-Request-Id"] = rid
        response.headers["X-Response-Time-ms"] = f"{(time.perf_counter() - started) * 1000:.0f}"
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        logger.info(
            "request",
            extra={
                "extra_fields": {
                    "method": request.method,
                    "path": request.url.path,
                    "status": response.status_code,
                }
            },
        )
        return response

    @app.exception_handler(AppError)
    async def app_error_handler(request: Request, exc: AppError) -> JSONResponse:
        if exc.status_code >= 500:
            logger.error(
                "app_error",
                extra={"extra_fields": {"code": exc.code, "path": request.url.path}},
            )
        return JSONResponse(
            status_code=exc.status_code,
            content={
                "error": {
                    "code": exc.code,
                    "message": exc.message,
                    "details": exc.details,
                    "request_id": getattr(request.state, "request_id", "-"),
                }
            },
        )

    @app.exception_handler(RequestValidationError)
    async def validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=400,
            content={
                "error": {
                    "code": "VALIDATION_ERROR",
                    "message": "Some fields are invalid.",
                    "details": {"errors": exc.errors()[:10]},
                    "request_id": getattr(request.state, "request_id", "-"),
                }
            },
        )

    @app.exception_handler(RateLimited)
    async def rate_handler(request: Request, exc: RateLimited) -> JSONResponse:
        return JSONResponse(
            status_code=429,
            content={"error": {"code": exc.code, "message": exc.message, "details": {}}},
        )

    @app.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
        rid = getattr(request.state, "request_id", "-")
        logger.exception("unhandled_error", extra={"extra_fields": {"path": request.url.path}})
        return JSONResponse(
            status_code=500,
            content={
                "error": {
                    "code": "INTERNAL_ERROR",
                    "message": "An unexpected error occurred.",
                    "details": {},
                    "request_id": rid,
                }
            },
        )

    for module in (health, account, resumes, analyses, catalog, job_matches, builder, billing, admin, interview, assistant):
        app.include_router(module.router)

    return app


app = create_app()

"""FastAPI application entrypoint."""

from __future__ import annotations

import math
import threading
import time
import uuid

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.routes import documents, health, memory, reviews, runs
from app.core.config import get_settings
from app.core.logging import configure_logging


class _BoundedRateLimiter:
    """Thread-safe fixed-window per-client limiter with bounded key capacity."""

    def __init__(self, max_requests: int, window_seconds: float, max_keys: int = 5000) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.max_keys = max_keys
        self._lock = threading.Lock()
        self._buckets: dict[str, tuple[int, float]] = {}

    def check(self, key: str) -> int | None:
        now = time.monotonic()
        with self._lock:
            expired = [k for k, (_, reset_at) in self._buckets.items() if now >= reset_at]
            for k in expired:
                self._buckets.pop(k, None)
            entry = self._buckets.get(key)
            if entry is None:
                if len(self._buckets) >= self.max_keys:
                    oldest_key = next(iter(self._buckets))
                    self._buckets.pop(oldest_key, None)
                self._buckets[key] = (1, now + self.window_seconds)
                return None
            count, reset_at = entry
            if count >= self.max_requests:
                return max(1, math.ceil(reset_at - now))
            self._buckets[key] = (count + 1, reset_at)
            return None


def create_app() -> FastAPI:
    settings = get_settings()
    settings.validate_production_safety()
    configure_logging(settings.log_level)

    app = FastAPI(
        title=settings.app_name,
        version="0.1.0",
        docs_url="/api/docs" if settings.app_env != "production" else None,
        openapi_url="/api/openapi.json" if settings.app_env != "production" else None,
    )

    read_limiter = _BoundedRateLimiter(max_requests=180, window_seconds=60.0)
    write_limiter = _BoundedRateLimiter(max_requests=30, window_seconds=60.0)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"],
    )

    @app.middleware("http")
    async def attach_security_and_correlation(request: Request, call_next):
        raw_corr = (request.headers.get("X-Request-ID") or "").strip()
        corr_id = (
            raw_corr
            if 1 <= len(raw_corr) <= 64 and all(ch.isalnum() or ch in "-_" for ch in raw_corr)
            else str(uuid.uuid4())
        )
        path = request.url.path
        if path.startswith("/api/") and path != "/api/health/live" and request.method != "OPTIONS":
            client_ip = request.client.host if request.client else "unknown"
            limiter = write_limiter if request.method in ("POST", "PUT", "PATCH", "DELETE") else read_limiter
            retry_after = limiter.check(f"ip:{client_ip}")
            if retry_after is not None:
                return JSONResponse(
                    status_code=429,
                    headers={
                        "Retry-After": str(retry_after),
                        "X-Request-ID": corr_id,
                        "Cache-Control": "private, no-store",
                        "X-Content-Type-Options": "nosniff",
                    },
                    content={"code": "rate_limit_exceeded", "message": "Too many requests. Please wait and retry."},
                )
        response = await call_next(request)
        response.headers["X-Request-ID"] = corr_id
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if path.startswith("/api/"):
            response.headers["Cache-Control"] = "private, no-store"
            response.headers["Vary"] = "Authorization"
        if settings.app_env == "production":
            response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        return response

    @app.exception_handler(Exception)
    async def safe_unhandled_error(_request: Request, _exc: Exception):
        return JSONResponse(
            status_code=500,
            content={"code": "internal_error", "message": "Unexpected server error. Please try again later."},
        )

    app.include_router(health.router)
    app.include_router(runs.router)
    app.include_router(reviews.router)
    app.include_router(memory.router)
    app.include_router(documents.router)
    return app


app = create_app()

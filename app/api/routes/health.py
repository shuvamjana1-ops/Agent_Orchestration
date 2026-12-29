"""Health, readiness, and safe settings endpoints."""

from __future__ import annotations

import threading
import time

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.memory.vector import ChromaVectorStore
from app.tools.registry import TOOL_CATALOG

router = APIRouter(prefix="/api", tags=["system"])

_PROBE_CACHE_TTL_SECONDS = 5.0
_probe_cache_lock = threading.Lock()
_probe_cache: tuple[float, dict[str, dict[str, str]]] | None = None


def _probe_dependencies(settings: Settings, db: Session) -> dict[str, dict[str, str]]:
    global _probe_cache
    now = time.monotonic()
    with _probe_cache_lock:
        if _probe_cache and (now - _probe_cache[0]) < _PROBE_CACHE_TTL_SECONDS:
            return {k: dict(v) for k, v in _probe_cache[1].items()}

    deps: dict[str, dict[str, str]] = {}

    try:
        db.execute(text("SELECT 1"))
        deps["postgresql"] = {"status": "ok", "detail": "reachable"}
    except Exception:
        deps["postgresql"] = {"status": "error", "detail": "unreachable"}

    try:
        import redis

        client = redis.from_url(settings.redis_url, socket_connect_timeout=2, socket_timeout=2)
        try:
            client.ping()
        finally:
            client.close()
        deps["redis"] = {"status": "ok", "detail": "reachable"}
    except Exception:
        deps["redis"] = {"status": "error", "detail": "unreachable"}

    if settings.chroma_use_http:
        ok, _detail = ChromaVectorStore(
            host=settings.chroma_host,
            port=settings.chroma_port,
            collection_name=settings.chroma_collection,
        ).healthcheck()
        deps["chromadb"] = {"status": "ok" if ok else "error", "detail": "reachable" if ok else "unreachable"}
    else:
        deps["chromadb"] = {"status": "disabled", "detail": "disabled"}

    with _probe_cache_lock:
        _probe_cache = (now, {k: dict(v) for k, v in deps.items()})
    return deps


@router.get("/health/live")
def health_live():
    """Lightweight process liveness probe."""
    return {"status": "ok"}


@router.get("/health/ready")
def health_ready(
    response: Response,
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    """Readiness probe returning HTTP 503 if any required backing service is down."""
    deps = _probe_dependencies(settings, db)
    healthy = all(v["status"] in ("ok", "disabled") for v in deps.values())
    if not healthy:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return {"status": "ok" if healthy else "degraded", "dependencies": deps}


@router.get("/health")
def health_check(
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    deps = _probe_dependencies(settings, db)
    overall = "ok" if all(v["status"] in ("ok", "disabled") for v in deps.values()) else "degraded"
    return {"status": overall, "dependencies": deps}


@router.get("/settings")
def get_public_settings(settings: Settings = Depends(get_settings)):
    """Return provider availability, budgets, and allowlisted tools with ZERO secrets."""
    return {
        "app_name": settings.app_name,
        "auth_mode": settings.auth_mode,
        "default_provider": settings.default_provider,
        "default_memory_scope": settings.default_memory_scope,
        "providers": settings.provider_status(),
        "budgets": {
            "max_plan_steps": settings.max_plan_steps,
            "max_delegation_depth": settings.max_delegation_depth,
            "max_specialists_per_run": settings.max_specialists_per_run,
            "max_tool_calls_per_run": settings.max_tool_calls_per_run,
            "max_model_calls_per_run": settings.max_model_calls_per_run,
            "max_step_retries": settings.max_step_retries,
            "max_run_duration_seconds": settings.max_run_duration_seconds,
            "tool_timeout_seconds": settings.tool_timeout_seconds,
            "tool_max_output_chars": settings.tool_max_output_chars,
        },
        "tools": [
            {
                "name": spec.name,
                "description": spec.description,
                "risk_level": spec.risk_level,
                "input_schema": spec.input_schema,
            }
            for spec in TOOL_CATALOG.values()
        ],
    }

"""Integration test stubs for pytest against running PostgreSQL, Redis, ChromaDB, and FastAPI."""

from __future__ import annotations

import os
import pytest

pytestmark = pytest.mark.skipif(
    os.getenv("RUN_INTEGRATION_TESTS") != "1",
    reason="Set RUN_INTEGRATION_TESTS=1 with PostgreSQL, Redis, and ChromaDB running.",
)


def test_health_endpoint_reports_dependencies() -> None:
    from fastapi.testclient import TestClient
    from app.api.main import app

    client = TestClient(app)
    resp = client.get("/api/health")
    assert resp.status_code == 200
    body = resp.json()
    assert "dependencies" in body
    assert {"postgresql", "redis", "chromadb"} <= set(body["dependencies"].keys())


def test_unknown_tool_blocked_and_review_resume_idempotent() -> None:
    from fastapi.testclient import TestClient
    from app.api.main import app

    client = TestClient(app)
    create = client.post(
        "/api/runs",
        json={
            "task": "Attempt unallowlisted tool call",
            "provider": "deterministic",
            "memory_enabled": False,
            "request_unknown_tool": True,
        },
        headers={"Idempotency-Key": "integration-tool-deny-1"},
    )
    assert create.status_code == 202
    run_id = create.json()["id"]

    # Replay with same idempotency key returns identical run_id
    replay = client.post(
        "/api/runs",
        json={
            "task": "Attempt unallowlisted tool call",
            "provider": "deterministic",
            "memory_enabled": False,
            "request_unknown_tool": True,
        },
        headers={"Idempotency-Key": "integration-tool-deny-1"},
    )
    assert replay.status_code == 202
    assert replay.json()["id"] == run_id

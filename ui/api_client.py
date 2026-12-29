"""HTTP client used by Streamlit UI to call FastAPI. Zero direct storage access."""

from __future__ import annotations

import os
from typing import Any
from urllib.parse import quote, urlparse

import httpx


class ApiClientError(Exception):
    def __init__(self, message: str, status_code: int | None = None, code: str | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code
        self.code = code


class OrchestratorApiClient:
    def __init__(self, base_url: str | None = None, token: str | None = None, timeout: float = 15.0) -> None:
        self.base_url = (base_url or os.getenv("STREAMLIT_API_BASE_URL", "http://localhost:8000")).rstrip("/")
        self.token = (token if token is not None else os.getenv("STREAMLIT_API_TOKEN", "")).strip()
        self.timeout = timeout
        parsed = urlparse(self.base_url)
        host = (parsed.hostname or "").lower()
        if self.token and parsed.scheme.lower() == "http" and host not in ("localhost", "127.0.0.1", "::1", "api"):
            raise ValueError(
                "Refusing to send bearer token over plain http:// to a non-local host. Use https:// for STREAMLIT_API_BASE_URL."
            )

    def _headers(self, idempotency_key: str | None = None) -> dict[str, str]:
        headers = {"Accept": "application/json", "Content-Type": "application/json"}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        if idempotency_key:
            headers["Idempotency-Key"] = idempotency_key
        return headers

    def _request(
        self,
        method: str,
        path: str,
        *,
        params: dict[str, Any] | None = None,
        json_body: dict[str, Any] | None = None,
        idempotency_key: str | None = None,
    ) -> Any:
        url = f"{self.base_url}{path}"
        try:
            with httpx.Client(timeout=self.timeout) as client:
                resp = client.request(
                    method,
                    url,
                    params=params,
                    json=json_body,
                    headers=self._headers(idempotency_key),
                )
        except httpx.HTTPError as exc:
            raise ApiClientError(f"Could not reach API at {self.base_url}: {type(exc).__name__}") from exc

        if resp.status_code >= 400:
            code = None
            message = f"API returned HTTP {resp.status_code}."
            try:
                payload = resp.json()
                detail = payload.get("detail") if isinstance(payload, dict) else None
                if isinstance(detail, dict):
                    code = detail.get("code")
                    message = detail.get("message") or message
                elif isinstance(payload, dict) and payload.get("message"):
                    code = payload.get("code")
                    message = str(payload["message"])
            except Exception:
                pass
            raise ApiClientError(message, status_code=resp.status_code, code=code)
        return resp.json()

    def health(self) -> dict[str, Any]:
        return self._request("GET", "/api/health")

    def settings(self) -> dict[str, Any]:
        return self._request("GET", "/api/settings")

    def create_run(self, payload: dict[str, Any], idempotency_key: str | None = None) -> dict[str, Any]:
        return self._request("POST", "/api/runs", json_body=payload, idempotency_key=idempotency_key)

    def list_runs(self, status_filter: str = "all") -> list[dict[str, Any]]:
        return self._request("GET", "/api/runs", params={"status": status_filter})

    def get_run(self, run_id: str) -> dict[str, Any]:
        return self._request("GET", f"/api/runs/{quote(run_id, safe='')}")

    def list_run_events(self, run_id: str) -> list[dict[str, Any]]:
        return self._request("GET", f"/api/runs/{quote(run_id, safe='')}/events")

    def cancel_run(self, run_id: str) -> dict[str, Any]:
        return self._request("POST", f"/api/runs/{quote(run_id, safe='')}/cancel")

    def retry_run(self, run_id: str) -> dict[str, Any]:
        return self._request("POST", f"/api/runs/{quote(run_id, safe='')}/retry")

    def list_reviews(self, state: str = "pending") -> list[dict[str, Any]]:
        return self._request("GET", "/api/reviews", params={"state": state})

    def submit_review_decision(
        self,
        review_id: str,
        payload: dict[str, Any],
        idempotency_key: str | None = None,
    ) -> dict[str, Any]:
        return self._request(
            "POST",
            f"/api/reviews/{quote(review_id, safe='')}/decision",
            json_body=payload,
            idempotency_key=idempotency_key,
        )

    def list_memory(self, scope: str = "all", q: str = "") -> list[dict[str, Any]]:
        params: dict[str, Any] = {"scope": scope}
        if q.strip():
            params["q"] = q.strip()
        return self._request("GET", "/api/memory", params=params)

    def create_memory(self, payload: dict[str, Any]) -> dict[str, Any]:
        return self._request("POST", "/api/memory", json_body=payload)

    def delete_memory(self, memory_id: str) -> dict[str, Any]:
        return self._request("DELETE", f"/api/memory/{quote(memory_id, safe='')}")

    def clear_memory_scope(self, scope: str) -> dict[str, Any]:
        return self._request("DELETE", "/api/memory", params={"scope": scope})

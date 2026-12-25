"""Deny-by-default tool registry with allowlist authorization, timeout, and output bounds."""

from __future__ import annotations

import concurrent.futures
import time
from dataclasses import dataclass, field
from typing import Any, Callable

from app.core.policies import check_tool_authorization
from app.core.security import detect_prompt_injection_signals, frame_untrusted_data, redact_secrets
from app.tools.builtin import (
    ToolExecutionResult,
    compute_text_metrics,
    get_datetime_info,
    safe_calculate,
    search_user_documents,
)


@dataclass(frozen=True)
class ToolSpec:
    name: str
    description: str
    risk_level: str
    input_schema: dict[str, str]
    requires_review: bool = False


@dataclass(frozen=True)
class ToolInvocationRecord:
    tool_name: str
    specialist: str
    input_summary: str
    output_summary: str
    status: str  # succeeded | denied | failed | timeout | deduplicated
    duration_ms: int
    idempotency_key: str
    error_code: str | None = None
    injection_signals: list[str] = field(default_factory=list)
    result_data: dict[str, Any] = field(default_factory=dict)


TOOL_CATALOG: dict[str, ToolSpec] = {
    "calculator": ToolSpec(
        name="calculator",
        description="Safe AST-based arithmetic calculator (no code execution).",
        risk_level="low",
        input_schema={"expression": "str (arithmetic expression, max 200 chars)"},
    ),
    "datetime_info": ToolSpec(
        name="datetime_info",
        description="Returns current UTC ISO timestamp and weekday.",
        risk_level="low",
        input_schema={"tz_label": "str (optional label, default UTC)"},
    ),
    "document_search": ToolSpec(
        name="document_search",
        description="Keyword search over owner-scoped user-provided documents. Results are marked untrusted.",
        risk_level="low",
        input_schema={"query": "str", "max_results": "int (1-5)"},
    ),
    "text_metrics": ToolSpec(
        name="text_metrics",
        description="Computes character, word, line, and sentence counts.",
        risk_level="low",
        input_schema={"text": "str"},
    ),
}


class ToolRegistry:
    """Executes only explicitly registered, policy-allowlisted tools."""

    def __init__(
        self,
        timeout_seconds: int = 10,
        max_output_chars: int = 4000,
    ) -> None:
        self.timeout_seconds = timeout_seconds
        self.max_output_chars = max_output_chars
        self._idempotency_cache: dict[str, ToolInvocationRecord] = {}
        self._handlers: dict[str, Callable[..., ToolExecutionResult]] = {
            "calculator": self._run_calculator,
            "datetime_info": self._run_datetime,
            "document_search": self._run_document_search,
            "text_metrics": self._run_text_metrics,
        }

    def list_specs(self) -> list[ToolSpec]:
        return list(TOOL_CATALOG.values())

    def invoke(
        self,
        *,
        specialist: str,
        tool_name: str,
        arguments: dict[str, Any],
        idempotency_key: str,
        documents: list[dict[str, str]] | None = None,
        simulate_failure: bool = False,
    ) -> ToolInvocationRecord:
        """Authorize, validate, bound, execute, and record a single tool call."""
        started = time.monotonic()

        if idempotency_key in self._idempotency_cache:
            cached = self._idempotency_cache[idempotency_key]
            return ToolInvocationRecord(
                tool_name=cached.tool_name,
                specialist=cached.specialist,
                input_summary=cached.input_summary,
                output_summary=cached.output_summary,
                status="deduplicated",
                duration_ms=0,
                idempotency_key=idempotency_key,
                error_code=cached.error_code,
                injection_signals=list(cached.injection_signals),
                result_data=dict(cached.result_data),
            )

        safe_input_summary = redact_secrets(str(arguments))[:280]

        # Deterministic deny-by-default authorization check BEFORE dispatch.
        decision = check_tool_authorization(specialist, tool_name)
        if not decision.allowed or tool_name not in self._handlers:
            record = ToolInvocationRecord(
                tool_name=tool_name,
                specialist=specialist,
                input_summary=safe_input_summary,
                output_summary=decision.reason,
                status="denied",
                duration_ms=int((time.monotonic() - started) * 1000),
                idempotency_key=idempotency_key,
                error_code=decision.rule_id,
            )
            self._idempotency_cache[idempotency_key] = record
            return record

        if simulate_failure:
            record = ToolInvocationRecord(
                tool_name=tool_name,
                specialist=specialist,
                input_summary=safe_input_summary,
                output_summary=f"Simulated tool failure for '{tool_name}'.",
                status="failed",
                duration_ms=int((time.monotonic() - started) * 1000),
                idempotency_key=idempotency_key,
                error_code="simulated_tool_failure",
            )
            return record

        handler = self._handlers[tool_name]
        pool = concurrent.futures.ThreadPoolExecutor(max_workers=1)
        future = pool.submit(handler, arguments, documents or [])
        try:
            res = future.result(timeout=self.timeout_seconds)
        except concurrent.futures.TimeoutError:
            pool.shutdown(wait=False, cancel_futures=True)
            record = ToolInvocationRecord(
                tool_name=tool_name,
                specialist=specialist,
                input_summary=safe_input_summary,
                output_summary=f"Tool '{tool_name}' exceeded timeout of {self.timeout_seconds}s.",
                status="timeout",
                duration_ms=int((time.monotonic() - started) * 1000),
                idempotency_key=idempotency_key,
                error_code="tool_timeout",
            )
            return record
        except Exception as exc:
            pool.shutdown(wait=False, cancel_futures=True)
            record = ToolInvocationRecord(
                tool_name=tool_name,
                specialist=specialist,
                input_summary=safe_input_summary,
                output_summary=redact_secrets(str(exc))[:300],
                status="failed",
                duration_ms=int((time.monotonic() - started) * 1000),
                idempotency_key=idempotency_key,
                error_code="tool_exception",
            )
            return record
        else:
            pool.shutdown(wait=False)

        duration_ms = int((time.monotonic() - started) * 1000)
        if not res.ok:
            record = ToolInvocationRecord(
                tool_name=tool_name,
                specialist=specialist,
                input_summary=safe_input_summary,
                output_summary=redact_secrets(res.error or "Tool execution failed.")[:300],
                status="failed",
                duration_ms=duration_ms,
                idempotency_key=idempotency_key,
                error_code=res.error_code or "tool_error",
            )
            return record

        injection_hits = detect_prompt_injection_signals(res.output) if res.untrusted else []
        bounded_output = redact_secrets(res.output)[: self.max_output_chars]
        if res.untrusted:
            bounded_output = frame_untrusted_data(f"tool:{tool_name}", bounded_output, self.max_output_chars)

        record = ToolInvocationRecord(
            tool_name=tool_name,
            specialist=specialist,
            input_summary=safe_input_summary,
            output_summary=bounded_output,
            status="succeeded",
            duration_ms=duration_ms,
            idempotency_key=idempotency_key,
            injection_signals=injection_hits,
            result_data=res.data,
        )
        self._idempotency_cache[idempotency_key] = record
        return record

    @staticmethod
    def _run_calculator(args: dict[str, Any], _docs: list[dict[str, str]]) -> ToolExecutionResult:
        return safe_calculate(str(args.get("expression", "")))

    @staticmethod
    def _run_datetime(args: dict[str, Any], _docs: list[dict[str, str]]) -> ToolExecutionResult:
        return get_datetime_info(str(args.get("tz_label", "UTC")))

    @staticmethod
    def _run_document_search(args: dict[str, Any], docs: list[dict[str, str]]) -> ToolExecutionResult:
        max_results = args.get("max_results", 3)
        try:
            limit = int(max_results)
        except (TypeError, ValueError):
            limit = 3
        return search_user_documents(str(args.get("query", "")), docs, limit)

    @staticmethod
    def _run_text_metrics(args: dict[str, Any], _docs: list[dict[str, str]]) -> ToolExecutionResult:
        return compute_text_metrics(str(args.get("text", "")))

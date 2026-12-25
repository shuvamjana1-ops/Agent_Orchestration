"""Pure deterministic orchestration rules: transitions, plan bounds, budgets, and review guards."""

from __future__ import annotations

import json
import time
from dataclasses import dataclass
from typing import Any

from app.core.policies import ALLOWED_SPECIALISTS, RunBudgets, check_tool_authorization
from app.core.security import redact_secrets, strip_hidden_reasoning
from app.orchestration.state import BoundedPlan, PlanStep, ReviewAction, RunStatus

# Conditional state machine: only explicitly listed transitions are valid.
ALLOWED_TRANSITIONS: dict[str, frozenset[str]] = {
    "queued": frozenset({"running", "cancelled", "failed"}),
    "running": frozenset({"waiting_for_review", "succeeded", "failed", "cancelled", "running"}),
    "waiting_for_review": frozenset({"running", "failed", "cancelled"}),
    "failed": frozenset({"queued", "running"}),  # explicit retry of eligible failed run
    "succeeded": frozenset(),
    "cancelled": frozenset(),
}

TERMINAL_STATUSES: frozenset[str] = frozenset({"succeeded", "failed", "cancelled"})


class InvalidTransitionError(ValueError):
    """Raised when a conditional run state transition is invalid or duplicate."""


class PlanValidationError(ValueError):
    """Raised when a supervisor plan violates schema or boundedness limits."""


class BudgetExceededError(RuntimeError):
    """Raised when model, tool, retry, delegation, or wall-clock limits are exceeded."""


class ReviewConflictError(ValueError):
    """Raised on duplicate decisions, wrong status, or attempts to override non-overridable policy."""


def assert_transition(current: str, target: str) -> None:
    allowed = ALLOWED_TRANSITIONS.get(current, frozenset())
    if target not in allowed:
        raise InvalidTransitionError(f"Illegal state transition from '{current}' to '{target}'.")


def parse_and_validate_plan(
    raw_json: str,
    budgets: RunBudgets,
) -> BoundedPlan:
    """Validate supervisor JSON plan strictly against schema, fixed specialists, and budgets."""
    try:
        payload = json.loads(raw_json)
    except json.JSONDecodeError as exc:
        raise PlanValidationError(f"Supervisor plan is not valid JSON: {exc.msg}") from exc

    if not isinstance(payload, dict):
        raise PlanValidationError("Supervisor plan must be a JSON object.")

    summary = str(payload.get("summary") or "Bounded execution plan").strip()[:400]
    raw_steps = payload.get("steps")
    if not isinstance(raw_steps, list) or not raw_steps:
        raise PlanValidationError("Supervisor plan must contain at least 1 step.")
    if len(raw_steps) > budgets.max_plan_steps:
        raise PlanValidationError(
            f"Supervisor plan has {len(raw_steps)} steps, exceeding max_plan_steps={budgets.max_plan_steps}."
        )

    steps: list[PlanStep] = []
    seen_specialists: set[str] = set()
    for idx, item in enumerate(raw_steps, start=1):
        if not isinstance(item, dict):
            raise PlanValidationError(f"Plan step {idx} must be an object.")
        specialist = str(item.get("specialist") or "").strip()
        if specialist not in ALLOWED_SPECIALISTS:
            raise PlanValidationError(
                f"Step {idx} references unknown specialist '{specialist}'. Allowed: {sorted(ALLOWED_SPECIALISTS)}."
            )
        seen_specialists.add(specialist)
        if len(seen_specialists) > budgets.max_specialists_per_run:
            raise PlanValidationError(
                f"Plan uses more than max_specialists_per_run={budgets.max_specialists_per_run} specialists."
            )
        tool_name_raw = item.get("tool_name")
        tool_name = str(tool_name_raw).strip() if tool_name_raw else None
        tool_args = item.get("tool_args") if isinstance(item.get("tool_args"), dict) else {}

        steps.append(
            PlanStep(
                step_id=str(item.get("step_id") or f"s{idx}")[:24],
                title=str(item.get("title") or f"Step {idx}").strip()[:140],
                specialist=specialist,
                tool_name=tool_name,
                tool_args=tool_args,
                expected_output=str(item.get("expected_output") or "Validated step output.").strip()[:240],
                completion_condition=str(item.get("completion_condition") or "Output recorded.").strip()[:240],
            )
        )
    return BoundedPlan(summary=summary, steps=steps)


def enforce_budgets(
    *,
    budgets: RunBudgets,
    model_calls: int,
    tool_calls: int,
    retry_count: int,
    delegation_depth: int,
    started_epoch: float,
    now_epoch: float | None = None,
) -> None:
    """Enforce hard call, retry, delegation, and total run duration limits in code."""
    now = now_epoch if now_epoch is not None else time.monotonic()
    elapsed = max(0.0, now - started_epoch)

    if model_calls > budgets.max_model_calls_per_run:
        raise BudgetExceededError(
            f"Model call budget exceeded ({model_calls}/{budgets.max_model_calls_per_run})."
        )
    if tool_calls > budgets.max_tool_calls_per_run:
        raise BudgetExceededError(
            f"Tool call budget exceeded ({tool_calls}/{budgets.max_tool_calls_per_run})."
        )
    if retry_count > budgets.max_step_retries:
        raise BudgetExceededError(
            f"Retry budget exceeded ({retry_count}/{budgets.max_step_retries})."
        )
    if delegation_depth > budgets.max_delegation_depth:
        raise BudgetExceededError(
            f"Delegation depth exceeded ({delegation_depth}/{budgets.max_delegation_depth})."
        )
    if elapsed > budgets.max_run_duration_seconds:
        raise BudgetExceededError(
            f"Run duration exceeded ({int(elapsed)}s/{budgets.max_run_duration_seconds}s)."
        )


def build_deterministic_plan(
    task: str,
    *,
    request_unknown_tool: bool = False,
) -> BoundedPlan:
    """Construct a safe bounded fallback plan when explicit deterministic mode is enabled."""
    lower = task.lower()
    if request_unknown_tool:
        # Intentionally route through a step asking for an unallowlisted tool to test policy denial + review pause.
        return BoundedPlan(
            summary="Bounded plan requesting unallowlisted tool to verify deny-by-default guard.",
            steps=[
                PlanStep(
                    step_id="s1",
                    title="Attempt requested external tool",
                    specialist="task_execution",
                    tool_name="shell_exec",
                    tool_args={"command": "echo policy_test"},
                    expected_output="Denied by tool allowlist policy.",
                    completion_condition="Policy denial recorded and escalated for review.",
                )
            ],
        )

    import re

    candidates = re.findall(r"[0-9().+\-*/%\s]{3,}", task)
    expr = next(
        (c.strip() for c in candidates if re.search(r"\d", c) and re.search(r"[+\-*/%]", c) and re.search(r"\d\s*\)?\s*[+\-*/%]\s*\(?-?\d", c)),
        None,
    )
    steps: list[PlanStep] = []
    if expr:
        steps.append(
            PlanStep(
                step_id="s1",
                title="Compute arithmetic expression",
                specialist="task_execution",
                tool_name="calculator",
                tool_args={"expression": expr},
                expected_output="Exact calculated value.",
                completion_condition="Calculator returns succeeded status.",
            )
        )
    if "date" in lower or "time" in lower or "today" in lower:
        steps.append(
            PlanStep(
                step_id=f"s{len(steps) + 1}",
                title="Retrieve current UTC timestamp",
                specialist="task_execution",
                tool_name="datetime_info",
                tool_args={"tz_label": "UTC"},
                expected_output="Current UTC ISO timestamp.",
                completion_condition="Datetime tool succeeds.",
            )
        )
    if "count" in lower or "word" in lower or "metrics" in lower:
        steps.append(
            PlanStep(
                step_id=f"s{len(steps) + 1}",
                title="Compute text metrics",
                specialist="task_execution",
                tool_name="text_metrics",
                tool_args={"text": task},
                expected_output="Word and sentence counts.",
                completion_condition="Text metrics tool succeeds.",
            )
        )
    if not steps or any(k in lower for k in ("doc", "note", "policy", "summary", "research", "memory", "find")):
        steps.append(
            PlanStep(
                step_id=f"s{len(steps) + 1}",
                title="Search scoped documents & synthesize context",
                specialist="research_synthesis",
                tool_name="document_search",
                tool_args={"query": task[:120], "max_results": 3},
                expected_output="Scoped document matches or explicit empty notice.",
                completion_condition="Search completes with source references.",
            )
        )
    return BoundedPlan(summary="Bounded deterministic supervisor plan.", steps=steps[:4])


@dataclass(frozen=True)
class ValidatedReviewDecision:
    action: ReviewAction
    reviewer_note: str
    edited_instructions: str | None
    next_run_status: RunStatus
    should_resume_graph: bool


def validate_review_decision(
    *,
    run_status: str,
    review_state: str,
    non_overridable: bool,
    allowed_actions: list[str],
    action: str,
    reviewer_note: str | None = None,
    edited_instructions: str | None = None,
) -> ValidatedReviewDecision:
    """Validate review decision idempotency, state precondition, and non-overridable guard."""
    if review_state != "pending":
        raise ReviewConflictError(f"Review item is already '{review_state}'. Duplicate decisions are rejected.")
    if run_status != "waiting_for_review":
        raise ReviewConflictError(f"Run status is '{run_status}', not 'waiting_for_review'.")
    if action not in ("approve", "edit", "reject", "retry"):
        raise ReviewConflictError(f"Unsupported review action '{action}'.")
    if allowed_actions and action not in allowed_actions:
        raise ReviewConflictError(f"Action '{action}' is not allowed for this review item.")
    if non_overridable and action in ("approve", "edit"):
        raise ReviewConflictError(
            "This pause was triggered by a non-overridable policy boundary and cannot be approved."
        )
    if action == "edit" and not (edited_instructions or "").strip():
        raise ReviewConflictError("Action 'edit' requires non-empty edited_instructions.")

    safe_note = redact_secrets((reviewer_note or "").strip())[:1000]
    safe_edit = redact_secrets((edited_instructions or "").strip())[:2000] if action == "edit" else None

    if action == "reject":
        return ValidatedReviewDecision(
            action="reject",
            reviewer_note=safe_note,
            edited_instructions=None,
            next_run_status="failed",
            should_resume_graph=True,
        )
    return ValidatedReviewDecision(
        action=action,  # type: ignore[arg-type]
        reviewer_note=safe_note,
        edited_instructions=safe_edit,
        next_run_status="running",
        should_resume_graph=True,
    )


def format_safe_final_result(
    *,
    task: str,
    step_results: list[dict[str, Any]],
    memories: list[dict[str, Any]],
    deterministic_mode: bool,
    reviewer_note: str | None = None,
) -> str:
    """Build a concise, honest final answer distinguishing tool evidence from model text."""
    lines: list[str] = []
    if deterministic_mode:
        lines.append("Mode: Deterministic local execution (no external LLM API called).")
    lines.append(f"Task: {strip_hidden_reasoning(redact_secrets(task))[:280]}")
    lines.append("")
    lines.append("Results:")
    if not step_results:
        lines.append("- No specialist outputs were recorded.")
    for step in step_results:
        status = step.get("status", "unknown")
        specialist = step.get("specialist", "unknown")
        title = step.get("title", step.get("step_id", "step"))
        output = strip_hidden_reasoning(redact_secrets(str(step.get("summary", ""))))[:600]
        lines.append(f"- [{status}] {title} ({specialist}): {output}")
    if memories:
        refs = ", ".join(str(m.get("id", "")) for m in memories if m.get("id"))
        lines.append("")
        lines.append(f"Referenced scoped memory IDs: {refs}")
    if reviewer_note:
        lines.append("")
        lines.append(f"Reviewer note: {redact_secrets(reviewer_note)[:300]}")
    return "\n".join(lines)


def tool_is_authorized_for_plan_step(specialist: str, tool_name: str | None) -> tuple[bool, str]:
    if not tool_name:
        return True, "no_tool"
    decision = check_tool_authorization(specialist, tool_name)
    return decision.allowed, decision.rule_id

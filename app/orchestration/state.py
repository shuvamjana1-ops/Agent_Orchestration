"""Typed state definitions for the LangGraph supervisor workflow."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Literal, TypedDict

RunStatus = Literal[
    "queued",
    "running",
    "waiting_for_review",
    "succeeded",
    "failed",
    "cancelled",
]

ReviewAction = Literal["approve", "edit", "reject", "retry"]


@dataclass(frozen=True)
class PlanStep:
    step_id: str
    title: str
    specialist: str
    tool_name: str | None
    tool_args: dict[str, Any]
    expected_output: str
    completion_condition: str


@dataclass(frozen=True)
class BoundedPlan:
    summary: str
    steps: list[PlanStep] = field(default_factory=list)


class RunGraphState(TypedDict, total=False):
    run_id: str
    thread_id: str
    owner_id: str
    task: str
    provider: str
    model: str
    memory_enabled: bool
    memory_scope: str
    simulate_tool_failure: bool
    request_unknown_tool: bool

    # Runtime budgets & counters
    budgets: dict[str, int]
    started_epoch: float
    model_calls: int
    tool_calls: int
    retry_count: int
    delegation_depth: int
    total_tokens: int
    deterministic_mode: bool

    # Workflow artifacts
    status: RunStatus
    policy_allowed: bool
    policy_reason: str
    policy_rule_id: str
    retrieved_memories: list[dict[str, Any]]
    plan: dict[str, Any]
    current_step_index: int
    active_specialist: str | None
    step_results: list[dict[str, Any]]
    tool_records: list[dict[str, Any]]
    validation_passed: bool
    validation_note: str

    # Human review & resume
    needs_review: bool
    review_reason: str | None
    review_reason_code: str | None
    review_proposed_action: str | None
    review_non_overridable: bool
    review_item_id: str | None
    review_decision: dict[str, Any] | None
    edited_instructions: str | None
    resume_skip_tool_failure: bool

    # Output & errors
    final_result: str | None
    error_summary: str | None
    error_code: str | None
    memory_candidate: str | None
    events: list[dict[str, Any]]

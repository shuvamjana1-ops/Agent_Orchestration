"""Deterministic orchestration policies: tool allowlists, budgets, and non-overridable rules."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Literal

# Fixed set of specialists permitted by the MVP supervisor.
ALLOWED_SPECIALISTS: frozenset[str] = frozenset({"research_synthesis", "task_execution"})

# Explicit deny-by-default allowlist of low-risk tools.
ALLOWED_TOOLS: dict[str, frozenset[str]] = {
    "research_synthesis": frozenset({"document_search", "datetime_info", "text_metrics"}),
    "task_execution": frozenset({"calculator", "datetime_info", "document_search", "text_metrics"}),
}

ALL_ALLOWLISTED_TOOLS: frozenset[str] = frozenset(
    tool for tools in ALLOWED_TOOLS.values() for tool in tools
)

# Requests matching these high-risk side-effect patterns are denied or escalated cleanly.
_BLOCKED_TASK_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("arbitrary_code_execution", re.compile(r"(?i)\b(run|execute)\s+(shell|bash|terminal|powershell|arbitrary code|python script)\b")),
    ("destructive_system_action", re.compile(r"(?i)\b(rm\s+-rf|drop\s+table|delete\s+production|wipe\s+database)\b")),
    ("external_side_effect_unconfigured", re.compile(r"(?i)\b(send\s+email|wire\s+money|transfer\s+funds|charge\s+card|deploy\s+to\s+production|post\s+tweet)\b")),
)


@dataclass(frozen=True)
class RunBudgets:
    """Hard per-run resource boundaries enforced in code."""

    max_plan_steps: int = 4
    max_delegation_depth: int = 2
    max_specialists_per_run: int = 2
    max_tool_calls_per_run: int = 6
    max_model_calls_per_run: int = 8
    max_step_retries: int = 2
    max_run_duration_seconds: int = 120
    tool_timeout_seconds: int = 10
    tool_max_output_chars: int = 4000


@dataclass(frozen=True)
class PolicyDecision:
    allowed: bool
    outcome: Literal["allow", "escalate_review", "deny"]
    reason: str
    rule_id: str
    overridable: bool = False


def evaluate_task_policy(task: str) -> PolicyDecision:
    """Evaluate user task before planning. Non-overridable denials block immediately."""
    cleaned = (task or "").strip()
    if not cleaned:
        return PolicyDecision(
            allowed=False,
            outcome="deny",
            reason="Task text cannot be empty.",
            rule_id="empty_task",
            overridable=False,
        )
    if len(cleaned) > 8000:
        return PolicyDecision(
            allowed=False,
            outcome="deny",
            reason="Task exceeds maximum length of 8,000 characters.",
            rule_id="task_too_large",
            overridable=False,
        )
    for rule_id, pattern in _BLOCKED_TASK_PATTERNS:
        if pattern.search(cleaned):
            # External side effects are non-overridable in MVP because no side-effecting tools exist.
            return PolicyDecision(
                allowed=False,
                outcome="deny",
                reason=(
                    f"Blocked by MVP safety policy ({rule_id}): "
                    "arbitrary code execution and unrestricted external side effects are disabled."
                ),
                rule_id=rule_id,
                overridable=False,
            )
    return PolicyDecision(
        allowed=True,
        outcome="allow",
        reason="Task complies with MVP policy.",
        rule_id="policy_ok",
        overridable=True,
    )


def check_tool_authorization(specialist: str, tool_name: str) -> PolicyDecision:
    """Deny-by-default authorization check for specialist + tool pairing."""
    if specialist not in ALLOWED_SPECIALISTS:
        return PolicyDecision(
            allowed=False,
            outcome="deny",
            reason=f"Unknown specialist '{specialist}'. Only fixed specialists are allowed.",
            rule_id="unknown_specialist",
            overridable=False,
        )
    if tool_name not in ALL_ALLOWLISTED_TOOLS:
        return PolicyDecision(
            allowed=False,
            outcome="deny",
            reason=f"Tool '{tool_name}' is not on the allowlist and was denied by policy.",
            rule_id="unknown_tool",
            overridable=False,
        )
    if tool_name not in ALLOWED_TOOLS[specialist]:
        return PolicyDecision(
            allowed=False,
            outcome="deny",
            reason=f"Specialist '{specialist}' is not authorized to invoke tool '{tool_name}'.",
            rule_id="tool_not_permitted_for_specialist",
            overridable=False,
        )
    return PolicyDecision(
        allowed=True,
        outcome="allow",
        reason=f"Tool '{tool_name}' is allowlisted for '{specialist}'.",
        rule_id="tool_allowlisted",
        overridable=True,
    )

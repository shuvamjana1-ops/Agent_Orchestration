"""Pydantic request/response schemas for the FastAPI control plane."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, Field


class CreateRunRequest(BaseModel):
    task: str = Field(..., min_length=1, max_length=8000)
    provider: Literal["gemini", "openai"] | None = None
    model: str | None = Field(default=None, max_length=80)
    memory_enabled: bool = True
    memory_scope: str = Field(default="default", max_length=64)
    simulate_tool_failure: bool = False
    request_unknown_tool: bool = False


class RunSummaryResponse(BaseModel):
    id: str
    task_title: str
    status: str
    provider: str
    model: str
    memory_enabled: bool
    memory_scope: str
    deterministic_mode: bool
    model_calls: int
    tool_calls: int
    retry_count: int
    created_at: datetime
    started_at: datetime | None = None
    completed_at: datetime | None = None


class RunDetailResponse(RunSummaryResponse):
    task: str
    thread_id: str
    checkpoint_id: str | None = None
    budgets: dict[str, Any]
    plan: dict[str, Any] | None = None
    matched_memory_ids: list[str]
    final_result: str | None = None
    error_summary: str | None = None
    error_code: str | None = None
    total_tokens: int | None = None
    tool_invocations: list[dict[str, Any]] = Field(default_factory=list)
    active_review_id: str | None = None


class RunEventResponse(BaseModel):
    id: str
    sequence: int
    actor: str
    node: str
    event_type: str
    outcome: str
    summary: str
    tool_name: str | None = None
    metadata: dict[str, Any]
    created_at: datetime


class ReviewItemResponse(BaseModel):
    id: str
    run_id: str
    pause_reason: str
    reason_code: str
    context_summary: str
    proposed_action: str
    evidence: dict[str, Any]
    allowed_actions: list[str]
    non_overridable: bool
    state: str
    decision: str | None = None
    reviewer_note: str | None = None
    edited_instructions: str | None = None
    created_at: datetime
    decided_at: datetime | None = None


class ReviewDecisionRequest(BaseModel):
    action: Literal["approve", "edit", "reject", "retry"]
    reviewer_note: str = Field(default="", max_length=1000)
    edited_instructions: str | None = Field(default=None, max_length=2000)


class CreateMemoryRequest(BaseModel):
    scope: str = Field(default="default", max_length=64)
    category: Literal["episodic", "knowledge", "preference"] = "knowledge"
    content: str = Field(..., min_length=1, max_length=2000)
    source_run_id: str | None = None


class MemoryItemResponse(BaseModel):
    id: str
    owner_id: str
    scope: str
    category: str
    content: str
    source_run_id: str | None = None
    vector_sync_state: str
    created_at: datetime


class CreateDocumentRequest(BaseModel):
    scope: str = Field(default="default", max_length=64)
    title: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., min_length=1, max_length=20000)


class DocumentResponse(BaseModel):
    id: str
    scope: str
    title: str
    content: str
    created_at: datetime

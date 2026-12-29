"""Runs API: create, list, inspect, trace events, cancel, and retry."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import and_, desc, func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_owner
from app.api.schemas import CreateRunRequest, RunDetailResponse, RunEventResponse, RunSummaryResponse
from app.core.config import Settings, get_settings
from app.core.policies import evaluate_task_policy
from app.core.security import redact_secrets, validate_scope_name
from app.db.models import ReviewItem, Run, RunEvent, ToolInvocation
from app.db.session import get_db
from app.orchestration.engine import InvalidTransitionError, assert_transition
from app.workers.tasks import execute_run_task

router = APIRouter(prefix="/api/runs", tags=["runs"])


def _to_summary(run: Run) -> RunSummaryResponse:
    return RunSummaryResponse(
        id=run.id,
        task_title=run.task_title,
        status=run.status,
        provider=run.provider,
        model=run.model,
        memory_enabled=run.memory_enabled,
        memory_scope=run.memory_scope,
        deterministic_mode=run.deterministic_mode,
        model_calls=run.model_calls,
        tool_calls=run.tool_calls,
        retry_count=run.retry_count,
        created_at=run.created_at,
        started_at=run.started_at,
        completed_at=run.completed_at,
    )


def _to_detail(db: Session, run: Run) -> RunDetailResponse:
    invocations = db.execute(
        select(ToolInvocation).where(ToolInvocation.run_id == run.id).order_by(ToolInvocation.created_at.asc())
    ).scalars().all()
    pending_review = db.execute(
        select(ReviewItem.id)
        .where(and_(ReviewItem.run_id == run.id, ReviewItem.state == "pending"))
        .limit(1)
    ).scalar_one_or_none()
    return RunDetailResponse(
        **_to_summary(run).model_dump(),
        task=run.task,
        thread_id=run.thread_id,
        checkpoint_id=run.checkpoint_id,
        budgets=run.budgets,
        plan=run.plan,
        matched_memory_ids=list(run.matched_memory_ids or []),
        final_result=run.final_result,
        error_summary=run.error_summary,
        error_code=run.error_code,
        total_tokens=run.total_tokens,
        tool_invocations=[
            {
                "id": inv.id,
                "tool_name": inv.tool_name,
                "specialist": inv.specialist,
                "input_summary": inv.input_summary,
                "output_summary": inv.output_summary,
                "status": inv.status,
                "duration_ms": inv.duration_ms,
                "error_code": inv.error_code,
            }
            for inv in invocations
        ],
        active_review_id=pending_review,
    )


@router.post("", response_model=RunDetailResponse, status_code=status.HTTP_202_ACCEPTED)
def create_run(
    body: CreateRunRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    owner_id: str = Depends(get_current_owner),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    # Return existing run safely when Idempotency-Key matches.
    if idempotency_key:
        existing = db.execute(
            select(Run).where(and_(Run.owner_id == owner_id, Run.idempotency_key == idempotency_key.strip()[:128]))
        ).scalar_one_or_none()
        if existing:
            return _to_detail(db, existing)

    try:
        scope = validate_scope_name(body.memory_scope)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_scope", "message": str(exc)}) from exc

    policy = evaluate_task_policy(body.task)
    if not policy.allowed:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={"code": policy.rule_id, "message": policy.reason, "overridable": policy.overridable},
        )

    provider = body.provider or settings.default_provider
    status_map = settings.provider_status()
    if provider not in status_map or not status_map[provider]["configured"]:
        reason = (status_map.get(provider) or {}).get("reason") or f"Provider '{provider}' is not configured."
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail={"code": "provider_not_configured", "provider": provider, "message": reason},
        )

    model = (body.model or str(status_map[provider]["default_model"])).strip()
    if not settings.is_model_allowed(provider, model):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail={
                "code": "invalid_model",
                "message": f"Model '{model}' is not allowlisted for provider '{provider}'.",
                "allowed_models": settings.allowed_models_for(provider),
            },
        )
    run_id = str(uuid.uuid4())
    run = Run(
        id=run_id,
        owner_id=owner_id,
        thread_id=f"thread_{run_id}",
        idempotency_key=idempotency_key.strip()[:128] if idempotency_key else None,
        task=redact_secrets(body.task.strip()),
        task_title=redact_secrets(body.task.strip())[:100],
        status="queued",
        provider=provider,
        model=model,
        memory_enabled=body.memory_enabled,
        memory_scope=scope,
        simulate_tool_failure=body.simulate_tool_failure,
        request_unknown_tool=body.request_unknown_tool,
        deterministic_mode=False,
        budgets={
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
    )
    db.add(run)
    db.flush()
    db.add(
        RunEvent(
            run_id=run.id,
            sequence=1,
            actor="api",
            node="enqueue",
            event_type="run_queued",
            outcome="info",
            summary=f"Run queued for provider '{provider}' (memory={'on' if body.memory_enabled else 'off'}, scope='{scope}').",
            metadata_json={"provider": provider, "model": model},
        )
    )
    db.commit()

    # Enqueue background Celery task outside API request thread.
    try:
        async_result = execute_run_task.delay(run.id)
        run.celery_task_id = async_result.id
        db.commit()
    except Exception as exc:
        run.status = "failed"
        run.error_code = "queue_unavailable"
        run.error_summary = f"Failed to enqueue run in Celery/Redis: {type(exc).__name__}"
        run.completed_at = datetime.now(timezone.utc)
        max_seq = db.execute(select(func.max(RunEvent.sequence)).where(RunEvent.run_id == run.id)).scalar()
        db.add(
            RunEvent(
                run_id=run.id,
                sequence=int(max_seq or 0) + 1,
                actor="api",
                node="enqueue",
                event_type="run_failed",
                outcome="failed",
                summary=run.error_summary,
                metadata_json={"error_code": "queue_unavailable"},
            )
        )
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "queue_unavailable", "message": run.error_summary, "run_id": run.id},
        ) from exc

    return _to_detail(db, run)


@router.get("", response_model=list[RunSummaryResponse])
def list_runs(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=30, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    conditions = [Run.owner_id == owner_id]
    if status_filter and status_filter != "all":
        if status_filter == "active":
            conditions.append(Run.status.in_(["queued", "running"]))
        elif status_filter == "terminal":
            conditions.append(Run.status.in_(["succeeded", "failed", "cancelled"]))
        else:
            conditions.append(Run.status == status_filter)
    rows = db.execute(
        select(Run).where(and_(*conditions)).order_by(desc(Run.created_at)).offset(offset).limit(limit)
    ).scalars().all()
    return [_to_summary(r) for r in rows]


@router.get("/{run_id}", response_model=RunDetailResponse)
def get_run(
    run_id: str,
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    run = db.execute(select(Run).where(and_(Run.id == run_id, Run.owner_id == owner_id))).scalar_one_or_none()
    if not run:
        raise HTTPException(status_code=404, detail={"code": "run_not_found", "message": "Run not found."})
    return _to_detail(db, run)


@router.get("/{run_id}/events", response_model=list[RunEventResponse])
def list_run_events(
    run_id: str,
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    run = db.execute(select(Run.id).where(and_(Run.id == run_id, Run.owner_id == owner_id))).scalar_one_or_none()
    if not run:
        raise HTTPException(status_code=404, detail={"code": "run_not_found", "message": "Run not found."})
    events = db.execute(
        select(RunEvent).where(RunEvent.run_id == run_id).order_by(RunEvent.sequence.asc())
    ).scalars().all()
    return [
        RunEventResponse(
            id=ev.id,
            sequence=ev.sequence,
            actor=ev.actor,
            node=ev.node,
            event_type=ev.event_type,
            outcome=ev.outcome,
            summary=ev.summary,
            tool_name=ev.tool_name,
            metadata=ev.metadata_json,
            created_at=ev.created_at,
        )
        for ev in events
    ]


@router.post("/{run_id}/cancel", response_model=RunDetailResponse)
def cancel_run(
    run_id: str,
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    run = db.execute(
        select(Run).where(and_(Run.id == run_id, Run.owner_id == owner_id)).with_for_update()
    ).scalar_one_or_none()
    if not run:
        raise HTTPException(status_code=404, detail={"code": "run_not_found", "message": "Run not found."})
    try:
        assert_transition(run.status, "cancelled")
    except InvalidTransitionError as exc:
        raise HTTPException(status_code=409, detail={"code": "invalid_transition", "message": str(exc)}) from exc

    run.status = "cancelled"
    run.completed_at = datetime.now(timezone.utc)
    run.version += 1
    max_seq = db.execute(select(func.max(RunEvent.sequence)).where(RunEvent.run_id == run.id)).scalar()
    db.add(
        RunEvent(
            run_id=run.id,
            sequence=int(max_seq or 0) + 1,
            actor="user",
            node="cancel",
            event_type="run_cancelled",
            outcome="warning",
            summary="Run cancelled by owner.",
            metadata_json={},
        )
    )
    db.commit()
    return _to_detail(db, run)


@router.post("/{run_id}/retry", response_model=RunDetailResponse)
def retry_run(
    run_id: str,
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    run = db.execute(
        select(Run).where(and_(Run.id == run_id, Run.owner_id == owner_id)).with_for_update()
    ).scalar_one_or_none()
    if not run:
        raise HTTPException(status_code=404, detail={"code": "run_not_found", "message": "Run not found."})
    try:
        assert_transition(run.status, "queued")
    except InvalidTransitionError as exc:
        raise HTTPException(status_code=409, detail={"code": "invalid_transition", "message": str(exc)}) from exc

    max_retries = int((run.budgets or {}).get("max_step_retries", 2))
    if run.retry_count >= max_retries:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "retry_budget_exhausted",
                "message": f"Maximum retry limit ({max_retries}) has been reached for this run.",
            },
        )

    run.status = "queued"
    run.error_code = None
    run.error_summary = None
    run.completed_at = None
    run.retry_count += 1
    run.version += 1
    max_seq = db.execute(select(func.max(RunEvent.sequence)).where(RunEvent.run_id == run.id)).scalar()
    db.add(
        RunEvent(
            run_id=run.id,
            sequence=int(max_seq or 0) + 1,
            actor="user",
            node="retry",
            event_type="run_retried",
            outcome="info",
            summary=f"Run re-queued for retry attempt #{run.retry_count}.",
            metadata_json={},
        )
    )
    db.commit()
    try:
        async_result = execute_run_task.delay(run.id)
        run.celery_task_id = async_result.id
        db.commit()
    except Exception as exc:
        run.status = "failed"
        run.error_code = "queue_unavailable"
        run.error_summary = f"Failed to enqueue retry in Celery/Redis: {type(exc).__name__}"
        run.completed_at = datetime.now(timezone.utc)
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={"code": "queue_unavailable", "message": run.error_summary, "run_id": run.id},
        ) from exc
    return _to_detail(db, run)

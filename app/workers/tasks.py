"""Celery background tasks for executing and resuming LangGraph runs durably."""

from __future__ import annotations

import logging
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select

from app.core.config import get_settings
from app.core.security import redact_secrets
from app.db.models import KnowledgeDocument, ReviewItem, Run, RunEvent, ToolInvocation
from app.db.session import session_scope
from app.memory.postgres_repo import PostgresMemoryRepository
from app.memory.service import MemoryService
from app.memory.vector import ChromaVectorStore
from app.orchestration.engine import assert_transition
from app.orchestration.graph import build_orchestration_graph
from app.providers.base import ProviderConfigError, ProviderTransientError
from app.providers.factory import create_provider
from app.tools.registry import ToolRegistry
from app.workers.celery_app import celery_app

logger = logging.getLogger(__name__)


def _append_event(
    db,
    *,
    run_id: str,
    actor: str,
    node: str,
    event_type: str,
    outcome: str,
    summary: str,
    tool_name: str | None = None,
    metadata: dict[str, Any] | None = None,
) -> None:
    current_max = db.execute(select(func.max(RunEvent.sequence)).where(RunEvent.run_id == run_id)).scalar()
    next_seq = int(current_max or 0) + 1
    db.add(
        RunEvent(
            run_id=run_id,
            sequence=next_seq,
            actor=actor,
            node=node,
            event_type=event_type,
            outcome=outcome,
            summary=redact_secrets(summary)[:1200],
            tool_name=tool_name,
            metadata_json=metadata or {},
        )
    )
    db.flush()


def _build_memory_service(db) -> MemoryService:
    settings = get_settings()
    vector_store = (
        ChromaVectorStore(
            host=settings.chroma_host,
            port=settings.chroma_port,
            collection_name=settings.chroma_collection,
        )
        if settings.chroma_use_http
        else None
    )
    return MemoryService(repo=PostgresMemoryRepository(db), vector_store=vector_store)


def _run_graph(run_id: str, *, resume_payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Execute or resume a run against its persisted PostgresSaver thread checkpoint."""
    from langgraph.checkpoint.postgres import PostgresSaver
    from langgraph.types import Command

    settings = get_settings()
    with session_scope() as db:
        run = db.execute(select(Run).where(Run.id == run_id).with_for_update()).scalar_one_or_none()
        if run is None:
            return {"status": "missing", "run_id": run_id}
        if run.status == "cancelled":
            return {"status": "cancelled", "run_id": run_id}
        if resume_payload is None and run.status != "queued":
            # Guard against duplicate Celery delivery starting an already-running/completed run.
            return {"status": "skipped_duplicate", "run_id": run_id, "current_status": run.status}
        if resume_payload is not None:
            if run.status != "running":
                return {"status": "skipped_duplicate", "run_id": run_id, "current_status": run.status}
            review_id = str(resume_payload.get("review_id") or "")
            if not review_id:
                return {"status": "rejected_invalid_resume", "run_id": run_id, "reason": "missing_review_id"}
            review_item = db.execute(
                select(ReviewItem).where(
                    ReviewItem.id == review_id,
                    ReviewItem.run_id == run.id,
                    ReviewItem.owner_id == run.owner_id,
                )
            ).scalar_one_or_none()
            if (
                review_item is None
                or review_item.state != "decided"
                or review_item.decision != resume_payload.get("action")
            ):
                return {"status": "rejected_invalid_resume", "run_id": run_id, "review_id": review_id}
            existing_resume = db.execute(
                select(RunEvent.id)
                .where(
                    RunEvent.run_id == run.id,
                    RunEvent.event_type == "resume_started",
                    RunEvent.metadata_json["review_id"].as_string() == review_id,
                )
                .limit(1)
            ).scalar_one_or_none()
            if existing_resume:
                return {"status": "skipped_duplicate_resume", "run_id": run_id, "review_id": review_id}
            _append_event(
                db,
                run_id=run.id,
                actor="worker",
                node="resume_claim",
                event_type="resume_started",
                outcome="info",
                summary=f"Worker claimed checkpoint resume for review {review_id}.",
                metadata={"review_id": review_id, "checkpoint_id": run.checkpoint_id},
            )

        if resume_payload is None:
            assert_transition(run.status, "running")
            run.status = "running"
            run.started_at = run.started_at or datetime.now(timezone.utc)
            run.version += 1
            db.flush()

        provider = create_provider(settings, provider=run.provider, model=run.model)
        tool_registry = ToolRegistry(
            timeout_seconds=settings.tool_timeout_seconds,
            max_output_chars=settings.tool_max_output_chars,
        )
        memory_service = _build_memory_service(db)

        def on_event(actor, node, event_type, outcome, summary, tool_name, metadata):
            _append_event(
                db,
                run_id=run.id,
                actor=actor,
                node=node,
                event_type=event_type,
                outcome=outcome,
                summary=summary,
                tool_name=tool_name,
                metadata=metadata,
            )

        def on_tool_record(rec: dict[str, Any]):
            db.add(
                ToolInvocation(
                    run_id=run.id,
                    tool_name=rec["tool_name"],
                    specialist=rec["specialist"],
                    input_summary=rec["input_summary"],
                    output_summary=rec["output_summary"],
                    status=rec["status"],
                    duration_ms=rec["duration_ms"],
                    error_code=rec.get("error_code"),
                    idempotency_key=rec["idempotency_key"],
                )
            )
            db.flush()

        def on_create_review(state: dict[str, Any]) -> str:
            non_overridable = bool(state.get("review_non_overridable"))
            allowed_actions = ["reject"] if non_overridable else ["approve", "edit", "reject", "retry"]
            item = ReviewItem(
                run_id=run.id,
                owner_id=run.owner_id,
                pause_reason=redact_secrets(str(state.get("review_reason") or "Manual review required.")),
                reason_code=str(state.get("review_reason_code") or "escalation"),
                context_summary=redact_secrets(str(run.task))[:400],
                proposed_action=str(state.get("review_proposed_action") or "Review and decide next step."),
                evidence_json={"tool_records": state.get("tool_records", []), "plan": state.get("plan")},
                allowed_actions=allowed_actions,
                non_overridable=non_overridable,
                state="pending",
            )
            db.add(item)
            db.flush()
            return item.id

        def docs_loader(owner_id: str, scope: str) -> list[dict[str, str]]:
            rows = db.execute(
                select(KnowledgeDocument).where(
                    KnowledgeDocument.owner_id == owner_id,
                    KnowledgeDocument.scope == scope,
                )
            ).scalars().all()
            return [{"id": r.id, "title": r.title, "content": r.content} for r in rows]

        with PostgresSaver.from_conn_string(settings.langgraph_database_url) as checkpointer:
            checkpointer.setup()
            graph = build_orchestration_graph(
                provider=provider,
                tool_registry=tool_registry,
                memory_service=memory_service,
                documents_loader=docs_loader,
                on_event=on_event,
                on_create_review=on_create_review,
                on_tool_record=on_tool_record,
                checkpointer=checkpointer,
            )
            config = {"configurable": {"thread_id": run.thread_id}}

            if resume_payload is not None:
                result_state = graph.invoke(Command(resume=resume_payload), config=config)
            else:
                initial_state = {
                    "run_id": run.id,
                    "thread_id": run.thread_id,
                    "owner_id": run.owner_id,
                    "task": run.task,
                    "provider": run.provider,
                    "model": run.model,
                    "memory_enabled": run.memory_enabled,
                    "memory_scope": run.memory_scope,
                    "simulate_tool_failure": run.simulate_tool_failure,
                    "request_unknown_tool": run.request_unknown_tool,
                    "budgets": run.budgets,
                }
                result_state = graph.invoke(initial_state, config=config)

            snapshot = graph.get_state(config)
            interrupted = bool(snapshot.next)
            run.checkpoint_id = (snapshot.config.get("configurable") or {}).get("checkpoint_id")
            run.plan = result_state.get("plan") or run.plan
            run.model_calls = int(result_state.get("model_calls", run.model_calls))
            run.tool_calls = int(result_state.get("tool_calls", run.tool_calls))
            run.retry_count = int(result_state.get("retry_count", run.retry_count))
            run.total_tokens = result_state.get("total_tokens", run.total_tokens)
            run.deterministic_mode = bool(result_state.get("deterministic_mode", run.deterministic_mode))
            if result_state.get("retrieved_memories") is not None:
                run.matched_memory_ids = [m["id"] for m in result_state.get("retrieved_memories", [])]

            if interrupted:
                run.status = "waiting_for_review"
            elif result_state.get("status") == "succeeded":
                run.status = "succeeded"
                run.final_result = result_state.get("final_result")
                run.completed_at = datetime.now(timezone.utc)
            else:
                run.status = "failed"
                run.error_summary = result_state.get("error_summary") or "Run ended without completion."
                run.error_code = result_state.get("error_code") or "run_failed"
                run.completed_at = datetime.now(timezone.utc)
            run.version += 1
            db.flush()
            return {"status": run.status, "run_id": run.id, "checkpoint_id": run.checkpoint_id}


def _fail_run(run_id: str, error_code: str, summary: str) -> None:
    with session_scope() as db:
        run = db.execute(select(Run).where(Run.id == run_id)).scalar_one_or_none()
        if run and run.status not in ("succeeded", "cancelled"):
            run.status = "failed"
            run.error_code = error_code
            run.error_summary = redact_secrets(summary)[:800]
            run.completed_at = datetime.now(timezone.utc)
            run.version += 1
            _append_event(
                db,
                run_id=run.id,
                actor="worker",
                node="worker_error",
                event_type="run_failed",
                outcome="failed",
                summary=run.error_summary,
                metadata={"error_code": error_code},
            )


@celery_app.task(bind=True, name="app.workers.tasks.execute_run_task", max_retries=2, default_retry_delay=3)
def execute_run_task(self, run_id: str) -> dict[str, Any]:
    try:
        return _run_graph(run_id)
    except ProviderTransientError as exc:
        logger.warning("Transient provider error for run %s; retrying", run_id, extra={"run_id": run_id})
        if self.request.retries < self.max_retries:
            raise self.retry(exc=exc, countdown=2 ** (self.request.retries + 1))
        _fail_run(run_id, "provider_transient_exhausted", str(exc))
        return {"status": "failed", "run_id": run_id, "error_code": "provider_transient_exhausted"}
    except ProviderConfigError as exc:
        # Never retry missing credentials or policy denials as transient errors.
        _fail_run(run_id, "provider_config_error", str(exc))
        return {"status": "failed", "run_id": run_id, "error_code": "provider_config_error"}
    except Exception:
        logger.exception("Run execution failed", extra={"run_id": run_id})
        _fail_run(run_id, "worker_exception", "An unexpected error occurred while running this task. Check server logs for details.")
        return {"status": "failed", "run_id": run_id, "error_code": "worker_exception"}


@celery_app.task(bind=True, name="app.workers.tasks.resume_run_task", max_retries=2, default_retry_delay=3)
def resume_run_task(self, run_id: str, resume_payload: dict[str, Any]) -> dict[str, Any]:
    try:
        return _run_graph(run_id, resume_payload=resume_payload)
    except ProviderTransientError as exc:
        if self.request.retries < self.max_retries:
            raise self.retry(exc=exc, countdown=2 ** (self.request.retries + 1))
        _fail_run(run_id, "provider_transient_exhausted", str(exc))
        return {"status": "failed", "run_id": run_id, "error_code": "provider_transient_exhausted"}
    except ProviderConfigError as exc:
        _fail_run(run_id, "provider_config_error", str(exc))
        return {"status": "failed", "run_id": run_id, "error_code": "provider_config_error"}
    except Exception:
        logger.exception("Run resume failed", extra={"run_id": run_id})
        _fail_run(run_id, "resume_exception", "An unexpected error occurred while resuming this task. Check server logs for details.")
        return {"status": "failed", "run_id": run_id, "error_code": "resume_exception"}

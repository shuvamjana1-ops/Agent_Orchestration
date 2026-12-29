"""Human review inbox and idempotent decision/resume endpoints."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, Header, HTTPException, Query, status
from sqlalchemy import and_, desc, func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_owner
from app.api.schemas import ReviewDecisionRequest, ReviewItemResponse
from app.db.models import ReviewItem, Run, RunEvent
from app.db.session import get_db
from app.orchestration.engine import ReviewConflictError, validate_review_decision
from app.workers.tasks import resume_run_task

router = APIRouter(prefix="/api/reviews", tags=["reviews"])


def _to_response(item: ReviewItem) -> ReviewItemResponse:
    return ReviewItemResponse(
        id=item.id,
        run_id=item.run_id,
        pause_reason=item.pause_reason,
        reason_code=item.reason_code,
        context_summary=item.context_summary,
        proposed_action=item.proposed_action,
        evidence=item.evidence_json,
        allowed_actions=list(item.allowed_actions or []),
        non_overridable=item.non_overridable,
        state=item.state,
        decision=item.decision,
        reviewer_note=item.reviewer_note,
        edited_instructions=item.edited_instructions,
        created_at=item.created_at,
        decided_at=item.decided_at,
    )


@router.get("", response_model=list[ReviewItemResponse])
def list_reviews(
    state: str | None = Query(default=None),
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    conditions = [ReviewItem.owner_id == owner_id]
    if state and state != "all":
        conditions.append(ReviewItem.state == state)
    rows = db.execute(
        select(ReviewItem).where(and_(*conditions)).order_by(desc(ReviewItem.created_at)).limit(100)
    ).scalars().all()
    return [_to_response(r) for r in rows]


@router.get("/{review_id}", response_model=ReviewItemResponse)
def get_review(
    review_id: str,
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    item = db.execute(
        select(ReviewItem).where(and_(ReviewItem.id == review_id, ReviewItem.owner_id == owner_id))
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail={"code": "review_not_found", "message": "Review item not found."})
    return _to_response(item)


@router.post("/{review_id}/decision", response_model=ReviewItemResponse)
def submit_review_decision(
    review_id: str,
    body: ReviewDecisionRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    # Transactional row-level lock guards against duplicate concurrent review submissions.
    item = db.execute(
        select(ReviewItem)
        .where(and_(ReviewItem.id == review_id, ReviewItem.owner_id == owner_id))
        .with_for_update()
    ).scalar_one_or_none()
    if not item:
        raise HTTPException(status_code=404, detail={"code": "review_not_found", "message": "Review item not found."})

    # Safe replay when the exact same Idempotency-Key matches the recorded decision.
    if idempotency_key and item.decision_idempotency_key == idempotency_key.strip()[:128]:
        if item.decision and item.decision != body.action:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "code": "idempotency_conflict",
                    "message": "Idempotency-Key was already used with a different review action.",
                },
            )
        return _to_response(item)

    run = db.execute(
        select(Run).where(and_(Run.id == item.run_id, Run.owner_id == owner_id)).with_for_update()
    ).scalar_one_or_none()
    if not run:
        raise HTTPException(status_code=404, detail={"code": "run_not_found", "message": "Associated run not found."})

    try:
        validated = validate_review_decision(
            run_status=run.status,
            review_state=item.state,
            non_overridable=item.non_overridable,
            allowed_actions=list(item.allowed_actions or []),
            action=body.action,
            reviewer_note=body.reviewer_note,
            edited_instructions=body.edited_instructions,
        )
    except ReviewConflictError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"code": "review_conflict", "message": str(exc)},
        ) from exc

    from app.core.policies import evaluate_task_policy

    if validated.action == "edit" and validated.edited_instructions:
        policy = evaluate_task_policy(validated.edited_instructions)
        if not policy.allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail={"code": policy.rule_id, "message": policy.reason, "overridable": policy.overridable},
            )

    prev_state = item.state
    prev_run_status = run.status
    item.state = "decided"
    item.decision = validated.action
    item.reviewer_id = owner_id
    item.reviewer_note = validated.reviewer_note
    item.edited_instructions = validated.edited_instructions
    item.decision_idempotency_key = idempotency_key.strip()[:128] if idempotency_key else None
    item.decided_at = datetime.now(timezone.utc)

    # Set run to running before enqueueing resume so duplicate resume requests are rejected.
    run.status = "running"
    run.version += 1

    max_seq = db.execute(select(func.max(RunEvent.sequence)).where(RunEvent.run_id == run.id)).scalar()
    db.add(
        RunEvent(
            run_id=run.id,
            sequence=int(max_seq or 0) + 1,
            actor="reviewer",
            node="review_decision",
            event_type="review_decision_recorded",
            outcome="info" if validated.action != "reject" else "failed",
            summary=f"Reviewer submitted '{validated.action}'. {validated.reviewer_note}".strip(),
            metadata_json={"review_id": item.id, "action": validated.action},
        )
    )
    db.commit()

    resume_payload = {
        "review_id": item.id,
        "action": validated.action,
        "reviewer_note": validated.reviewer_note,
        "edited_instructions": validated.edited_instructions,
    }
    try:
        resume_run_task.delay(run.id, resume_payload)
    except Exception as exc:
        # Restore pending state so reviewer can retry safely when Redis/Celery recovers.
        item.state = prev_state
        item.decision = None
        item.reviewer_id = None
        item.reviewer_note = None
        item.edited_instructions = None
        item.decision_idempotency_key = None
        item.decided_at = None
        run.status = prev_run_status
        run.version += 1
        db.commit()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail={
                "code": "queue_unavailable",
                "message": f"Failed to enqueue resume job ({type(exc).__name__}). Review remains pending.",
            },
        ) from exc
    return _to_response(item)

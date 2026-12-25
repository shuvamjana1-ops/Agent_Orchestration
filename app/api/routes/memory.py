"""Scoped long-term memory inspection, creation, deletion, and scope-clear endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_owner
from app.api.schemas import CreateMemoryRequest, MemoryItemResponse
from app.core.config import Settings, get_settings
from app.core.security import validate_scope_name
from app.db.session import get_db
from app.memory.postgres_repo import PostgresMemoryRepository
from app.memory.service import MemoryRejectedError, MemoryService
from app.memory.vector import ChromaVectorStore

router = APIRouter(prefix="/api/memory", tags=["memory"])


def _memory_service(db: Session, settings: Settings) -> MemoryService:
    vector = (
        ChromaVectorStore(
            host=settings.chroma_host,
            port=settings.chroma_port,
            collection_name=settings.chroma_collection,
        )
        if settings.chroma_use_http
        else None
    )
    return MemoryService(repo=PostgresMemoryRepository(db), vector_store=vector)


@router.get("", response_model=list[MemoryItemResponse])
def list_memory(
    scope: str | None = Query(default=None),
    q: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=50, ge=1, le=200),
    owner_id: str = Depends(get_current_owner),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    safe_scope = None
    if scope and scope != "all":
        try:
            safe_scope = validate_scope_name(scope)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail={"code": "invalid_scope", "message": str(exc)}) from exc
    repo = PostgresMemoryRepository(db)
    items = repo.list_active(owner_id=owner_id, scope=safe_scope, query=q, limit=limit)
    return [
        MemoryItemResponse(
            id=it.id,
            owner_id=it.owner_id,
            scope=it.scope,
            category=it.category,
            content=it.content,
            source_run_id=it.source_run_id,
            vector_sync_state=it.vector_sync_state,
            created_at=it.created_at,
        )
        for it in items
    ]


@router.post("", response_model=MemoryItemResponse, status_code=status.HTTP_201_CREATED)
def create_memory(
    body: CreateMemoryRequest,
    owner_id: str = Depends(get_current_owner),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    if body.source_run_id:
        from sqlalchemy import and_, select
        from app.db.models import Run

        owned_run = db.execute(
            select(Run.id).where(and_(Run.id == body.source_run_id, Run.owner_id == owner_id))
        ).scalar_one_or_none()
        if not owned_run:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={"code": "run_not_found", "message": "Referenced source_run_id not found for this owner."},
            )
    svc = _memory_service(db, settings)
    try:
        rec = svc.save(
            owner_id=owner_id,
            scope=body.scope,
            category=body.category,
            content=body.content,
            source_run_id=body.source_run_id,
        )
    except (MemoryRejectedError, ValueError) as exc:
        raise HTTPException(status_code=422, detail={"code": "memory_rejected", "message": str(exc)}) from exc
    db.commit()
    return MemoryItemResponse(
        id=rec.id,
        owner_id=rec.owner_id,
        scope=rec.scope,
        category=rec.category,
        content=rec.content,
        source_run_id=rec.source_run_id,
        vector_sync_state=rec.vector_sync_state,
        created_at=rec.created_at,
    )


@router.delete("/{memory_id}")
def delete_memory_item(
    memory_id: str,
    owner_id: str = Depends(get_current_owner),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    svc = _memory_service(db, settings)
    res = svc.delete_item(owner_id=owner_id, memory_id=memory_id)
    if not res["deleted"]:
        raise HTTPException(status_code=404, detail={"code": "memory_not_found", "message": "Memory item not found."})
    db.commit()
    return res


@router.delete("")
def clear_memory_scope(
    scope: str = Query(..., min_length=1, max_length=64),
    owner_id: str = Depends(get_current_owner),
    settings: Settings = Depends(get_settings),
    db: Session = Depends(get_db),
):
    svc = _memory_service(db, settings)
    try:
        res = svc.clear_scope(owner_id=owner_id, scope=scope)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_scope", "message": str(exc)}) from exc
    db.commit()
    return res

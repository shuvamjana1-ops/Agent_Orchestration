"""User-provided document ingestion routes (scoped for read-only document_search tool)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, desc, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_owner
from app.api.schemas import CreateDocumentRequest, DocumentResponse
from app.core.security import contains_secret, validate_scope_name
from app.db.models import KnowledgeDocument
from app.db.session import get_db

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    scope: str | None = Query(default=None),
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    conditions = [KnowledgeDocument.owner_id == owner_id]
    if scope and scope != "all":
        try:
            conditions.append(KnowledgeDocument.scope == validate_scope_name(scope))
        except ValueError as exc:
            raise HTTPException(status_code=400, detail={"code": "invalid_scope", "message": str(exc)}) from exc
    rows = db.execute(
        select(KnowledgeDocument).where(and_(*conditions)).order_by(desc(KnowledgeDocument.created_at)).limit(100)
    ).scalars().all()
    return [
        DocumentResponse(
            id=r.id, scope=r.scope, title=r.title, content=r.content, created_at=r.created_at
        )
        for r in rows
    ]


@router.post("", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
def create_document(
    body: CreateDocumentRequest,
    owner_id: str = Depends(get_current_owner),
    db: Session = Depends(get_db),
):
    if contains_secret(body.title) or contains_secret(body.content):
        raise HTTPException(
            status_code=422,
            detail={"code": "secret_detected", "message": "Refused to store document containing secret-like credentials."},
        )
    try:
        safe_scope = validate_scope_name(body.scope)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"code": "invalid_scope", "message": str(exc)}) from exc
    doc = KnowledgeDocument(
        owner_id=owner_id,
        scope=safe_scope,
        title=body.title.strip(),
        content=body.content.strip(),
    )
    db.add(doc)
    db.commit()
    return DocumentResponse(
        id=doc.id, scope=doc.scope, title=doc.title, content=doc.content, created_at=doc.created_at
    )

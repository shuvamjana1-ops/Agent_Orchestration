"""SQLAlchemy repository implementation for MemoryItem records."""

from __future__ import annotations

from datetime import datetime, timezone

from sqlalchemy import and_, select
from sqlalchemy.orm import Session

from app.db.models import MemoryItem
from app.memory.service import MemoryRecord


def _to_record(row: MemoryItem) -> MemoryRecord:
    return MemoryRecord(
        id=row.id,
        owner_id=row.owner_id,
        scope=row.scope,
        category=row.category,
        content=row.content,
        source_run_id=row.source_run_id,
        chroma_vector_id=row.chroma_vector_id,
        vector_sync_state=row.vector_sync_state,
        created_at=row.created_at.isoformat(),
        deleted_at=row.deleted_at.isoformat() if row.deleted_at else None,
    )


class PostgresMemoryRepository:
    def __init__(self, db: Session) -> None:
        self.db = db

    def create(self, record: MemoryRecord) -> MemoryRecord:
        row = MemoryItem(
            id=record.id,
            owner_id=record.owner_id,
            scope=record.scope,
            category=record.category,
            content=record.content,
            source_run_id=record.source_run_id,
            chroma_vector_id=record.chroma_vector_id,
            vector_sync_state=record.vector_sync_state,
        )
        self.db.add(row)
        self.db.flush()
        return _to_record(row)

    def get(self, *, owner_id: str, memory_id: str) -> MemoryRecord | None:
        row = self.db.execute(
            select(MemoryItem).where(and_(MemoryItem.id == memory_id, MemoryItem.owner_id == owner_id))
        ).scalar_one_or_none()
        return _to_record(row) if row else None

    def list_active(
        self,
        *,
        owner_id: str,
        scope: str | None = None,
        query: str | None = None,
        limit: int = 100,
    ) -> list[MemoryRecord]:
        conditions = [MemoryItem.owner_id == owner_id, MemoryItem.deleted_at.is_(None)]
        if scope:
            conditions.append(MemoryItem.scope == scope)
        if query and query.strip():
            # Escape LIKE wildcards so literal '%' and '_' are matched safely.
            escaped = query.strip().replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
            conditions.append(MemoryItem.content.ilike(f"%{escaped}%", escape="\\"))
        stmt = (
            select(MemoryItem)
            .where(and_(*conditions))
            .order_by(MemoryItem.created_at.desc())
            .limit(max(1, min(limit, 200)))
        )
        return [_to_record(row) for row in self.db.execute(stmt).scalars().all()]

    def mark_deleted(self, *, owner_id: str, memory_id: str, sync_state: str) -> bool:
        row = self.db.execute(
            select(MemoryItem).where(
                and_(
                    MemoryItem.id == memory_id,
                    MemoryItem.owner_id == owner_id,
                    MemoryItem.deleted_at.is_(None),
                )
            )
        ).scalar_one_or_none()
        if row is None:
            return False
        row.deleted_at = datetime.now(timezone.utc)
        row.vector_sync_state = sync_state
        self.db.flush()
        return True

    def mark_scope_deleted(self, *, owner_id: str, scope: str, sync_state: str) -> list[str]:
        now = datetime.now(timezone.utc)
        rows = self.db.execute(
            select(MemoryItem).where(
                and_(
                    MemoryItem.owner_id == owner_id,
                    MemoryItem.scope == scope,
                    MemoryItem.deleted_at.is_(None),
                )
            )
        ).scalars().all()
        ids: list[str] = []
        for row in rows:
            row.deleted_at = now
            row.vector_sync_state = sync_state
            ids.append(row.id)
        self.db.flush()
        return ids

    def update_sync_state(self, *, memory_id: str, sync_state: str) -> None:
        row = self.db.execute(select(MemoryItem).where(MemoryItem.id == memory_id)).scalar_one_or_none()
        if row:
            row.vector_sync_state = sync_state
            self.db.flush()

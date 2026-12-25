"""Scoped long-term memory service combining relational source-of-truth and vector retrieval."""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Protocol

from app.core.security import (
    contains_hidden_reasoning,
    contains_secret,
    frame_untrusted_data,
    validate_scope_name,
)
from app.memory.vector import VectorStore

ALLOWED_CATEGORIES: frozenset[str] = frozenset({"episodic", "knowledge", "preference"})
MAX_MEMORY_ITEM_CHARS = 2000


class MemoryRejectedError(ValueError):
    """Raised when a memory write violates privacy, secret, or CoT policy."""


@dataclass(frozen=True)
class MemoryRecord:
    id: str
    owner_id: str
    scope: str
    category: str
    content: str
    source_run_id: str | None
    chroma_vector_id: str | None
    vector_sync_state: str  # synced | pending_delete | pending_upsert
    created_at: str
    deleted_at: str | None = None


@dataclass(frozen=True)
class RetrievedMemory:
    id: str
    scope: str
    category: str
    content: str
    framed_content: str
    source_run_id: str | None
    created_at: str


class MemoryRepository(Protocol):
    def create(self, record: MemoryRecord) -> MemoryRecord: ...
    def get(self, *, owner_id: str, memory_id: str) -> MemoryRecord | None: ...
    def list_active(self, *, owner_id: str, scope: str | None, query: str | None, limit: int) -> list[MemoryRecord]: ...
    def mark_deleted(self, *, owner_id: str, memory_id: str, sync_state: str) -> bool: ...
    def mark_scope_deleted(self, *, owner_id: str, scope: str, sync_state: str) -> list[str]: ...
    def update_sync_state(self, *, memory_id: str, sync_state: str) -> None: ...


def validate_memory_content(content: str, category: str) -> str:
    """Reject empty content, secrets, and hidden chain-of-thought before persistence."""
    cleaned = (content or "").strip()
    if not cleaned:
        raise MemoryRejectedError("Memory content cannot be empty.")
    if len(cleaned) > MAX_MEMORY_ITEM_CHARS:
        raise MemoryRejectedError(f"Memory item exceeds {MAX_MEMORY_ITEM_CHARS} characters.")
    if category not in ALLOWED_CATEGORIES:
        raise MemoryRejectedError(f"Invalid category '{category}'. Allowed: {sorted(ALLOWED_CATEGORIES)}.")
    if contains_secret(cleaned):
        raise MemoryRejectedError("Refused to store memory: content appears to contain a secret or API key.")
    if contains_hidden_reasoning(cleaned):
        raise MemoryRejectedError("Refused to store memory: hidden chain-of-thought is not permitted.")
    return cleaned


class MemoryService:
    """Coordinates relational memory records with ChromaDB vectors and strict access checks."""

    def __init__(self, repo: MemoryRepository, vector_store: VectorStore | None = None) -> None:
        self.repo = repo
        self.vector_store = vector_store

    def save(
        self,
        *,
        owner_id: str,
        scope: str,
        content: str,
        category: str = "episodic",
        source_run_id: str | None = None,
    ) -> MemoryRecord:
        safe_scope = validate_scope_name(scope)
        safe_content = validate_memory_content(content, category)
        memory_id = str(uuid.uuid4())
        vector_id = f"vec_{memory_id}"
        sync_state = "synced"

        if self.vector_store is not None:
            try:
                self.vector_store.upsert(
                    vector_id=vector_id,
                    memory_id=memory_id,
                    content=safe_content,
                    owner_id=owner_id,
                    scope=safe_scope,
                    category=category,
                    source_run_id=source_run_id,
                )
            except Exception:
                # Relational record stays authoritative; mark vector for reconciliation.
                sync_state = "pending_upsert"
        else:
            sync_state = "pending_upsert"

        record = MemoryRecord(
            id=memory_id,
            owner_id=owner_id,
            scope=safe_scope,
            category=category,
            content=safe_content,
            source_run_id=source_run_id,
            chroma_vector_id=vector_id,
            vector_sync_state=sync_state,
            created_at=datetime.now(timezone.utc).isoformat(),
        )
        return self.repo.create(record)

    def retrieve(
        self,
        *,
        owner_id: str,
        scope: str,
        query: str,
        memory_enabled: bool,
        max_results: int = 5,
    ) -> list[RetrievedMemory]:
        """Retrieve authorized memory items; returns [] immediately when disabled for the run."""
        if not memory_enabled:
            return []
        safe_scope = validate_scope_name(scope)
        active_items = self.repo.list_active(owner_id=owner_id, scope=safe_scope, query=None, limit=200)
        active_by_id = {item.id: item for item in active_items if item.owner_id == owner_id and item.scope == safe_scope}
        if not active_by_id:
            return []

        selected: list[MemoryRecord] = []
        if self.vector_store is not None and query.strip():
            try:
                hits = self.vector_store.query(
                    query_text=query,
                    owner_id=owner_id,
                    scope=safe_scope,
                    n_results=max_results,
                )
                for hit in hits:
                    # Relational record is source of truth: deleted or out-of-scope records are never returned.
                    if hit.memory_id in active_by_id:
                        selected.append(active_by_id[hit.memory_id])
            except Exception:
                selected = []

        if not selected:
            # Deterministic keyword fallback over relational records strictly within owner+scope.
            terms = [t for t in query.lower().split() if len(t) >= 3]
            if terms:
                scored = [
                    (sum(item.content.lower().count(t) for t in terms), item)
                    for item in active_by_id.values()
                ]
                scored = [(s, it) for s, it in scored if s > 0]
                scored.sort(key=lambda pair: pair[0], reverse=True)
                selected = [it for _, it in scored[:max_results]]
            else:
                selected = list(active_by_id.values())[:max_results]

        results: list[RetrievedMemory] = []
        for item in selected[:max_results]:
            results.append(
                RetrievedMemory(
                    id=item.id,
                    scope=item.scope,
                    category=item.category,
                    content=item.content,
                    framed_content=frame_untrusted_data(f"memory:{item.id}", item.content, MAX_MEMORY_ITEM_CHARS),
                    source_run_id=item.source_run_id,
                    created_at=item.created_at,
                )
            )
        return results

    def delete_item(self, *, owner_id: str, memory_id: str) -> dict[str, object]:
        existing = self.repo.get(owner_id=owner_id, memory_id=memory_id)
        if existing is None or existing.deleted_at is not None:
            return {"deleted": False, "reason": "not_found", "vector_sync_state": None}

        sync_state = "deleted"
        if self.vector_store is not None and existing.chroma_vector_id:
            try:
                self.vector_store.delete_ids([existing.chroma_vector_id])
            except Exception:
                # Mark pending_delete so reconciliation worker cleans up the orphaned vector.
                sync_state = "pending_delete"
        self.repo.mark_deleted(owner_id=owner_id, memory_id=memory_id, sync_state=sync_state)
        return {"deleted": True, "memory_id": memory_id, "vector_sync_state": sync_state}

    def clear_scope(self, *, owner_id: str, scope: str) -> dict[str, object]:
        safe_scope = validate_scope_name(scope)
        sync_state = "deleted"
        if self.vector_store is not None:
            try:
                self.vector_store.delete_by_scope(owner_id=owner_id, scope=safe_scope)
            except Exception:
                sync_state = "pending_delete"
        deleted_ids = self.repo.mark_scope_deleted(owner_id=owner_id, scope=safe_scope, sync_state=sync_state)
        return {
            "scope": safe_scope,
            "deleted_count": len(deleted_ids),
            "vector_sync_state": sync_state,
        }

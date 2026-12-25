"""ChromaDB vector store wrapper enforcing owner/scope metadata filtering."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Protocol


@dataclass(frozen=True)
class VectorHit:
    vector_id: str
    memory_id: str
    content: str
    owner_id: str
    scope: str
    category: str
    source_run_id: str | None
    distance: float | None = None


class VectorStore(Protocol):
    def upsert(
        self,
        *,
        vector_id: str,
        memory_id: str,
        content: str,
        owner_id: str,
        scope: str,
        category: str,
        source_run_id: str | None,
    ) -> None: ...

    def query(
        self,
        *,
        query_text: str,
        owner_id: str,
        scope: str,
        n_results: int,
    ) -> list[VectorHit]: ...

    def delete_ids(self, vector_ids: list[str]) -> None: ...

    def delete_by_scope(self, *, owner_id: str, scope: str) -> None: ...

    def healthcheck(self) -> tuple[bool, str]: ...


class ChromaVectorStore:
    """ChromaDB adapter carrying owner_id, scope, and memory_id metadata on every entry."""

    def __init__(self, host: str, port: int, collection_name: str = "agent_memory") -> None:
        self.host = host
        self.port = port
        self.collection_name = collection_name
        self._client = None
        self._collection = None

    def _get_collection(self):
        if self._collection is None:
            import chromadb

            self._client = chromadb.HttpClient(host=self.host, port=self.port)
            self._collection = self._client.get_or_create_collection(name=self.collection_name)
        return self._collection

    def healthcheck(self) -> tuple[bool, str]:
        try:
            import chromadb

            client = chromadb.HttpClient(host=self.host, port=self.port)
            client.heartbeat()
            return True, "ok"
        except Exception as exc:
            return False, f"ChromaDB unavailable: {type(exc).__name__}"

    def upsert(
        self,
        *,
        vector_id: str,
        memory_id: str,
        content: str,
        owner_id: str,
        scope: str,
        category: str,
        source_run_id: str | None,
    ) -> None:
        col = self._get_collection()
        metadata: dict[str, Any] = {
            "owner_id": owner_id,
            "scope": scope,
            "memory_id": memory_id,
            "category": category,
            "source_run_id": source_run_id or "",
        }
        col.upsert(ids=[vector_id], documents=[content], metadatas=[metadata])

    def query(
        self,
        *,
        query_text: str,
        owner_id: str,
        scope: str,
        n_results: int = 5,
    ) -> list[VectorHit]:
        col = self._get_collection()
        # Always filter by owner_id and scope BEFORE vector ranking is returned.
        where_filter = {"$and": [{"owner_id": owner_id}, {"scope": scope}]}
        res = col.query(
            query_texts=[query_text],
            n_results=max(1, min(n_results, 20)),
            where=where_filter,
        )
        ids = (res.get("ids") or [[]])[0]
        docs = (res.get("documents") or [[]])[0]
        metas = (res.get("metadatas") or [[]])[0]
        dists = (res.get("distances") or [[]])[0]
        hits: list[VectorHit] = []
        for idx, vid in enumerate(ids):
            meta = metas[idx] if idx < len(metas) else {}
            # Defense-in-depth: double-check owner/scope match after retrieval.
            if meta.get("owner_id") != owner_id or meta.get("scope") != scope:
                continue
            hits.append(
                VectorHit(
                    vector_id=vid,
                    memory_id=str(meta.get("memory_id", vid)),
                    content=docs[idx] if idx < len(docs) else "",
                    owner_id=owner_id,
                    scope=scope,
                    category=str(meta.get("category", "episodic")),
                    source_run_id=str(meta.get("source_run_id") or "") or None,
                    distance=float(dists[idx]) if idx < len(dists) and dists[idx] is not None else None,
                )
            )
        return hits

    def delete_ids(self, vector_ids: list[str]) -> None:
        if not vector_ids:
            return
        col = self._get_collection()
        col.delete(ids=vector_ids)

    def delete_by_scope(self, *, owner_id: str, scope: str) -> None:
        col = self._get_collection()
        col.delete(where={"$and": [{"owner_id": owner_id}, {"scope": scope}]})

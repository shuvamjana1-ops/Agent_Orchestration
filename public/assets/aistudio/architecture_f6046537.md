# Technical Architecture: Agent Orchestration System

## 1. Architecture summary

Use a Python service with a FastAPI control plane, a LangGraph workflow, and Celery workers. PostgreSQL is the source of truth for application records and graph checkpoints. Redis brokers background jobs and holds transient queue state. ChromaDB provides vector search for approved long-term memory. A Streamlit client calls the API; it does not access storage directly.

```text
Streamlit UI
    | HTTPS/JSON
FastAPI API ---- PostgreSQL (users, runs, events, reviews, checkpoints)
    | enqueue                         ^
    v                                 | read/write/checkpoint
Redis broker -> Celery worker -> LangGraph supervisor
                                  |       |       |
                                  |       |       +-> allowlisted tools
                                  |       +----------> OpenAI / Anthropic adapters
                                  +------------------> memory service -> ChromaDB
```

## 2. Services and responsibilities

### Frontend (Streamlit MVP)

Task submission, run status and trace, review inbox, and memory management. It calls FastAPI and renders the returned domain objects. Keep it replaceable by React without moving orchestration logic into the browser.

### FastAPI control plane

- Validate requests and enforce identity/scope and tool policy.
- Create run records and enqueue work; return a run ID promptly.
- Expose read endpoints for runs, events, approvals, and memory.
- Accept review decisions and enqueue checkpoint resume work.
- Apply request limits, idempotency, and structured error responses.

### Celery worker

- Executes a queued LangGraph invocation outside the API process.
- Applies bounded retries for transient infrastructure/provider errors.
- Writes run status and events. Avoid logging raw secrets or full sensitive content.
- On graph interrupt/escalation, persists the checkpoint and exits the Celery task. Approval later schedules a new task to resume the same LangGraph thread.

### LangGraph workflow

The graph state is typed and persisted. Suggested nodes:

1. `intake_and_policy` — normalize request, assign run/owner scope, reject unsupported requests.
2. `retrieve_memory` — search authorized memory if enabled; return source references.
3. `plan` — supervisor emits a schema-validated bounded plan.
4. `delegate` — route steps to fixed specialist agents.
5. `execute_step` — call agent and allowlisted tools within budget.
6. `validate` — check required output shape, evidence, policy, and completion condition.
7. `escalate` — write review item and interrupt/checkpoint when a human decision is needed.
8. `resume_after_review` — apply reviewer input and continue or replan safely.
9. `finalize_and_memory` — create final response and optionally save approved memory.

Use LangGraph's PostgreSQL-backed checkpointer (or a compatible Postgres checkpointer) with a stable `thread_id` per run. Store application-level run data separately from checkpoint internals. Keep tool authorization in deterministic application code, not just in prompts.

## 3. Main data records

- **Run:** ID, owner, task, status, provider/model, timestamps, budgets, current checkpoint/thread ID, final result/error summary.
- **RunEvent:** run ID, sequence/time, actor or graph node, event type, safe summary, correlation metadata.
- **ReviewItem:** run ID, pause reason, context reference, proposed action, state, reviewer, decision, note, timestamps.
- **MemoryItem:** ID, owner/scope, category, content, source run, created/updated time, retention/deletion state, Chroma vector ID.
- **ToolInvocation:** run ID, tool, validated input summary, result summary, status, duration, idempotency key where applicable.

Keep foreign keys and access checks in PostgreSQL. Chroma documents should carry the same owner/scope and memory-item ID metadata so every query can filter before results are used. Use database migrations for schema changes.

## 4. Memory design

- **Working memory:** current typed LangGraph state and checkpoints in PostgreSQL. Retained only for run recovery and trace needs.
- **Episodic memory:** concise approved outcomes or user preferences from prior runs, stored as PostgreSQL records with vectors in ChromaDB.
- **Knowledge memory:** user-provided notes/documents, chunked and indexed with source metadata. The MVP can limit ingestion to small documents.
- **Retrieval:** filter by owner and scope first, then vector search; return content plus source IDs. Do not let retrieved content override system/developer policy.
- **Writes:** only after completion and only if the run's memory policy permits; prefer user-approved facts. Never store credentials, API keys, hidden chain-of-thought, or unredacted secrets.
- **Deletion:** delete relational record and vector entry; provide cleanup/reconciliation for partial failures.

## 5. Human-in-the-loop execution

1. A graph node detects a review condition and writes a `ReviewItem` plus a trace event.
2. The graph interrupts and stores its current state using the run's stable `thread_id`.
3. The current Celery task returns; the run becomes `waiting_for_review`.
4. Reviewer submits approve/edit/reject through the API. API validates the review item and records the decision transactionally.
5. For approval or supported edit, API enqueues a resume job with the same thread ID and decision payload. The worker resumes at the checkpoint and rechecks policy before any tool execution.
6. The run reaches a terminal state or creates another review item. Duplicate decisions and resume jobs are rejected or made idempotent.

## 6. API surface (initial)

- `POST /api/runs` — create and enqueue a run; accept an idempotency key.
- `GET /api/runs` — list scoped runs.
- `GET /api/runs/{run_id}` — status, result, and safe summary.
- `GET /api/runs/{run_id}/events` — ordered trace.
- `POST /api/runs/{run_id}/cancel` — request cancellation.
- `POST /api/runs/{run_id}/retry` — retry eligible failed work.
- `GET /api/reviews` and `GET /api/reviews/{review_id}` — review inbox/details.
- `POST /api/reviews/{review_id}/decision` — record decision and optionally enqueue resume.
- `GET /api/memory` and `DELETE /api/memory/{memory_id}` — inspect/delete scoped memory.
- `DELETE /api/memory` — clear a specific user's/scope's memory.

Use request/response schemas, consistent error codes, pagination, and owner authorization on every endpoint. Keep provider credentials and raw internal prompts out of API responses.

## 7. Reliability and operational controls

- Use run IDs and stable idempotency keys across API, Celery, graph, and tool events.
- Make state transitions conditional (for example, only `waiting_for_review` can accept a first review decision).
- Keep model/tool retries bounded, with backoff for transient failures. Never retry policy denials as transient errors.
- Use timeouts and per-run budgets for model calls, tool calls, delegation depth, and total duration.
- Add health checks for API, PostgreSQL, Redis, and ChromaDB. Expose dependency status without exposing credentials.
- Use structured logs and metrics. Redact secrets and avoid raw prompts/results by default; allow restricted diagnostic logging only with deliberate configuration.
- Add retention settings for traces and checkpoints. Keep user-controlled memory retention separate from operational run retention.

## 8. Security and privacy

- Store secrets in environment configuration or a secret manager; provide `.env.example` with placeholders only.
- Require authentication before multi-user deployment; the local MVP may use a clearly documented single-user mode.
- Enforce owner/scope checks in the API and memory retrieval layer.
- Use explicit tool allowlists, typed schemas, least privilege, output limits, and a deny-by-default policy.
- Treat user documents, model responses, and tool results as untrusted. They may supply data, never permissions or policy.
- Avoid arbitrary code execution. If a future tool needs external side effects, add explicit policy, audit, idempotency, and human approval.
- Configure network exposure and database credentials for local development and deployment separately.

## 9. Repository layout suggestion

```text
app/
  api/              # FastAPI routes and schemas
  orchestration/    # LangGraph state, graph, nodes, routing
  agents/           # fixed specialist definitions and prompts
  tools/            # registry, schemas, safe tool implementations
  memory/           # PostgreSQL + Chroma retrieval/write/delete
  providers/        # OpenAI and Anthropic adapters
  workers/          # Celery app and tasks
  db/               # models, migrations, sessions
  core/             # settings, auth, logging, policies
ui/                 # Streamlit client
tests/              # unit and integration coverage
docker-compose.yml
.env.example
```

## 10. Local deployment and configuration

Use Docker Compose for PostgreSQL, Redis, and ChromaDB; run API, Celery worker, and Streamlit either in Compose or as documented local processes. Configure `DATABASE_URL`, Redis broker/result URLs, Chroma endpoint, OpenAI/Anthropic keys, default provider/model, run budgets, and auth mode through environment variables. Pin compatible dependency versions once the implementation repository and target deployment are known.

## 11. Implementation sequence

1. Scaffold settings, database models/migrations, health endpoint, and local dependency services.
2. Implement run API, status/event persistence, and Celery job lifecycle.
3. Add LangGraph state, supervisor, one specialist, fixed tool registry, and PostgreSQL checkpointing.
4. Add provider adapters and bounded model/tool error handling.
5. Add review interrupt, decision persistence, and resume from checkpoint.
6. Add scoped memory retrieval/write/delete with ChromaDB.
7. Build Streamlit task, runs, detail, review, and memory screens against the API.
8. Add auth/operational hardening appropriate to the deployment target, then validate acceptance criteria.

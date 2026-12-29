# Agent Orchestration System

Inspectable multi-agent orchestration system built with **Python, FastAPI, LangGraph, Celery + Redis, PostgreSQL, and ChromaDB**, supporting **Gemini** and **OpenAI** through provider adapters. Includes a **Streamlit UI (`ui/`)** and an **Astryx + React interactive web workspace (`src/` + `server.ts`)**.

**Live Demo:** [https://agent-orchestration.shuvamjana1.workers.dev](https://agent-orchestration.shuvamjana1.workers.dev)

## Architecture

```text
React/Astryx UI (src/) or Streamlit UI (ui/)
          │ HTTP/JSON
          ▼
FastAPI API (app/api/)  ──>  PostgreSQL (runs, events, reviews, memory, LangGraph checkpoints)
          │
          ▼ enqueue
     Redis Broker  ──>  Celery Worker (app/workers/)  ──>  LangGraph Supervisor (app/orchestration/)
                                                              ├── Fixed specialists (app/agents/)
                                                              ├── Allowlisted tools (app/tools/)
                                                              ├── Gemini / OpenAI adapters (app/providers/)
                                                              └── Scoped memory + ChromaDB (app/memory/)
```

### Repository Layout

```text
app/
  api/              # FastAPI routes, auth/owner deps, Pydantic schemas, security headers
  orchestration/    # LangGraph 9-node StateGraph, PostgresSaver checkpoints, pure rules
  agents/           # Fixed specialists (research_synthesis, task_execution)
  tools/            # Deny-by-default registry, AST calculator, datetime, document search, text metrics
  memory/           # PostgreSQL repository + ChromaDB vector adapter + secret/CoT guards
  providers/        # Gemini and OpenAI adapters (configured via env only)
  workers/          # Celery app and row-locked, duplicate-safe execute/resume tasks
  db/               # SQLAlchemy 2.0 models, session factory, Alembic migrations
  core/             # Settings + production safety checks, redaction, policies, JSON logging
ui/                 # Streamlit client (HTTP-only, no direct DB access)
src/ & server.ts    # React + Astryx web workspace preview (port 3000) mirroring the API contract
deploy/render.yaml  # Python-native Render Blueprint (no AWS, no Cloudflare Workers)
docker-compose.yml  # PostgreSQL 16, Redis 7, ChromaDB (+ full-stack app profile with healthchecks)
alembic.ini         # Alembic migration configuration
.env.example        # Environment placeholders only (zero secrets)
```

## Quick Start (Local Development)

1. **Configure environment**

   ```bash
   cp .env.example .env
   # Set GEMINI_API_KEY and/or OPENAI_API_KEY, and replace POSTGRES_PASSWORD.
   ```

2. **Start PostgreSQL, Redis, and ChromaDB**

   ```bash
   docker compose up -d postgres redis chromadb
   ```

3. **Install Python dependencies & run migrations**

   ```bash
   python3 -m venv .venv
   source .venv/bin/activate
   pip install -r requirements.txt
   alembic upgrade head
   ```

4. **Start the API, Celery worker, and Streamlit UI**

   ```bash
   # Terminal 1 — FastAPI control plane
   uvicorn app.api.main:app --reload --port 8000

   # Terminal 2 — Celery worker
   celery -A app.workers.celery_app:celery_app worker --loglevel=INFO --concurrency=2

   # Terminal 3 — Streamlit UI
   streamlit run ui/streamlit_app.py --server.port 8501
   ```

   Or start the entire Python stack via Docker Compose:

   ```bash
   docker compose --profile app up --build
   ```

## Health Endpoints

- `GET /api/health/live` — lightweight liveness probe (`200 OK`).
- `GET /api/health/ready` — readiness probe (`200 OK` when PostgreSQL, Redis, and enabled ChromaDB are reachable; `503 Service Unavailable` otherwise).
- `GET /api/health` — diagnostic dependency summary (`200 OK` with `status: "ok" | "degraded"`).

## Production Deployment (Render + Cloudflare DNS)

Use the included Python-native Blueprint at **`deploy/render.yaml`** (no AWS services or Cloudflare Workers required):

1. Push this repository to GitHub/GitLab and create a **Blueprint** in Render pointing to `deploy/render.yaml`.
2. Fill in every `sync: false` variable in the Render dashboard:
   - `API_BASE_URL` (e.g., `https://api.your-domain.com`)
   - `ALLOWED_ORIGINS` (e.g., `https://app.your-domain.com` — never `localhost` or `*`)
   - `API_BEARER_TOKENS` (`<strong-random-token>:<owner-id>`)
   - `GEMINI_API_KEY` and/or `OPENAI_API_KEY`
   - `STREAMLIT_API_BASE_URL` and `STREAMLIT_API_TOKEN`
   (`DATABASE_URL` and `LANGGRAPH_DATABASE_URL` are wired automatically from Render Postgres and normalized to `postgresql+psycopg://` for SQLAlchemy + `psycopg3`.)
3. Optionally point custom subdomains (`app.your-domain.com`, `api.your-domain.com`) via **Cloudflare DNS** (CNAME to Render endpoints, SSL Full Strict).
4. `app.core.config.Settings.validate_production_safety()` runs automatically at FastAPI startup and blocks `localhost` CORS/URLs, non-HTTPS `API_BASE_URL` or origins, wildcard `*` origins, placeholder passwords, or unauthenticated mode in production (unless `ALLOW_UNAUTHENTICATED_DEMO=true` is explicitly set).

### Hosting the Web UI on Cloudflare (`wrangler.jsonc`)

This repository includes a Cloudflare Workers Static Assets configuration (`wrangler.jsonc`, `compatibility_date: "2026-12-25"`) and a lightweight proxy Worker (`cloudflare/worker.ts`) that serves the built React SPA from `dist/` and forwards `/api/*` requests to your deployed FastAPI backend (`API_BASE_URL`).

```bash
# Build static frontend assets
npm run build

# Configure the HTTPS backend origin and optional server-side bearer token (never commit secrets)
npx wrangler secret put API_BEARER_TOKEN   # optional; matches API_BEARER_TOKENS on FastAPI
npx wrangler deploy --var API_BASE_URL:https://api.your-domain.com
```

- For Cloudflare **Pages** (static assets only without the Worker), run `npm run build`, set output directory to `dist`, and set `VITE_API_BASE_URL=https://api.your-domain.com` (and add your `*.pages.dev` or custom domain to `ALLOWED_ORIGINS` on FastAPI).
- The Python/FastAPI/LangGraph/Celery/Redis/PostgreSQL/ChromaDB backend continues to run on a Python/Docker host (e.g., `deploy/render.yaml`). Until `API_BASE_URL` is set, `/api/*` returns a clean `503 backend_not_configured` response while the UI loads normally.

## Safety & Idempotency Guarantees

- **Providers:** Gemini and OpenAI only; API keys live strictly in server environment variables and are never returned by APIs or UI.
- **Deny-by-default tools:** only `calculator` (safe AST parser), `datetime_info`, `document_search`, and `text_metrics` are allowlisted. No shell execution or side-effecting external actions exist.
- **Idempotent execution & review resume:** `Idempotency-Key` headers on run creation and review decisions, `SELECT ... FOR UPDATE` row locks, `resume_started` duplicate-delivery guards in Celery workers, rollback on queue failure, and non-overridable policy review blocks (enforced on both initial tasks and reviewer edits).
- **Memory hygiene:** owner + scope metadata filtered before retrieval; secrets and hidden chain-of-thought rejected before storage.

## Checks

```bash
# Pure Python unit tests (stdlib, no external services required)
python3 -m unittest discover -s tests/unit -v

# Python syntax check
python3 -m compileall -q app ui tests

# Web preview orchestration unit tests
npx --yes tsx --test src/orchestrator/engine.test.ts

# Integration tests (with PostgreSQL, Redis, ChromaDB running)
RUN_INTEGRATION_TESTS=1 pytest tests/integration -v
```

## Notes

- Authentication defaults to `AUTH_MODE=local_single_user` for local dev only; production blocks startup unless `AUTH_MODE=bearer_token` + `API_BEARER_TOKENS` (or explicit `ALLOW_UNAUTHENTICATED_DEMO=true`) is configured.
- In sandbox environments without Docker/pip/Postgres/Redis/ChromaDB, only stdlib Python unit tests, syntax checks, and the local Express/React preview workspace on port 3000 run locally.

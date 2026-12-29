"""Application configuration loaded from environment variables."""

from __future__ import annotations

from functools import lru_cache
from typing import Literal

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_sqlalchemy_url(url: str) -> str:
    """Normalize managed Postgres DSNs (postgres:// or postgresql://) to psycopg3 SQLAlchemy dialect."""
    cleaned = (url or "").strip()
    if cleaned.startswith("postgres://"):
        return "postgresql+psycopg://" + cleaned[len("postgres://") :]
    if cleaned.startswith("postgresql://"):
        return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
    return cleaned


class Settings(BaseSettings):
    """Typed configuration. Secrets are read strictly from environment."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_env: Literal["development", "test", "production"] = "development"
    app_name: str = "Agent Orchestration System"
    api_base_url: str = "http://localhost:8000"

    # Auth: single-user local MVP or bearer token map ("token:owner_id,...")
    auth_mode: Literal["local_single_user", "bearer_token"] = "local_single_user"
    allow_unauthenticated_demo: bool = False
    default_owner_id: str = "local-user"
    default_memory_scope: str = "default"
    api_bearer_tokens: str = ""
    allowed_origins: str = "http://localhost:8501,http://localhost:3000"

    # PostgreSQL (source of truth + LangGraph checkpoints)
    database_url: str = "postgresql+psycopg://postgres:change-me-local-only@localhost:5432/agent_orchestrator"
    langgraph_database_url: str = "postgresql://postgres:change-me-local-only@localhost:5432/agent_orchestrator"

    # Redis & Celery
    redis_url: str = "redis://localhost:6379/0"
    celery_broker_url: str = "redis://localhost:6379/0"
    celery_result_backend: str = "redis://localhost:6379/1"

    # ChromaDB
    chroma_host: str = "localhost"
    chroma_port: int = 8001
    chroma_collection: str = "agent_memory"
    chroma_use_http: bool = True

    # Model Providers (OpenAI and Gemini only)
    default_provider: Literal["gemini", "openai"] = "gemini"
    default_model: str = "gemini-helium"
    gemini_api_key: str = ""
    gemini_default_model: str = "gemini-helium"
    gemini_allowed_models: str = "gemini-helium,gemini-2.5-flash,gemini-2.5-pro,gemini-2.0-flash"
    openai_api_key: str = ""
    openai_default_model: str = "gpt-4o-mini"
    openai_allowed_models: str = "gpt-4o-mini,gpt-4o,gpt-4.1-mini,gpt-4.1"

    # Orchestration Budgets & Limits
    max_plan_steps: int = Field(default=4, ge=1, le=10)
    max_delegation_depth: int = Field(default=2, ge=1, le=5)
    max_specialists_per_run: int = Field(default=2, ge=1, le=4)
    max_tool_calls_per_run: int = Field(default=6, ge=0, le=20)
    max_model_calls_per_run: int = Field(default=8, ge=1, le=30)
    max_step_retries: int = Field(default=2, ge=0, le=5)
    max_run_duration_seconds: int = Field(default=120, ge=5, le=900)
    tool_timeout_seconds: int = Field(default=10, ge=1, le=60)
    tool_max_output_chars: int = Field(default=4000, ge=256, le=20000)
    llm_timeout_seconds: int = Field(default=30, ge=5, le=120)
    memory_max_results: int = Field(default=5, ge=1, le=20)
    memory_max_document_chars: int = Field(default=20000, ge=500, le=200000)

    # Logging & Retention
    log_level: str = "INFO"
    log_diagnostic_content: bool = False
    trace_retention_days: int = Field(default=30, ge=1)
    checkpoint_retention_days: int = Field(default=14, ge=1)

    @property
    def cors_origins(self) -> list[str]:
        return [o.strip() for o in self.allowed_origins.split(",") if o.strip()]

    def parsed_bearer_tokens(self) -> dict[str, str]:
        """Parse API_BEARER_TOKENS='tokA:alice,tokB:bob' into {token: owner_id}."""
        mapping: dict[str, str] = {}
        for entry in self.api_bearer_tokens.split(","):
            entry = entry.strip()
            if not entry or ":" not in entry:
                continue
            token, owner = entry.split(":", 1)
            token, owner = token.strip(), owner.strip()
            if token and owner:
                mapping[token] = owner
        return mapping

    def validate_production_safety(self) -> None:
        """Fail fast on unsafe CORS, localhost URLs, or default secrets in production."""
        origins = self.cors_origins
        if "*" in origins:
            raise ValueError("ALLOWED_ORIGINS cannot contain '*' when credentials are enabled.")
        if self.app_env != "production":
            return

        errors: list[str] = []
        if not origins:
            errors.append("ALLOWED_ORIGINS must be explicitly set in production.")
        for origin in origins:
            lower = origin.lower()
            if "localhost" in lower or "127.0.0.1" in lower:
                errors.append(f"ALLOWED_ORIGINS must not contain localhost in production: {origin}")
            if not lower.startswith("https://"):
                errors.append(f"ALLOWED_ORIGINS entries must use https:// in production: {origin}")

        api_url = self.api_base_url.lower()
        if "localhost" in api_url or "127.0.0.1" in api_url:
            errors.append("API_BASE_URL must not point to localhost in production.")
        if not api_url.startswith("https://"):
            errors.append("API_BASE_URL must use https:// in production.")

        for label, dsn in (
            ("DATABASE_URL", self.database_url),
            ("LANGGRAPH_DATABASE_URL", self.langgraph_database_url),
        ):
            if "change-me-local-only" in dsn:
                errors.append(f"{label} still uses the local placeholder password.")
        for label, dsn in (
            ("REDIS_URL", self.redis_url),
            ("CELERY_BROKER_URL", self.celery_broker_url),
            ("CELERY_RESULT_BACKEND", self.celery_result_backend),
        ):
            if "change-me-local-redis" in dsn:
                errors.append(f"{label} still uses the local placeholder password.")

        if self.auth_mode == "local_single_user" and not self.allow_unauthenticated_demo:
            errors.append(
                "AUTH_MODE=local_single_user is blocked in production. Use AUTH_MODE=bearer_token "
                "with API_BEARER_TOKENS, or explicitly set ALLOW_UNAUTHENTICATED_DEMO=true for a public demo."
            )
        if self.auth_mode == "bearer_token" and not self.parsed_bearer_tokens():
            errors.append("API_BEARER_TOKENS must contain at least one token:owner entry in bearer_token mode.")

        if errors:
            raise ValueError("Unsafe production configuration: " + " | ".join(errors))

    def allowed_models_for(self, provider: str) -> list[str]:
        """Return explicit allowlisted model names for a provider."""
        if provider == "gemini":
            raw = self.gemini_allowed_models
            default_model = self.gemini_default_model
        elif provider == "openai":
            raw = self.openai_allowed_models
            default_model = self.openai_default_model
        else:
            return []
        models = [m.strip() for m in raw.split(",") if m.strip()]
        if default_model.strip() and default_model.strip() not in models:
            models.insert(0, default_model.strip())
        return models

    def is_model_allowed(self, provider: str, model: str) -> bool:
        """Return True only when the requested model is in the provider allowlist."""
        candidate = (model or "").strip()
        if not candidate:
            return False
        return candidate in self.allowed_models_for(provider)

    def provider_status(self) -> dict[str, dict[str, object]]:
        """Expose provider availability without ever exposing secret values."""
        placeholders = {
            "",
            "MY_GEMINI_API_KEY",
            "your-gemini-api-key-here",
            "your-openai-api-key-here",
            "change-me",
        }
        gemini_key = self.gemini_api_key.strip()
        openai_key = self.openai_api_key.strip()
        gemini_ok = bool(gemini_key and gemini_key not in placeholders)
        openai_ok = bool(openai_key and openai_key not in placeholders)
        return {
            "gemini": {
                "configured": gemini_ok,
                "default_model": self.gemini_default_model,
                "models": self.allowed_models_for("gemini"),
                "reason": None if gemini_ok else "GEMINI_API_KEY is not set in environment.",
            },
            "openai": {
                "configured": openai_ok,
                "default_model": self.openai_default_model,
                "models": self.allowed_models_for("openai"),
                "reason": None if openai_ok else "OPENAI_API_KEY is not set in environment.",
            },
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()

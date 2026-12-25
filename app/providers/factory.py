"""Provider factory supporting OpenAI and Gemini only."""

from __future__ import annotations

from app.core.config import Settings
from app.providers.base import LLMProvider, ProviderConfigError
from app.providers.gemini_adapter import GeminiProvider
from app.providers.openai_adapter import OpenAIProvider


def create_provider(
    settings: Settings,
    provider: str | None = None,
    model: str | None = None,
) -> LLMProvider:
    chosen = (provider or settings.default_provider).strip().lower()
    if chosen == "gemini":
        return GeminiProvider(
            api_key=settings.gemini_api_key,
            model_name=model or settings.gemini_default_model,
            timeout_seconds=settings.llm_timeout_seconds,
        )
    if chosen == "openai":
        return OpenAIProvider(
            api_key=settings.openai_api_key,
            model_name=model or settings.openai_default_model,
            timeout_seconds=settings.llm_timeout_seconds,
        )
    raise ProviderConfigError(
        f"Unsupported provider '{chosen}'. Only 'gemini' and 'openai' are supported."
    )

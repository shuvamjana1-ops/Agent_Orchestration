"""OpenAI provider adapter with bounded timeout and error classification."""

from __future__ import annotations

import time
from typing import Any

from app.core.security import redact_secrets
from app.providers.base import (
    LLMProvider,
    LLMResponse,
    ProviderConfigError,
    ProviderPermanentError,
    ProviderTransientError,
)

_PLACEHOLDER_KEYS = {"", "your-openai-api-key-here", "change-me"}


class OpenAIProvider(LLMProvider):
    provider_name = "openai"

    def __init__(self, api_key: str, model_name: str = "gpt-4o-mini", timeout_seconds: int = 30) -> None:
        cleaned = (api_key or "").strip()
        if cleaned in _PLACEHOLDER_KEYS:
            raise ProviderConfigError("OPENAI_API_KEY is missing. Set it in .env outside the UI.")
        self._api_key = cleaned
        self.model_name = model_name
        self.timeout_seconds = timeout_seconds

    def generate(
        self,
        *,
        system_prompt: str,
        user_prompt: str,
        max_tokens: int = 800,
        temperature: float = 0.2,
        json_mode: bool = False,
        metadata: dict[str, Any] | None = None,
    ) -> LLMResponse:
        try:
            import openai
        except ImportError as exc:
            raise ProviderConfigError("Python package 'openai' is not installed.") from exc

        client = openai.OpenAI(api_key=self._api_key, timeout=self.timeout_seconds, max_retries=0)
        started = time.monotonic()
        kwargs: dict[str, Any] = {
            "model": self.model_name,
            "messages": [
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            "max_tokens": max_tokens,
            "temperature": temperature,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "json_object"}
        try:
            resp = client.chat.completions.create(**kwargs)
        except openai.RateLimitError as exc:
            raise ProviderTransientError(f"OpenAI rate limit: {redact_secrets(str(exc))}") from exc
        except (openai.APITimeoutError, openai.APIConnectionError, openai.InternalServerError) as exc:
            raise ProviderTransientError(f"OpenAI transient error: {redact_secrets(str(exc))}") from exc
        except openai.APIError as exc:
            raise ProviderPermanentError(f"OpenAI request failed: {redact_secrets(str(exc))}") from exc

        latency_ms = int((time.monotonic() - started) * 1000)
        content = resp.choices[0].message.content or ""
        usage = resp.usage
        return LLMResponse(
            content=content,
            provider=self.provider_name,
            model=self.model_name,
            latency_ms=latency_ms,
            prompt_tokens=usage.prompt_tokens if usage else None,
            completion_tokens=usage.completion_tokens if usage else None,
            total_tokens=usage.total_tokens if usage else None,
        )

"""Google Gemini provider adapter (free tier eligible with gemini-helium)."""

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

_PLACEHOLDER_KEYS = {"", "MY_GEMINI_API_KEY", "your-gemini-api-key-here", "change-me"}


class GeminiProvider(LLMProvider):
    provider_name = "gemini"

    def __init__(
        self,
        api_key: str,
        model_name: str = "gemini-helium",
        timeout_seconds: int = 30,
    ) -> None:
        cleaned = (api_key or "").strip()
        if cleaned in _PLACEHOLDER_KEYS:
            raise ProviderConfigError("GEMINI_API_KEY is missing. Set it in .env outside the UI.")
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
            from google import genai
        except ImportError as exc:
            raise ProviderConfigError("Python package 'google-genai' is not installed.") from exc

        client = genai.Client(
            api_key=self._api_key,
            http_options={"timeout": self.timeout_seconds * 1000},
        )
        started = time.monotonic()
        kwargs: dict[str, Any] = {
            "model": self.model_name,
            "input": user_prompt,
            "system_instruction": system_prompt,
            "store": False,
        }
        if json_mode:
            kwargs["response_format"] = {"type": "text", "mime_type": "application/json"}
        try:
            interaction = client.interactions.create(**kwargs)
        except Exception as exc:
            msg = redact_secrets(str(exc))
            if "429" in msg or "RESOURCE_EXHAUSTED" in msg or "timeout" in msg.lower():
                raise ProviderTransientError(f"Gemini transient/quota error: {msg}") from exc
            raise ProviderPermanentError(f"Gemini request failed: {msg}") from exc

        latency_ms = int((time.monotonic() - started) * 1000)
        content = getattr(interaction, "output_text", None) or ""
        return LLMResponse(
            content=content,
            provider=self.provider_name,
            model=self.model_name,
            latency_ms=latency_ms,
        )

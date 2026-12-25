"""Typed provider interface and structured errors for OpenAI / Anthropic adapters."""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any


class ProviderError(Exception):
    """Base provider error."""


class ProviderConfigError(ProviderError):
    """Raised when required provider credentials or configuration are missing."""


class ProviderTransientError(ProviderError):
    """Raised on retryable network/rate-limit/5xx provider errors."""


class ProviderPermanentError(ProviderError):
    """Raised on non-retryable provider errors (400, auth failure, invalid model)."""


@dataclass(frozen=True)
class LLMResponse:
    content: str
    provider: str
    model: str
    latency_ms: int
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    total_tokens: int | None = None
    estimated_cost_usd: float | None = None
    deterministic_fallback: bool = False


class LLMProvider(ABC):
    provider_name: str
    model_name: str

    @abstractmethod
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
        """Execute a single bounded model call."""

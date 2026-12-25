"""Model provider adapters package."""

from app.providers.base import (
    LLMProvider,
    LLMResponse,
    ProviderConfigError,
    ProviderError,
    ProviderPermanentError,
    ProviderTransientError,
)
def __getattr__(name: str):
    if name == "create_provider":
        from app.providers.factory import create_provider

        return create_provider
    raise AttributeError(f"module {__name__!r} has no attribute {name!r}")


__all__ = [
    "LLMProvider",
    "LLMResponse",
    "ProviderConfigError",
    "ProviderError",
    "ProviderPermanentError",
    "ProviderTransientError",
    "create_provider",
]

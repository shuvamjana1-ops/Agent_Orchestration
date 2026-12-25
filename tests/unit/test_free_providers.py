"""Focused unit tests for Gemini and OpenAI provider adapters."""

from __future__ import annotations

import unittest

from app.providers.base import ProviderConfigError
from app.providers.gemini_adapter import GeminiProvider
from app.providers.openai_adapter import OpenAIProvider


class ProviderAdapterTests(unittest.TestCase):
    def test_gemini_rejects_empty_or_placeholder_key(self) -> None:
        with self.assertRaises(ProviderConfigError):
            GeminiProvider(api_key="")
        with self.assertRaises(ProviderConfigError):
            GeminiProvider(api_key="   ")
        with self.assertRaises(ProviderConfigError):
            GeminiProvider(api_key="MY_GEMINI_API_KEY")

    def test_gemini_accepts_key_and_defaults_to_free_model(self) -> None:
        provider = GeminiProvider(api_key="test-key-not-real")
        self.assertEqual(provider.provider_name, "gemini")
        self.assertEqual(provider.model_name, "gemini-helium")

    def test_openai_rejects_empty_key(self) -> None:
        with self.assertRaises(ProviderConfigError):
            OpenAIProvider(api_key="")
        with self.assertRaises(ProviderConfigError):
            OpenAIProvider(api_key="   ")

    def test_openai_accepts_key_and_defaults_to_gpt4o_mini(self) -> None:
        provider = OpenAIProvider(api_key="test-key-not-real")
        self.assertEqual(provider.provider_name, "openai")
        self.assertEqual(provider.model_name, "gpt-4o-mini")


if __name__ == "__main__":
    unittest.main()

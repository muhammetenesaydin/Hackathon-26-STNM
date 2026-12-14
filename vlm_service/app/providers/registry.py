"""Sağlayıcı fabrikası: model değiştirmek yalnızca .env'de VLM_PROVIDER/VLM_MODEL değiştirmektir."""
from ..config import settings
from .base import VLMProvider


def build_provider(name: str, model: str | None = None) -> VLMProvider:
    model = model or settings.VLM_MODEL
    if name == "ollama":
        from .ollama import OllamaProvider
        return OllamaProvider(model, settings.OLLAMA_BASE_URL, settings.OLLAMA_KEEP_ALIVE, settings.VLM_TIMEOUT_S)
    if name == "gemini":
        from .gemini import GeminiProvider
        return GeminiProvider(model, settings.GEMINI_API_KEYS)
    if name == "openai_compat":
        from .openai_compat import OpenAICompatProvider
        return OpenAICompatProvider(model, settings.OPENAI_BASE_URL, settings.OPENAI_API_KEY, settings.VLM_TIMEOUT_S)
    if name == "mock":
        from .mock import MockProvider
        return MockProvider("mock-scenarios")
    raise ValueError(f"Bilinmeyen VLM sağlayıcısı: {name}")

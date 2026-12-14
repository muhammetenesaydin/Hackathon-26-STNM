"""OpenAI uyumlu sohbet API'si sağlayıcısı.

Aynı kodla şunlar kullanılabilir: OpenAI, Ollama (qwen2.5vl, llava), vLLM, LM Studio,
OpenRouter, kendi ince ayarlı modelimizi sunan bir vLLM sunucusu.
"""
import base64
from typing import List

import httpx

from ..prompt import SYSTEM_PROMPT, VIDEO_HINT
from ..schema import AnalysisResult
from .base import VLMProvider, parse_model_json, to_result


class OpenAICompatProvider(VLMProvider):
    name = "openai_compat"

    def __init__(self, model: str, base_url: str, api_key: str = "", timeout: float = 60):
        super().__init__(model)
        self.base_url = base_url.rstrip("/")
        self.api_key = api_key
        self.timeout = timeout

    async def analyze_images(self, images: List[bytes], is_video: bool = False) -> AnalysisResult:
        content = [{"type": "text", "text": SYSTEM_PROMPT + ("\n" + VIDEO_HINT if is_video else "")}]
        for img in images:
            b64 = base64.b64encode(img).decode()
            content.append({"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}"}})
        payload = {
            "model": self.model,
            "messages": [{"role": "user", "content": content}],
            "temperature": 0.2,
            "response_format": {"type": "json_object"},
        }
        headers = {"Authorization": f"Bearer {self.api_key}"} if self.api_key else {}
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            r = await client.post(f"{self.base_url}/chat/completions", json=payload, headers=headers)
            r.raise_for_status()
            text = r.json()["choices"][0]["message"]["content"]
        return to_result(parse_model_json(text), self.name, self.model)

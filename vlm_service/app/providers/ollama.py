"""Yerel Ollama sağlayıcısı (önerilen: qwen2.5vl:3b).

OpenAI uyumlu uçtan farklı olarak Ollama'nın kendi /api/chat ucunu kullanır, çünkü:
- `format` ile çıktı bir JSON şemasına zorlanır: küçük model istemdeki metni kopyalayamaz,
  geçersiz tür/seviye üretemez.
- `keep_alive` ile model GPU belleğinde tutulur: canlı akışta ilk çağrıdaki soğuk başlangıç
  gecikmesi (≈13 sn) tekrar yaşanmaz.
"""
import base64
import logging
from typing import List

import httpx

from ..prompt import SYSTEM_PROMPT, VIDEO_HINT
from ..schema import AnalysisResult
from .base import VLMProvider, parse_model_json, to_result

log = logging.getLogger("vlm.ollama")

HAZARD_TYPES = ["obstacle", "stairs", "construction", "crossing", "vehicle", "pothole",
                "ice", "curb", "person", "door", "other"]

# Modelin uymak ZORUNDA olduğu çıktı şeması (Ollama structured outputs)
OUTPUT_SCHEMA = {
    "type": "object",
    "properties": {
        "summary": {"type": "string"},
        "hazards": {
            "type": "array",
            "maxItems": 5,
            "items": {
                "type": "object",
                "properties": {
                    "type": {"type": "string", "enum": HAZARD_TYPES},
                    "label": {"type": "string"},
                    "severity": {"type": "string", "enum": ["low", "medium", "high", "critical"]},
                    "direction": {"type": "string",
                                  "enum": ["front", "front_left", "front_right", "left", "right", "unknown"]},
                    "distance_m": {"type": "number"},
                    "confidence": {"type": "number"},
                    "advice": {"type": "string"},
                },
                "required": ["type", "label", "severity", "direction", "distance_m", "confidence"],
            },
        },
    },
    "required": ["summary", "hazards"],
}


class OllamaProvider(VLMProvider):
    name = "ollama"

    def __init__(self, model: str, base_url: str, keep_alive: str = "60m", timeout: float = 30):
        super().__init__(model)
        self.base_url = base_url.rstrip("/")
        self.keep_alive = keep_alive
        self.timeout = timeout

    async def warmup(self) -> None:
        """Modeli önceden GPU'ya yükler (servis açılışında çağrılır)."""
        async with httpx.AsyncClient(timeout=120) as client:
            r = await client.post(f"{self.base_url}/api/generate",
                                  json={"model": self.model, "keep_alive": self.keep_alive})
            r.raise_for_status()
        log.info("%s belleğe yüklendi (keep_alive=%s)", self.model, self.keep_alive)

    async def analyze_images(self, images: List[bytes], is_video: bool = False) -> AnalysisResult:
        payload = {
            "model": self.model,
            "stream": False,
            "keep_alive": self.keep_alive,
            "format": OUTPUT_SCHEMA,
            "options": {"temperature": 0, "num_predict": 400},
            "messages": [{
                "role": "user",
                "content": SYSTEM_PROMPT + ("\n" + VIDEO_HINT if is_video else ""),
                "images": [base64.b64encode(i).decode() for i in images],
            }],
        }
        async with httpx.AsyncClient(timeout=self.timeout) as client:
            r = await client.post(f"{self.base_url}/api/chat", json=payload)
            r.raise_for_status()
            text = r.json()["message"]["content"]
        return to_result(parse_model_json(text), self.name, self.model)

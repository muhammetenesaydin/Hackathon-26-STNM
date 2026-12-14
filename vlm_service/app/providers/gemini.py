"""Google Gemini sağlayıcısı (eski projedeki anahtar rotasyonu deseni korunarak)."""
import logging
from typing import List

from google import genai
from google.genai import types

from ..prompt import SYSTEM_PROMPT, VIDEO_HINT
from ..schema import AnalysisResult
from .base import VLMProvider, parse_model_json, to_result

log = logging.getLogger("vlm.gemini")


class GeminiProvider(VLMProvider):
    name = "gemini"
    supports_native_video = True

    def __init__(self, model: str, api_keys: List[str]):
        super().__init__(model)
        if not api_keys:
            raise ValueError("GEMINI_API_KEY tanımlı değil (.env).")
        self.clients = [genai.Client(api_key=k) for k in api_keys]
        self.idx = 0

    async def _generate(self, contents) -> AnalysisResult:
        last_err = None
        total = len(self.clients)
        start = self.idx
        # Her istekte sıradaki anahtardan başla (round-robin) ki dakikalık limit (RPM) hesaplara dağılsın
        self.idx = (self.idx + 1) % total
        for offset in range(total):
            key_idx = (start + offset) % total
            client = self.clients[key_idx]
            try:
                cfg_kwargs = dict(
                    response_mime_type="application/json",
                    temperature=0.1,
                    max_output_tokens=300,
                )
                if "2.5" in self.model:
                    cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_budget=0, include_thoughts=False)
                elif "3." in self.model or "3-" in self.model:
                    cfg_kwargs["thinking_config"] = types.ThinkingConfig(thinking_level="MINIMAL", include_thoughts=False)
                resp = await client.aio.models.generate_content(
                    model=self.model,
                    contents=contents,
                    config=types.GenerateContentConfig(**cfg_kwargs),
                )
                log.info("Gemini anahtar #%d/%d ile yanıt alındı", key_idx + 1, total)
                return to_result(parse_model_json(resp.text), self.name, self.model)
            except Exception as e:  # anahtar kotası vb. -> sıradaki anahtar
                last_err = e
                log.warning("Gemini anahtar #%d/%d başarısız: %s", key_idx + 1, total, e)
        raise RuntimeError(f"Gemini çağrısı tüm {total} anahtarda başarısız: {last_err}")

    async def analyze_images(self, images: List[bytes], is_video: bool = False) -> AnalysisResult:
        parts = [SYSTEM_PROMPT + ("\n" + VIDEO_HINT if is_video else "")]
        parts += [types.Part.from_bytes(data=img, mime_type="image/jpeg") for img in images]
        return await self._generate(parts)

    async def analyze_video(self, video_bytes: bytes, mime: str) -> AnalysisResult:
        # 20 MB altı videolar doğrudan modele gönderilir; üstü kare örneklemeye düşer.
        if len(video_bytes) > 19 * 1024 * 1024:
            return await super().analyze_video(video_bytes, mime)
        parts = [
            SYSTEM_PROMPT + "\n" + VIDEO_HINT,
            types.Part.from_bytes(data=video_bytes, mime_type=mime or "video/mp4"),
        ]
        return await self._generate(parts)

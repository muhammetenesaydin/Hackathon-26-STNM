"""VLM sağlayıcı arayüzü. Yeni bir model eklemek = bu sınıftan türetip registry'ye kaydetmek."""
import json
import re
from abc import ABC, abstractmethod
from typing import List

from ..schema import AnalysisResult


class VLMProvider(ABC):
    name: str = "base"
    supports_native_video: bool = False

    def __init__(self, model: str):
        self.model = model

    @abstractmethod
    async def analyze_images(self, images: List[bytes], is_video: bool = False) -> AnalysisResult:
        """Bir veya daha fazla JPEG kareyi analiz edip yapılandırılmış sonuç döner."""

    async def analyze_video(self, video_bytes: bytes, mime: str) -> AnalysisResult:
        """Varsayılan: kareleri örnekle ve görüntü analizine ver. Yerel video destekleyenler override eder."""
        from ..image_utils import sample_video_frames
        import asyncio

        frames = await asyncio.to_thread(sample_video_frames, video_bytes)
        if not frames:
            raise ValueError("Videodan kare çıkarılamadı.")
        result = await self.analyze_images(frames, is_video=True)
        result.frames_analyzed = len(frames)
        return result


def parse_model_json(text: str) -> dict:
    """Model yanıtından JSON'u güvenli biçimde çıkarır (```json bloklarını da tolere eder)."""
    text = text.strip()
    fence = re.search(r"```(?:json)?\s*(\{.*\})\s*```", text, re.S)
    if fence:
        text = fence.group(1)
    else:
        start, end = text.find("{"), text.rfind("}")
        if start != -1 and end != -1:
            text = text[start : end + 1]
    return json.loads(text)


def to_result(data: dict, provider: str, model: str) -> AnalysisResult:
    """Ham sözlüğü şemaya çevirir; bozuk tehlike kayıtlarını atlar."""
    from ..schema import Hazard

    hazards = []
    for raw in data.get("hazards") or []:
        try:
            hazards.append(Hazard(**raw))
        except Exception:
            continue
    return AnalysisResult(
        summary=str(data.get("summary", "")),
        hazards=hazards,
        speech=str(data.get("speech", "")),
        provider=provider,
        model=model,
    ).finalize()

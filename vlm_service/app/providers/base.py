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


# İstemdeki açıklama/şablon metninin modele kopyalandığını gösteren parçalar
_TEMPLATE_MARKERS = ("kısa türkçe", "örn:", "örn.", "|", "kullanıcıya okunacak", "json", "{", "tek cümlelik")
# İstemdeki çekim bağlamının (telefon, göğüs hizası...) özete/öneriye geri sızması.
# Etiketlere uygulanmaz: "telefon direği" gibi gerçek bir engel elenmesin.
_CONTEXT_MARKERS = ("kamera", "göğüs", "çekil", "yürüme yönü", "görme engelli", "telefon")


def _looks_like_template(text: str, context: bool = False) -> bool:
    t = text.lower()
    return any(m in t for m in _TEMPLATE_MARKERS + (_CONTEXT_MARKERS if context else ()))


def _clean_hazard(raw: dict):
    """Model çıktısındaki tek bir tehlikeyi doğrular ve normalize eder; geçersizse None."""
    from ..schema import Hazard

    if not isinstance(raw, dict):
        return None
    label = str(raw.get("label") or "").strip()
    if not label or len(label) > 60 or _looks_like_template(label):
        return None
    conf = raw.get("confidence", 0.5)
    try:
        conf = float(conf)
        conf = conf / 100 if conf > 1 else conf  # bazı modeller yüzde veriyor
    except (TypeError, ValueError):
        conf = 0.5
    dist = raw.get("distance_m")
    try:
        dist = float(dist)
        dist = dist if 0 < dist <= 50 else None  # 0 veya uçuk değer = bilinmiyor
    except (TypeError, ValueError):
        dist = None
    advice = str(raw.get("advice") or "").strip()
    if _looks_like_template(advice, context=True) or len(advice) > 80:
        advice = ""
    try:
        return Hazard(**{**raw, "label": label, "confidence": max(0.0, min(1.0, conf)),
                         "distance_m": dist, "advice": advice})
    except Exception:
        return None


def to_result(data: dict, provider: str, model: str) -> AnalysisResult:
    """Ham sözlüğü şemaya çevirir ve doğrular.

    Güvenlik kuralı: modelin yazdığı serbest konuşma metni ASLA okunmaz. Kullanıcıya okunacak
    uyarı, doğrulanmış tehlike listesinden bizim kodumuzla (schema.build_speech) kurulur.
    """
    from ..schema import SEVERITY_RANK

    best = {}
    for raw in data.get("hazards") or []:
        h = _clean_hazard(raw)
        if not h:
            continue
        key = (h.type, h.direction)  # aynı türden aynı yöndeki tekrarları birleştir
        if key not in best or SEVERITY_RANK[h.severity] > SEVERITY_RANK[best[key].severity]:
            best[key] = h
    summary = str(data.get("summary", "")).strip()
    if _looks_like_template(summary, context=True) or len(summary) > 160:
        summary = ""
    return AnalysisResult(
        summary=summary,
        hazards=list(best.values()),
        speech="",
        provider=provider,
        model=model,
    ).finalize()

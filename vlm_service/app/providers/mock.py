"""İnternetsiz demo / test sağlayıcısı.

Gerçek analiz YAPMAZ: sırayla önceden tanımlı senaryoları döner ve çıktıda
provider="mock" yazar. Sahnede internet kesilirse veya API kotası biterse yedek olarak kullanılır.
"""
import hashlib
from typing import List

from ..schema import AnalysisResult
from .base import VLMProvider, to_result

SCENARIOS = [
    {
        "summary": "Kaldırımda yürüyorsunuz, ileride yol çalışması var.",
        "hazards": [
            {"type": "construction", "label": "Yol çalışması ve bariyer", "severity": "high",
             "direction": "front", "distance_m": 8, "confidence": 0.86, "advice": "Sağdan dolaşın."},
            {"type": "curb", "label": "Kaldırım kenarı", "severity": "medium",
             "direction": "left", "distance_m": 1, "confidence": 0.7, "advice": ""},
        ],
    },
    {
        "summary": "Önünüzde merdiven başlıyor.",
        "hazards": [
            {"type": "stairs", "label": "Aşağı inen merdiven", "severity": "critical",
             "direction": "front", "distance_m": 2, "confidence": 0.91, "advice": "Durun, korkuluk sağda."},
        ],
    },
    {
        "summary": "Yaya geçidine yaklaşıyorsunuz.",
        "hazards": [
            {"type": "crossing", "label": "Yaya geçidi", "severity": "medium",
             "direction": "front", "distance_m": 4, "confidence": 0.82, "advice": "Işığı bekleyin."},
            {"type": "vehicle", "label": "Duran araç", "severity": "low",
             "direction": "front_right", "distance_m": 6, "confidence": 0.6, "advice": ""},
        ],
    },
    {
        "summary": "Kaldırım buzlu görünüyor.",
        "hazards": [
            {"type": "ice", "label": "Buzlanma", "severity": "high",
             "direction": "front", "distance_m": 3, "confidence": 0.74, "advice": "Adımlarınızı kısaltın."},
            {"type": "obstacle", "label": "Kaldırımda park etmiş araç", "severity": "medium",
             "direction": "front_right", "distance_m": 5, "confidence": 0.8, "advice": "Soldan geçin."},
        ],
    },
]


class MockProvider(VLMProvider):
    name = "mock"

    async def analyze_images(self, images: List[bytes], is_video: bool = False) -> AnalysisResult:
        # Aynı görsel her zaman aynı senaryoyu alsın (deterministik demo).
        digest = hashlib.md5(images[0]).digest()[0]
        return to_result(SCENARIOS[digest % len(SCENARIOS)], self.name, self.model)

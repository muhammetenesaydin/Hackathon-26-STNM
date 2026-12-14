"""VLM servisinin dışarıya verdiği yapılandırılmış çıktı şeması.

Hangi model kullanılırsa kullanılsın, servis her zaman bu şemayı döner.
Backend ve mobil istemci yalnızca bu sözleşmeye bağımlıdır.
"""
from typing import List, Literal, Optional

from pydantic import BaseModel, Field

HazardType = Literal[
    "obstacle",          # kaldırımda/yolda genel engel
    "stairs",            # merdiven / basamak
    "construction",      # yol çalışması, kazı, inşaat bariyeri
    "crossing",          # yaya geçidi / karşıya geçiş alanı
    "vehicle",           # hareketli/yaklaşan araç
    "pothole",           # çukur, kırık/bozuk kaldırım
    "ice",               # buzlanma, kaygan zemin
    "blocked_sidewalk",  # kaldırım işgali (park etmiş araç, moloz, konteyner, tezgâh)
    "flood",             # su birikintisi, su baskını, çamur
    "snow_pile",         # kar yığını, kürenmemiş kaldırım
    "open_manhole",      # açık rögar, eksik mazgal
    "tactile_broken",    # bozuk/kopmuş sarı kılavuz şerit
    "fallen_hazard",     # devrilmiş ağaç dalı, direk, baş hizasında sarkan engel
    "curb",              # kaldırım kenarı / seviye farkı
    "person",            # yaya / kalabalık
    "door",              # kapı / giriş
    "other",
]
Severity = Literal["low", "medium", "high", "critical"]
Direction = Literal["front", "front_left", "front_right", "left", "right", "unknown"]

SEVERITY_RANK = {"low": 0, "medium": 1, "high": 2, "critical": 3}


class Hazard(BaseModel):
    type: HazardType = "other"
    label: str = Field(..., description="Kısa Türkçe ad, örn. 'Kaldırımda bisiklet'")
    severity: Severity = "medium"
    direction: Direction = "unknown"
    distance_m: Optional[float] = Field(None, description="Tahmini mesafe (metre)")
    confidence: float = Field(0.5, ge=0, le=1)
    advice: str = Field("", description="Kullanıcıya önerilen davranış")


class AnalysisResult(BaseModel):
    summary: str = ""
    hazards: List[Hazard] = []
    speech: str = Field("", description="Seslendirilecek, önceliklendirilmiş kısa uyarı")
    max_severity: Severity = "low"
    provider: str = ""
    model: str = ""
    latency_ms: int = 0
    frames_analyzed: int = 1

    def finalize(self) -> "AnalysisResult":
        """Tehlikeleri önceliğe göre sırala, en yüksek seviyeyi ve konuşma metnini doldur."""
        self.hazards.sort(
            key=lambda h: (-SEVERITY_RANK[h.severity], h.distance_m if h.distance_m is not None else 999)
        )
        if self.hazards:
            self.max_severity = self.hazards[0].severity
        if not self.speech:
            self.speech = build_speech(self.hazards, self.summary)
        return self


_DIR_TR = {
    "front": "Önünüzde",
    "front_left": "Sol önünüzde",
    "front_right": "Sağ önünüzde",
    "left": "Sol tarafınızda",
    "right": "Sağ tarafınızda",
    "unknown": "Yakınınızda",
}


def build_speech(hazards: List[Hazard], summary: str = "", limit: int = 2) -> str:
    """Model konuşma metni vermezse, en önemli iki tehlikeden kısa bir uyarı kur."""
    if not hazards:
        return summary or "Önünüzde belirgin bir engel görünmüyor."
    parts = []
    for h in hazards[:limit]:
        where = _DIR_TR.get(h.direction, "Yakınınızda")
        dist = f", yaklaşık {round(h.distance_m)} metre" if h.distance_m else ""
        sentence = f"{where}{dist} {h.label.lower()} var."
        if h.advice:
            sentence += f" {h.advice}"
        parts.append(sentence)
    prefix = "Dikkat! " if hazards[0].severity in ("high", "critical") else ""
    return prefix + " ".join(parts)

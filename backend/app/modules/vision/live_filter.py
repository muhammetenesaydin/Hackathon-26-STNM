"""Canlı kamera modunda yanlış uyarıları azaltan zamansal teyit filtresi.

Küçük VLM'ler tek karede olmayan bir şeyi "görebilir" ya da bir karede görüp sonrakinde
kaçırabilir. Bu yüzden canlı modda bir tehlike, yalnızca son karelerde tekrar görülünce
anons edilir ve ortak haritaya eklenir.

Kurallar:
- Yalnızca orta ve üstü seviyeler anons edilir (düşük = bilgi, canlı modda gürültü).
- Güveni MIN_CONFIDENCE altındaki tespitler hiç sayılmaz.
- Bir tehlike türü son WINDOW karenin en az CONFIRM_N tanesinde görülmüşse teyitlidir.
- İstisna: kritik ve güveni yüksek tehlike (ör. merdiven başı) beklemeden anons edilir.
- Kullanıcı RESET_AFTER_S saniyeden uzun ara verirse geçmiş sıfırlanır (eski sahne karışmasın).
"""
import time
from collections import deque
from typing import Deque, Dict, List, Set, Tuple

WINDOW = 3
CONFIRM_N = 2
RESET_AFTER_S = 12.0
CRITICAL_IMMEDIATE_CONF = 0.7
MIN_CONFIDENCE = 0.5
RANK = {"low": 0, "medium": 1, "high": 2, "critical": 3}

_history: Dict[str, Tuple[float, Deque[Set[str]]]] = {}


def confirm(user_id: str, hazards: List[dict]) -> List[dict]:
    """Bu karedeki tehlikelerden teyit edilmiş ve anons edilecek olanları döner."""
    now = time.monotonic()
    last, frames = _history.get(user_id, (0.0, deque(maxlen=WINDOW)))
    if now - last > RESET_AFTER_S:
        frames = deque(maxlen=WINDOW)
    hazards = [h for h in hazards if float(h.get("confidence", 0)) >= MIN_CONFIDENCE]
    current = {h.get("type", "other") for h in hazards}
    frames.append(current)
    _history[user_id] = (now, frames)

    confirmed = []
    for h in hazards:
        if RANK.get(h.get("severity"), 0) < RANK["medium"]:
            continue
        seen = sum(1 for f in frames if h.get("type") in f)
        immediate = h.get("severity") == "critical" and float(h.get("confidence", 0)) >= CRITICAL_IMMEDIATE_CONF
        if seen >= CONFIRM_N or immediate:
            confirmed.append(h)
    return confirmed


def reset(user_id: str) -> None:
    _history.pop(user_id, None)


_DIR_TR = {
    "front": "Önünüzde", "front_left": "Sol önünüzde", "front_right": "Sağ önünüzde",
    "left": "Sol tarafınızda", "right": "Sağ tarafınızda", "unknown": "Yakınınızda",
}


def build_speech(hazards: List[dict], limit: int = 2) -> str:
    """Teyitli tehlikelerden kısa, öncelikli uyarı (vlm_service/schema.build_speech ile aynı biçim)."""
    if not hazards:
        return ""
    hazards = sorted(hazards, key=lambda h: (-RANK.get(h.get("severity"), 0), h.get("distance_m") or 999))
    parts = []
    for h in hazards[:limit]:
        where = _DIR_TR.get(h.get("direction"), "Yakınınızda")
        dist = f", yaklaşık {round(h['distance_m'])} metre" if h.get("distance_m") else ""
        s = f"{where}{dist} {str(h.get('label', '')).lower()} var."
        if h.get("advice"):
            s += f" {h['advice']}"
        parts.append(s)
    prefix = "Dikkat! " if hazards[0].get("severity") in ("high", "critical") else ""
    return prefix + " ".join(parts)

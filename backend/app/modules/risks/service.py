"""Ortak risk haritası iş kuralları: haritaya alma, birleştirme, süre dolumu."""
import logging
from datetime import timedelta
from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

from ...core.config import settings
from ...core.geo import bbox, haversine_m, offset
from ...core.realtime import hub
from ...db.models import Risk, RiskReport, utcnow
from ..events import service as events

log = logging.getLogger("risks")

SEVERITY_RANK = {"low": 0, "medium": 1, "high": 2, "critical": 3}

# Haritaya alınacak tür -> geçerlilik süresi (saat).
# Yalnızca sonradan ortaya çıkan / günlük değişebilen yol riskleri haritaya girer.
TTL_HOURS = {
    "construction": 72,
    "pothole": 24 * 7,
    "ice": 12,
    "blocked_sidewalk": 6,
    "flood": 12,
    "snow_pile": 24,
    "open_manhole": 72,
    "tactile_broken": 24 * 14,
    "fallen_hazard": 48,
}
TYPE_TR = {
    "construction": "Yol çalışması",
    "pothole": "Çukur / Bozuk zemin",
    "ice": "Buzlanma",
    "blocked_sidewalk": "Kaldırım işgali",
    "flood": "Su birikintisi",
    "snow_pile": "Kar yığını",
    "open_manhole": "Açık rögar / Mazgal",
    "tactile_broken": "Bozuk kılavuz şerit",
    "fallen_hazard": "Devrilmiş / Sarkan engel",
    "obstacle": "Engel",
    "stairs": "Merdiven",
    "crossing": "Yaya geçidi",
    "curb": "Kaldırım kenarı",
    "other": "Diğer",
    "vehicle": "Araç",
    "person": "Yaya",
    "door": "Kapı",
}
DIRECTION_BEARING = {"front": 0, "front_left": -35, "front_right": 35, "left": -80, "right": 80}


def risk_dict(r: Risk, user_lat: float = None, user_lng: float = None) -> dict:
    d = {
        "id": r.id, "type": r.type, "type_tr": TYPE_TR.get(r.type, r.type), "label": r.label,
        "severity": r.severity, "lat": r.lat, "lng": r.lng, "status": r.status,
        "confidence": round(r.confidence or 0, 2), "report_count": r.report_count,
        "source": r.source, "advice": r.advice,
        "first_seen": r.first_seen.isoformat() + "Z", "last_seen": r.last_seen.isoformat() + "Z",
        "expires_at": r.expires_at.isoformat() + "Z" if r.expires_at else None,
    }
    if user_lat is not None:
        d["distance_m"] = round(haversine_m(user_lat, user_lng, r.lat, r.lng))
    return d


def is_mappable(h: dict) -> bool:
    return (
        h.get("type") in TTL_HOURS
        and SEVERITY_RANK.get(h.get("severity"), 0) >= SEVERITY_RANK["medium"]
        and float(h.get("confidence", 0)) >= settings.RISK_MIN_CONFIDENCE
    )


def estimate_position(lat: float, lng: float, heading: Optional[float], h: dict) -> Tuple[float, float]:
    """Tehlikeyi kullanıcının baktığı yöne ve tahmini mesafesine yerleştirir (pusula yoksa kullanıcı konumu)."""
    dist = h.get("distance_m")
    if heading is None or not dist or h.get("direction") not in DIRECTION_BEARING:
        return lat, lng
    return offset(lat, lng, (heading + DIRECTION_BEARING[h["direction"]]) % 360, min(float(dist), 30))


def find_mergeable(db: Session, type_: str, lat: float, lng: float) -> Optional[Risk]:
    la1, la2, ln1, ln2 = bbox(lat, lng, settings.RISK_MERGE_RADIUS_M)
    candidates = (
        db.query(Risk)
        .filter(Risk.type == type_, Risk.status.in_(["active", "verified"]))
        .filter(Risk.lat.between(la1, la2), Risk.lng.between(ln1, ln2))
        .all()
    )
    best, best_d = None, None
    for c in candidates:
        d = haversine_m(lat, lng, c.lat, c.lng)
        if d <= settings.RISK_MERGE_RADIUS_M and (best_d is None or d < best_d):
            best, best_d = c, d
    return best


async def upsert_hazard(db: Session, h: dict, lat: float, lng: float, user_id: str,
                        heading: Optional[float] = None, source: str = "vlm") -> Tuple[Risk, bool]:
    """Tehlikeyi haritaya ekler veya yakındaki aynı türden kayıtla birleştirir. (risk, merged) döner."""
    plat, plng = estimate_position(lat, lng, heading, h)
    now = utcnow()
    ttl = timedelta(hours=TTL_HOURS.get(h["type"], 6))
    existing = find_mergeable(db, h["type"], plat, plng)
    if existing:
        n = existing.report_count or 1
        # Konumu ağırlıklı ortalama ile hassaslaştır, seviye/güveni yükselt, süreyi uzat
        existing.lat = (existing.lat * n + plat) / (n + 1)
        existing.lng = (existing.lng * n + plng) / (n + 1)
        existing.report_count = n + 1
        existing.confidence = max(existing.confidence or 0, float(h.get("confidence", 0.5)))
        if SEVERITY_RANK[h["severity"]] > SEVERITY_RANK.get(existing.severity, 0):
            existing.severity = h["severity"]
        existing.last_seen = now
        existing.expires_at = now + ttl
        risk, merged = existing, True
    else:
        risk = Risk(
            type=h["type"], label=h.get("label") or TYPE_TR.get(h["type"], "Risk"),
            severity=h["severity"], lat=plat, lng=plng, confidence=float(h.get("confidence", 0.5)),
            advice=h.get("advice", ""), source=source, first_seen=now, last_seen=now, expires_at=now + ttl,
        )
        db.add(risk)
        merged = False
    db.flush()
    db.add(RiskReport(risk_id=risk.id, user_id=user_id, confidence=float(h.get("confidence", 0.5))))
    db.commit()
    db.refresh(risk)

    payload = risk_dict(risk)
    await hub.broadcast("risk.updated" if merged else "risk.created", payload)
    await events.record(
        db, "risk.merged" if merged else "risk.created",
        f"{TYPE_TR.get(risk.type, risk.type)}: {risk.label}",
        f"{risk.report_count}. bildirim" if merged else "Yeni risk noktası haritaya eklendi",
        severity=risk.severity, lat=risk.lat, lng=risk.lng, ref_id=risk.id, user_id=user_id,
    )
    return risk, merged


def nearby(db: Session, lat: float, lng: float, radius_m: float) -> List[dict]:
    la1, la2, ln1, ln2 = bbox(lat, lng, radius_m)
    rows = (
        db.query(Risk)
        .filter(Risk.status.in_(["active", "verified"]))
        .filter(Risk.lat.between(la1, la2), Risk.lng.between(ln1, ln2))
        .all()
    )
    out = [risk_dict(r, lat, lng) for r in rows]
    out = [r for r in out if r["distance_m"] <= radius_m]
    return sorted(out, key=lambda r: r["distance_m"])


async def expire_sweep(db: Session) -> int:
    """Süresi dolan riskleri arşivler (status=expired). Yetkili onaylı kayıtlar da süre dolunca arşivlenir."""
    now = utcnow()
    rows = db.query(Risk).filter(Risk.status.in_(["active", "verified"]), Risk.expires_at < now).all()
    for r in rows:
        r.status = "expired"
    db.commit()
    for r in rows:
        await hub.broadcast("risk.updated", risk_dict(r))
        await events.record(db, "risk.expired", f"Arşivlendi: {r.label}", "Bildirim güncelliğini yitirdi",
                            severity="low", lat=r.lat, lng=r.lng, ref_id=r.id)
    if rows:
        log.info("%d risk arşivlendi", len(rows))
    return len(rows)

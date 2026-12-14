from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ...core.realtime import hub
from ...db.database import get_db
from ...db.models import Risk, utcnow
from ..events import service as events
from . import service

router = APIRouter(prefix="/api/risks", tags=["risks"])


@router.get("")
def list_risks(status: Optional[str] = "active,verified", severity: Optional[str] = None,
               type: Optional[str] = None, limit: int = 500, db: Session = Depends(get_db)):
    """Filtreler virgülle çoklu değer alır: ?severity=high,critical&status=active"""
    q = db.query(Risk)
    if status:
        q = q.filter(Risk.status.in_(status.split(",")))
    if severity:
        q = q.filter(Risk.severity.in_(severity.split(",")))
    if type:
        q = q.filter(Risk.type.in_(type.split(",")))
    return [service.risk_dict(r) for r in q.order_by(Risk.last_seen.desc()).limit(min(limit, 2000))]


@router.get("/nearby")
def nearby(lat: float, lng: float, radius_m: float = 300, db: Session = Depends(get_db)):
    return service.nearby(db, lat, lng, min(radius_m, 5000))


class ManualRisk(BaseModel):
    user_id: str = "panel"
    type: Literal["construction", "pothole", "ice", "obstacle", "stairs", "crossing", "curb", "other"]
    label: str
    severity: Literal["low", "medium", "high", "critical"] = "medium"
    lat: float
    lng: float
    advice: str = ""


@router.post("")
async def create_manual(body: ManualRisk, db: Session = Depends(get_db)):
    """Elle risk bildirimi (kullanıcı 'burada engel var' der veya yetkili ekler)."""
    h = body.model_dump()
    h["confidence"] = 1.0
    risk, merged = await service.upsert_hazard(db, h, body.lat, body.lng, body.user_id, source="manual")
    return {"risk": service.risk_dict(risk), "merged": merged}


class StatusUpdate(BaseModel):
    status: Literal["active", "verified", "dismissed", "expired"]
    by: str = Field("yetkili", description="İşlemi yapan yetkili")


@router.patch("/{risk_id}")
async def update_status(risk_id: str, body: StatusUpdate, db: Session = Depends(get_db)):
    """İnsan onayı: yetkili riski doğrular, reddeder ya da arşivler."""
    r = db.get(Risk, risk_id)
    if not r:
        raise HTTPException(404, "Risk bulunamadı")
    r.status = body.status
    r.last_seen = utcnow()
    db.commit()
    db.refresh(r)
    payload = service.risk_dict(r)
    await hub.broadcast("risk.updated", payload)
    tr = {"active": "aktif", "verified": "doğrulandı", "dismissed": "reddedildi", "expired": "arşivlendi"}
    await events.record(db, "risk.status", f"{r.label} → {tr[body.status]}", f"İşlem: {body.by}",
                        severity=r.severity, lat=r.lat, lng=r.lng, ref_id=r.id)
    return payload

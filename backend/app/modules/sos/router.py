"""SOS yardım çağrıları."""
from typing import Literal, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ...core.realtime import hub
from ...db.database import get_db
from ...db.models import SosCall, User, utcnow
from ..events import service as events
from ..users.router import get_or_create

router = APIRouter(prefix="/api/sos", tags=["sos"])

STATUS_TR = {"pending": "Bekliyor", "in_progress": "Müdahale ediliyor", "resolved": "Çözüldü"}


def sos_dict(s: SosCall, u: Optional[User]) -> dict:
    return {
        "id": s.id, "status": s.status, "status_tr": STATUS_TR[s.status], "note": s.note,
        "lat": s.lat, "lng": s.lng, "handled_by": s.handled_by,
        "created_at": s.created_at.isoformat() + "Z", "updated_at": s.updated_at.isoformat() + "Z",
        "user": {"id": u.id, "name": u.name, "phone": u.phone, "emergency_contact": u.emergency_contact} if u else None,
    }


class SosCreate(BaseModel):
    user_id: str
    name: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    note: str = ""


@router.post("")
async def create_sos(body: SosCreate, db: Session = Depends(get_db)):
    u = get_or_create(db, body.user_id, body.name)
    if body.lat is not None:
        u.last_lat, u.last_lng = body.lat, body.lng
    s = SosCall(user_id=u.id, lat=body.lat, lng=body.lng, note=body.note)
    db.add(s)
    db.commit()
    db.refresh(s)
    payload = sos_dict(s, u)
    await hub.broadcast("sos.created", payload)
    await events.record(db, "sos.created", f"SOS: {u.name}", body.note or "Acil yardım çağrısı",
                        severity="critical", lat=s.lat, lng=s.lng, ref_id=s.id, user_id=u.id)
    return payload


@router.get("")
def list_sos(status: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(SosCall)
    if status:
        q = q.filter(SosCall.status.in_(status.split(",")))
    rows = q.order_by(SosCall.created_at.desc()).limit(200).all()
    return [sos_dict(s, db.get(User, s.user_id)) for s in rows]


@router.get("/{sos_id}")
def get_sos(sos_id: str, db: Session = Depends(get_db)):
    s = db.get(SosCall, sos_id)
    if not s:
        raise HTTPException(404, "Çağrı bulunamadı")
    return sos_dict(s, db.get(User, s.user_id))


class SosUpdate(BaseModel):
    status: Literal["pending", "in_progress", "resolved"]
    handled_by: str = "Operatör"


@router.patch("/{sos_id}")
async def update_sos(sos_id: str, body: SosUpdate, db: Session = Depends(get_db)):
    s = db.get(SosCall, sos_id)
    if not s:
        raise HTTPException(404, "Çağrı bulunamadı")
    s.status, s.handled_by, s.updated_at = body.status, body.handled_by, utcnow()
    db.commit()
    db.refresh(s)
    u = db.get(User, s.user_id)
    payload = sos_dict(s, u)
    await hub.broadcast("sos.updated", payload)
    await events.record(db, "sos.status", f"SOS {u.name if u else ''} → {STATUS_TR[s.status]}",
                        f"İşlem: {body.handled_by}", severity="high" if s.status != "resolved" else "low",
                        lat=s.lat, lng=s.lng, ref_id=s.id, user_id=s.user_id)
    return payload

"""Kullanıcı varlığı (presence) ve konum takibi."""
from datetime import timedelta
from typing import Optional

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ...core.config import settings
from ...core.realtime import hub
from ...db.database import get_db
from ...db.models import User, utcnow
from ..risks import service as risks

router = APIRouter(prefix="/api/users", tags=["users"])


def user_dict(u: User) -> dict:
    return {
        "id": u.id, "name": u.name, "phone": u.phone, "emergency_contact": u.emergency_contact,
        "lat": u.last_lat, "lng": u.last_lng, "mode": u.mode,
        "last_seen": u.last_seen.isoformat() + "Z" if u.last_seen else None,
    }


def get_or_create(db: Session, user_id: str, name: Optional[str] = None) -> User:
    u = db.get(User, user_id)
    if not u:
        u = User(id=user_id, name=name or f"Kullanıcı {user_id[:4]}")
        db.add(u)
    elif name:
        u.name = name
    return u


class Heartbeat(BaseModel):
    user_id: str
    name: Optional[str] = None
    phone: Optional[str] = None
    emergency_contact: Optional[str] = None
    lat: Optional[float] = None
    lng: Optional[float] = None
    mode: str = "idle"


@router.post("/heartbeat")
async def heartbeat(body: Heartbeat, db: Session = Depends(get_db)):
    """İstemci ~10 sn'de bir çağırır. Yanıtta yakındaki ortak riskler döner (sesli ön uyarı için)."""
    u = get_or_create(db, body.user_id, body.name)
    if body.phone is not None:
        u.phone = body.phone
    if body.emergency_contact is not None:
        u.emergency_contact = body.emergency_contact
    if body.lat is not None:
        u.last_lat, u.last_lng = body.lat, body.lng
    u.mode = body.mode
    u.last_seen = utcnow()
    db.commit()
    await hub.broadcast("user.presence", user_dict(u))
    near = risks.nearby(db, body.lat, body.lng, settings.NEARBY_ALERT_RADIUS_M) if body.lat is not None else []
    return {"user": user_dict(u), "nearby_risks": near}


@router.get("/active")
def active_users(db: Session = Depends(get_db)):
    since = utcnow() - timedelta(seconds=settings.ACTIVE_USER_WINDOW_S)
    return [user_dict(u) for u in db.query(User).filter(User.last_seen >= since).order_by(User.last_seen.desc())]


@router.get("")
def all_users(db: Session = Depends(get_db)):
    return [user_dict(u) for u in db.query(User).order_by(User.last_seen.desc()).limit(500)]

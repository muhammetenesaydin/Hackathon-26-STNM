"""Olay kaydı + gerçek zamanlı yayın tek noktadan."""
from sqlalchemy.orm import Session

from ...core.realtime import hub
from ...db.models import Event


def event_dict(e: Event) -> dict:
    return {
        "id": e.id, "kind": e.kind, "title": e.title, "message": e.message,
        "severity": e.severity, "lat": e.lat, "lng": e.lng, "ref_id": e.ref_id,
        "user_id": e.user_id, "created_at": e.created_at.isoformat() + "Z",
    }


async def record(db: Session, kind: str, title: str, message: str = "", severity: str = "low",
                 lat=None, lng=None, ref_id=None, user_id=None) -> Event:
    e = Event(kind=kind, title=title, message=message, severity=severity,
              lat=lat, lng=lng, ref_id=ref_id, user_id=user_id)
    db.add(e)
    db.commit()
    db.refresh(e)
    await hub.broadcast("event", event_dict(e))
    return e

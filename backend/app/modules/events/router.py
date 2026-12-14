from typing import Optional

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from ...db.database import get_db
from ...db.models import Event
from .service import event_dict

router = APIRouter(prefix="/api/events", tags=["events"])


@router.get("")
def list_events(limit: int = 100, kind: Optional[str] = None, severity: Optional[str] = None,
                db: Session = Depends(get_db)):
    q = db.query(Event)
    if kind:
        q = q.filter(Event.kind.like(f"{kind}%"))
    if severity:
        q = q.filter(Event.severity.in_(severity.split(",")))
    return [event_dict(e) for e in q.order_by(Event.id.desc()).limit(min(limit, 500))]

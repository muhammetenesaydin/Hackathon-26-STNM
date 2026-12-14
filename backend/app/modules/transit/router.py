from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from . import service

router = APIRouter(prefix="/api/transit", tags=["transit"])


def _public(line: dict, with_shape: bool) -> dict:
    out = {k: v for k, v in line.items() if not k.startswith("_") and (with_shape or k != "shape")}
    out["tracking_available"] = service.can_track(line)
    if not with_shape:
        out["stop_count"] = len(line["stops"])
        out.pop("stops", None)
    return out


@router.get("/lines")
def lines():
    return [_public(l, False) for l in service.load_lines().values()]


@router.get("/lines/{line_id}")
def line(line_id: str):
    l = service.load_lines().get(line_id)
    if not l:
        raise HTTPException(404, "Hat bulunamadı")
    return _public(l, True)


class Track(BaseModel):
    line_id: str
    lat: float
    lng: float
    target_stop_id: Optional[str] = None


@router.post("/track")
def track(body: Track):
    selected_line = service.load_lines().get(body.line_id)
    if selected_line is None:
        raise HTTPException(404, "Hat bulunamadı")
    if not service.can_track(selected_line):
        raise HTTPException(409, "Bu hat için koordinatlı durak ve güzergâh verisi gerekli.")
    return service.progress(body.line_id, body.lat, body.lng, body.target_stop_id)

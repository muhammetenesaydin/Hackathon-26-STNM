"""Görüntü analizi uç noktası: istemci -> backend -> VLM servisi -> risk haritası."""
import logging
from typing import Optional

import httpx
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from sqlalchemy.orm import Session

from ...core.config import settings
from ...db.database import get_db
from ...db.models import User, utcnow
from ..risks import service as risks
from ..users.router import get_or_create
from . import live_filter

log = logging.getLogger("vision")
router = APIRouter(prefix="/api/vision", tags=["vision"])


async def call_vlm(data: bytes, filename: str, content_type: str, kind: str) -> dict:
    try:
        # VLM servisinin kendi zaman aşımından biraz uzun bekle: hata önce orada üretilsin
        async with httpx.AsyncClient(timeout=settings.VLM_TIMEOUT_S + 5) as client:
            r = await client.post(
                f"{settings.VLM_SERVICE_URL}/v1/analyze",
                files={"file": (filename, data, content_type)},
                data={"kind": kind},
            )
    except httpx.HTTPError as e:
        log.error("VLM servisine ulaşılamadı: %s", e)
        raise HTTPException(503, "Görüntü analiz servisine ulaşılamıyor.")
    if r.status_code != 200:
        raise HTTPException(r.status_code, r.json().get("detail", "Analiz başarısız"))
    return r.json()


@router.post("/analyze")
async def analyze(
    file: UploadFile = File(...),
    kind: str = Form("image"),           # image | video | live
    user_id: str = Form("anonim"),
    lat: Optional[float] = Form(None),
    lng: Optional[float] = Form(None),
    heading: Optional[float] = Form(None),
    share: bool = Form(True),            # kullanıcı ortak haritaya katkıyı kapatabilir (KVKK / açık rıza)
    db: Session = Depends(get_db),
):
    data = await file.read()
    if not data:
        raise HTTPException(400, "Boş dosya")
    vlm_kind = kind if kind in ("video", "live") else "image"
    analysis = await call_vlm(data, file.filename or "frame.jpg", file.content_type or "image/jpeg", vlm_kind)

    hazards = analysis.get("hazards", [])
    if kind == "live":
        # Canlı mod: yalnızca ardışık karelerde teyit edilen orta+ tehlikeler okunur ve haritaya girer
        to_report = live_filter.confirm(user_id, hazards)
        analysis["speech"] = live_filter.build_speech(to_report)
        analysis["confirmed"] = [h.get("type") for h in to_report]
    else:
        to_report = hazards
        live_filter.reset(user_id)

    mapped = []
    if share and lat is not None and lng is not None:
        u = get_or_create(db, user_id)
        u.last_lat, u.last_lng, u.last_seen, u.mode = lat, lng, utcnow(), "vision"
        db.commit()
        for h in to_report:
            if risks.is_mappable(h):
                risk, merged = await risks.upsert_hazard(db, h, lat, lng, user_id, heading)
                mapped.append({"id": risk.id, "type": risk.type, "merged": merged,
                               "report_count": risk.report_count})
    # Görüntü sunucuda SAKLANMAZ: yalnızca yapılandırılmış sonuç tutulur (mahremiyet).
    return {"analysis": analysis, "mapped_risks": mapped}


@router.get("/health")
async def vlm_health():
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            return (await client.get(f"{settings.VLM_SERVICE_URL}/health")).json()
    except httpx.HTTPError:
        return {"status": "down"}

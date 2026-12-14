"""Görüntü analizi uç noktası: istemci -> backend -> VLM servisi -> risk haritası."""
import asyncio
import json
import logging
from typing import Optional

import httpx
import websockets
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session

from ...core.config import settings
from ...db.database import SessionLocal, get_db
from ...db.models import User, utcnow
from ..risks import service as risks
from ..tts.router import synthesize_mp3
from ..users.router import get_or_create

log = logging.getLogger("vision")
router = APIRouter(prefix="/api/vision", tags=["vision"])


def _prewarm_tts(analysis: dict) -> None:
    """Mobil uygulama /api/tts/voice.mp3 istemeden önce MP3'ü arka planda önbelleğe alır."""
    speech = (analysis.get("speech") or "").strip()[:500]
    if not speech:
        return
    rate = "+22%" if analysis.get("max_severity") == "critical" else "+15%"
    async def _run():
        try:
            await synthesize_mp3(speech, rate)
        except Exception:
            pass
    asyncio.create_task(_run())


async def call_vlm(data: bytes, filename: str, content_type: str, kind: str) -> dict:
    try:
        async with httpx.AsyncClient(timeout=settings.VLM_TIMEOUT_S) as client:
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
    vlm_kind = "video" if kind == "video" else "image"
    analysis = await call_vlm(data, file.filename or "frame.jpg", file.content_type or "image/jpeg", vlm_kind)

    mapped = []
    if share and lat is not None and lng is not None:
        u = get_or_create(db, user_id)
        u.last_lat, u.last_lng, u.last_seen, u.mode = lat, lng, utcnow(), "vision"
        db.commit()
        for h in analysis.get("hazards", []):
            if risks.is_mappable(h):
                risk, merged = await risks.upsert_hazard(db, h, lat, lng, user_id, heading)
                mapped.append({"id": risk.id, "type": risk.type, "merged": merged,
                               "report_count": risk.report_count})
    # Görüntü sunucuda SAKLANMAZ: yalnızca yapılandırılmış sonuç tutulur (mahremiyet).
    _prewarm_tts(analysis)
    return {"analysis": analysis, "mapped_risks": mapped}


@router.get("/health")
async def vlm_health():
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            return (await client.get(f"{settings.VLM_SERVICE_URL}/health")).json()
    except httpx.HTTPError:
        return {"status": "down"}


def _vlm_ws_url() -> str:
    base = settings.VLM_SERVICE_URL.rstrip("/")
    if base.startswith("https://"):
        return "wss://" + base[len("https://"):] + "/v1/live"
    if base.startswith("http://"):
        return "ws://" + base[len("http://"):] + "/v1/live"
    return base + "/v1/live"


@router.websocket("/live")
async def vision_live(ws: WebSocket, user_id: str = "anonim", share: bool = True):
    """Mobil istemci <-> Backend (risk haritası) <-> VLM Service (Gemini Live API)."""
    await ws.accept()
    state = {"lat": None, "lng": None, "heading": None}

    try:
        async with websockets.connect(_vlm_ws_url(), max_size=8 * 1024 * 1024) as vlm_ws:
            async def mobile_to_vlm():
                while True:
                    msg = await ws.receive_json()
                    if msg.get("lat") is not None and msg.get("lng") is not None:
                        state["lat"] = float(msg["lat"])
                        state["lng"] = float(msg["lng"])
                    if msg.get("heading") is not None:
                        state["heading"] = float(msg["heading"])
                    await vlm_ws.send(json.dumps(msg))

            async def vlm_to_mobile():
                async for raw in vlm_ws:
                    data = json.loads(raw)
                    if data.get("type") == "analysis":
                        analysis = data.get("analysis", {})
                        _prewarm_tts(analysis)
                        mapped = []
                        if share and state["lat"] is not None and state["lng"] is not None:
                            db = SessionLocal()
                            try:
                                u = get_or_create(db, user_id)
                                u.last_lat, u.last_lng, u.last_seen, u.mode = (
                                    state["lat"], state["lng"], utcnow(), "vision"
                                )
                                db.commit()
                                for h in analysis.get("hazards", []):
                                    if risks.is_mappable(h):
                                        risk, merged = await risks.upsert_hazard(
                                            db, h, state["lat"], state["lng"], user_id, state["heading"]
                                        )
                                        mapped.append({
                                            "id": risk.id,
                                            "type": risk.type,
                                            "merged": merged,
                                            "report_count": risk.report_count,
                                        })
                            finally:
                                db.close()
                        data["mapped_risks"] = mapped
                    await ws.send_json(data)

            t1 = asyncio.create_task(mobile_to_vlm())
            t2 = asyncio.create_task(vlm_to_mobile())
            done, pending = await asyncio.wait([t1, t2], return_when=asyncio.FIRST_COMPLETED)
            for task in pending:
                task.cancel()
            for task in done:
                exc = task.exception()
                if exc and not isinstance(exc, WebSocketDisconnect):
                    raise exc
    except WebSocketDisconnect:
        log.info("Live vision istemcisi ayrıldı (user=%s)", user_id)
    except Exception as e:
        log.error("Live vision köprü hatası: %s", e)
        try:
            await ws.send_json({"type": "error", "detail": f"Canlı akış hatası: {e}"})
            await ws.close()
        except Exception:
            pass

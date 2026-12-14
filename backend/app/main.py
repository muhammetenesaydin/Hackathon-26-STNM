"""YolGözü API — mobil uygulama ve yönetim paneli için tek giriş noktası.

Çalıştırma (proje kökünden):  uvicorn backend.app.main:app --host 0.0.0.0 --port 8000
"""
import asyncio
import logging
from contextlib import asynccontextmanager
from datetime import timedelta

from fastapi import Depends, FastAPI, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import func
from sqlalchemy.orm import Session

from .core.config import settings
from .core.realtime import hub
from .db import models
from .db.database import Base, SessionLocal, engine, get_db
from .modules.events.router import router as events_router
from .modules.risks import service as risk_service
from .modules.risks.router import router as risks_router
from .modules.sos.router import router as sos_router
from .modules.transit.router import router as transit_router
from .modules.tts.router import router as tts_router
from .modules.users.router import router as users_router
from .modules.vision.router import router as vision_router

logging.basicConfig(level=settings.LOG_LEVEL, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
log = logging.getLogger("api")

Base.metadata.create_all(bind=engine)


async def expiry_loop():
    """Eski risk bildirimlerini periyodik olarak arşivler."""
    while True:
        try:
            db = SessionLocal()
            try:
                await risk_service.expire_sweep(db)
            finally:
                db.close()
        except Exception:
            log.exception("expire_sweep hatası")
        await asyncio.sleep(settings.EXPIRY_SWEEP_INTERVAL_S)


@asynccontextmanager
async def lifespan(app: FastAPI):
    task = asyncio.create_task(expiry_loop())
    yield
    task.cancel()


app = FastAPI(title="YolGözü API", version="1.0", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=settings.CORS_ORIGINS, allow_methods=["*"], allow_headers=["*"])


@app.exception_handler(Exception)
async def unhandled(request: Request, exc: Exception):
    log.exception("İşlenmeyen hata: %s %s", request.method, request.url.path)
    return JSONResponse(status_code=500, content={"detail": "Sunucu hatası"})


for r in (vision_router, risks_router, sos_router, users_router, transit_router, events_router, tts_router):
    app.include_router(r)


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.get("/api/stats")
def stats(db: Session = Depends(get_db)):
    since = models.utcnow() - timedelta(seconds=settings.ACTIVE_USER_WINDOW_S)
    sev = dict(
        db.query(models.Risk.severity, func.count())
        .filter(models.Risk.status.in_(["active", "verified"]))
        .group_by(models.Risk.severity).all()
    )
    return {
        "active_users": db.query(models.User).filter(models.User.last_seen >= since).count(),
        "sos_open": db.query(models.SosCall).filter(models.SosCall.status != "resolved").count(),
        "risks_active": sum(sev.values()),
        "risks_by_severity": sev,
        "reports_total": db.query(models.RiskReport).count(),
    }


@app.websocket("/ws")
async def ws(websocket: WebSocket):
    await hub.connect(websocket)
    try:
        while True:
            await websocket.receive_text()  # istemciden gelen ping'ler
    except WebSocketDisconnect:
        hub.disconnect(websocket)


# Yönetim paneli ve herkese açık ortak harita aynı sunucudan servis edilir
app.mount("/dashboard", StaticFiles(directory=settings.DASHBOARD_DIR, html=True), name="dashboard")


@app.get("/")
def root():
    return RedirectResponse("/dashboard/")

"""Bağımsız VLM servisi.

Tek sorumluluğu: görüntü/video al -> seçili modelle analiz et -> şemaya uygun JSON dön.
Backend bu servise HTTP ile bağlanır; servis ayrı makinede (GPU sunucusu) çalışabilir.

Çalıştırma:  uvicorn vlm_service.app.main:app --port 8001
"""
import asyncio
import logging
import time
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile

from .config import settings
from .image_utils import process_image_sync
from .providers.registry import build_provider
from .schema import AnalysisResult

logging.basicConfig(level=settings.LOG_LEVEL, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
log = logging.getLogger("vlm")

_providers: dict = {}
# GPU aynı anda tek kareyi işler. Canlı kareler kuyrukta bekleyip bayatlamasın diye
# meşgulse kısa sürede vazgeçilir (istemci bir sonraki kareyi gönderir).
_gpu_lock = asyncio.Semaphore(1)
LIVE_QUEUE_WAIT_S = 1.5


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.VLM_FALLBACK_PROVIDER == "mock":
        log.warning("VLM_FALLBACK_PROVIDER=mock yok sayıldı: mock yanıtları gerçek tehlike gibi okunabilir.")
        settings.VLM_FALLBACK_PROVIDER = ""
    provider = get_provider(settings.VLM_PROVIDER)
    if hasattr(provider, "warmup"):
        try:
            await provider.warmup()
        except Exception as e:  # servis yine açılır; /health durumu gösterir
            log.error("Model ısıtılamadı: %s", e)
    yield


app = FastAPI(title="YolGözü VLM Servisi", version="1.1", lifespan=lifespan)


def get_provider(name: str):
    if name not in _providers:
        _providers[name] = build_provider(name)
    return _providers[name]


async def _run(fn_name: str, *args) -> AnalysisResult:
    """Ana sağlayıcıyı dener; hata olursa yapılandırılmış yedeğe düşer."""
    chain = [settings.VLM_PROVIDER]
    if settings.VLM_FALLBACK_PROVIDER and settings.VLM_FALLBACK_PROVIDER != settings.VLM_PROVIDER:
        chain.append(settings.VLM_FALLBACK_PROVIDER)
    last_err = None
    for name in chain:
        try:
            provider = get_provider(name)
            t0 = time.perf_counter()
            result: AnalysisResult = await getattr(provider, fn_name)(*args)
            result.latency_ms = int((time.perf_counter() - t0) * 1000)
            log.info("analiz tamam provider=%s hazards=%d max=%s %dms",
                     name, len(result.hazards), result.max_severity, result.latency_ms)
            return result
        except Exception as e:
            last_err = e
            log.error("sağlayıcı %s başarısız: %s", name, e)
    raise HTTPException(status_code=502, detail=f"VLM analizi başarısız: {last_err}")


@app.get("/health")
async def health():
    info = {
        "status": "ok",
        "provider": settings.VLM_PROVIDER,
        "model": settings.VLM_MODEL,
        "fallback": settings.VLM_FALLBACK_PROVIDER or None,
    }
    if settings.VLM_PROVIDER == "ollama":
        try:
            async with httpx.AsyncClient(timeout=3) as c:
                loaded = [m["name"] for m in (await c.get(f"{settings.OLLAMA_BASE_URL}/api/ps")).json()["models"]]
            info["model_loaded"] = settings.VLM_MODEL in loaded
            if not info["model_loaded"]:
                info["status"] = "degraded"
        except Exception:
            info.update(status="down", model_loaded=False)
    return info


@app.post("/v1/analyze", response_model=AnalysisResult)
async def analyze(file: UploadFile = File(...), kind: str = Form("image")):
    """kind: image | video | live  (live: GPU meşgulse beklemeden 503 döner)"""
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Boş dosya.")
    if kind == "video" or (file.content_type or "").startswith("video/"):
        async with _gpu_lock:
            return await _run("analyze_video", data, file.content_type or "video/mp4")
    try:
        img = await asyncio.to_thread(process_image_sync, data, settings.MAX_IMAGE_SIZE, settings.JPEG_QUALITY)
    except ValueError:
        raise HTTPException(status_code=415, detail="Desteklenmeyen görüntü formatı.")
    if kind == "live":
        try:
            await asyncio.wait_for(_gpu_lock.acquire(), timeout=LIVE_QUEUE_WAIT_S)
        except asyncio.TimeoutError:
            raise HTTPException(status_code=503, detail="Model meşgul, kare atlandı.")
    else:
        await _gpu_lock.acquire()
    try:
        return await _run("analyze_images", [img])
    finally:
        _gpu_lock.release()

"""Bağımsız VLM servisi.

Tek sorumluluğu: görüntü/video al -> seçili modelle analiz et -> şemaya uygun JSON dön.
Backend bu servise HTTP ile bağlanır; servis ayrı makinede (GPU sunucusu) çalışabilir.

Çalıştırma:  uvicorn vlm_service.app.main:app --port 8001
"""
import asyncio
import logging
import time

from fastapi import FastAPI, File, Form, HTTPException, UploadFile, WebSocket

from .config import settings
from .image_utils import process_image_sync
from .live import handle_live_websocket
from .providers.registry import build_provider
from .schema import AnalysisResult

logging.basicConfig(level=settings.LOG_LEVEL, format="%(asctime)s %(levelname)s [%(name)s] %(message)s")
log = logging.getLogger("vlm")

app = FastAPI(title="YolGözü VLM Servisi", version="1.0")

_providers: dict = {}


def get_provider(name: str):
    if name not in _providers:
        _providers[name] = build_provider(name)
    return _providers[name]


async def _run(fn_name: str, *args) -> AnalysisResult:
    """Ana sağlayıcıyı dener; hata olursa yapılandırılmış yedeğe düşer."""
    chain = [settings.VLM_PROVIDER]
    fb = settings.VLM_FALLBACK_PROVIDER
    # mock gerçek analiz yapmaz; yalnızca ana sağlayıcı olarak (VLM_PROVIDER=mock) seçilebilir
    if fb and fb != settings.VLM_PROVIDER and fb != "mock":
        chain.append(fb)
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
def health():
    return {
        "status": "ok",
        "provider": settings.VLM_PROVIDER,
        "model": settings.VLM_MODEL,
        "live_model": settings.VLM_LIVE_MODEL,
        "fallback": (settings.VLM_FALLBACK_PROVIDER if settings.VLM_FALLBACK_PROVIDER != "mock" else None) or None,
        "gemini_key_count": len(settings.GEMINI_API_KEYS),
    }


@app.websocket("/v1/live")
async def live_stream(ws: WebSocket):
    await handle_live_websocket(ws)


@app.post("/v1/analyze", response_model=AnalysisResult)
async def analyze(file: UploadFile = File(...), kind: str = Form("image")):
    """kind: image | video"""
    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Boş dosya.")
    if kind == "video" or (file.content_type or "").startswith("video/"):
        return await _run("analyze_video", data, file.content_type or "video/mp4")
    try:
        img = await asyncio.to_thread(process_image_sync, data, settings.MAX_IMAGE_SIZE, settings.JPEG_QUALITY)
    except ValueError:
        raise HTTPException(status_code=415, detail="Desteklenmeyen görüntü formatı.")
    return await _run("analyze_images", [img])

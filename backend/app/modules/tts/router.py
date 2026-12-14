"""Edge-TTS (Microsoft Neural) Türkçe kadın sesi (tr-TR-EmelNeural) uç noktası."""
import logging
import os
from collections import OrderedDict

import edge_tts
from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel

log = logging.getLogger("tts")
router = APIRouter(prefix="/api/tts", tags=["tts"])

VOICE = os.getenv("TTS_VOICE", "tr-TR-EmelNeural")
_CACHE: "OrderedDict[tuple[str, str], bytes]" = OrderedDict()
_CACHE_MAX = 100


class TTSPayload(BaseModel):
    text: str
    rate: str = "+0%"


async def synthesize_mp3(text: str, rate: str = "+0%") -> bytes:
    clean = text.strip().replace(" m.", " metre.").replace(" cm.", " santimetre.")
    if not clean:
        raise HTTPException(400, "Metin boş olamaz.")
    key = (clean, rate)
    if key in _CACHE:
        _CACHE.move_to_end(key)
        return _CACHE[key]

    chunks = []
    try:
        comm = edge_tts.Communicate(clean, VOICE, rate=rate)
        async for chunk in comm.stream():
            if chunk["type"] == "audio":
                chunks.append(chunk["data"])
    except Exception as e:
        log.warning("Edge-TTS hatası: %s", e)
        raise HTTPException(502, f"Ses üretilemedi: {e}")

    audio = b"".join(chunks)
    if not audio:
        raise HTTPException(502, "Boş ses çıktısı.")

    _CACHE[key] = audio
    if len(_CACHE) > _CACHE_MAX:
        _CACHE.popitem(last=False)
    return audio


@router.get("")
@router.get("/voice.mp3")
async def tts_get(text: str = Query(..., min_length=1, max_length=600), rate: str = Query("+0%")):
    audio = await synthesize_mp3(text, rate)
    return Response(
        content=audio,
        media_type="audio/mpeg",
        headers={
            "Content-Length": str(len(audio)),
            "Accept-Ranges": "bytes",
            "Cache-Control": "public, max-age=3600",
        },
    )


@router.post("")
async def tts_post(body: TTSPayload):
    audio = await synthesize_mp3(body.text[:600], body.rate)
    return Response(content=audio, media_type="audio/mpeg")

"""Gemini Live API (WebSocket) oturum yöneticisi.

Mobil istemciden gelen JPEG karelerini açık bir Gemini Live oturumuna gönderir;
modelin ürettiği kısa Türkçe uyarıları (output_audio_transcription / text) ve
`report_hazard` function call (tool) çıktılarını yapılandırılmış JSON olarak geri akıtır.
"""
import asyncio
import base64
import logging
import time
from typing import Any, Dict, List, get_args

from fastapi import WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from .config import settings
from .image_utils import process_image_sync
from .providers.mock import MockProvider
from .providers.registry import build_provider
from .schema import Direction, Hazard, HazardType, Severity

_SEV_ORDER = {"low": 0, "medium": 1, "high": 2, "critical": 3}
_VALID_TYPES = set(get_args(HazardType))
_VALID_SEVS = set(get_args(Severity))
_VALID_DIRS = set(get_args(Direction))

log = logging.getLogger("vlm.live")

_live_key_idx = 0

_DYNAMIC_TYPES = {
    "construction",
    "pothole",
    "ice",
    "blocked_sidewalk",
    "flood",
    "snow_pile",
    "open_manhole",
    "tactile_broken",
    "fallen_hazard",
}

LIVE_SYSTEM_PROMPT = """CRITICAL: Speak ONLY Turkish. Max 3-6 words. NEVER say meter numbers (no "1 metre", "1.5 metre", "2 metre", "5 metre").

Sen görme engelli yaya için net ve kısa konuşan güvenlik asistanısın.
Kurallar:
1. Yalnızca 3-6 kelimelik doğal, kısa Türkçe uyarı ver. Metre sayısı SÖYLEME; sadece konum ("hemen önde", "ileride", "solda", "sağda") ve eylem söyle:
   - "İleride merdiven var, dikkatli ol."
   - "Hemen önde merdiven var, dur!"
   - "Solda yol çalışması var, sağdan geç."
   - "Önde buzlanma var, yavaşla."
   - "Önde açık rögar var, dur!"
   - "Önde masa var, sağdan geç."
   - "Yol açık."
2. Yakınlık ayrımı:
   - Engel kadrajın en alt kenarına dayalıysa (1-2 adım) "Hemen önde" de.
   - Arada zemin/koridor görünüyorsa "İleride" de.
3. SADECE şu 9 dinamik yol riskinden biri varsa `report_hazard` çağır:
   construction, pothole, ice, blocked_sidewalk, flood, snow_pile, open_manhole, tactile_broken, fallen_hazard.
   Masa, sandalye, duvar, kapı, insan, normal merdiven için `report_hazard` ÇAĞIRMA.
4. Kesinlikle İngilizce konuşma, metre söyleme ve 6 kelimeyi geçme."""

REPORT_HAZARD_DECL = types.FunctionDeclaration(
    name="report_hazard",
    description="Yalnızca haritaya işlenecek dinamik/günlük yol risklerini bildirir. Masa, sandalye, insan, normal duvar/kapı için çağırma.",
    parameters=types.Schema(
        type=types.Type.OBJECT,
        properties={
            "type": types.Schema(
                type=types.Type.STRING,
                description="construction | pothole | ice | blocked_sidewalk | flood | snow_pile | open_manhole | tactile_broken | fallen_hazard",
            ),
            "label": types.Schema(type=types.Type.STRING, description="Kısa Türkçe risk adı (örn. 'Yol çalışması', 'Buzlu kaldırım', 'Açık rögar', 'Kaldırım işgali')"),
            "severity": types.Schema(type=types.Type.STRING, description="medium | high | critical"),
            "direction": types.Schema(
                type=types.Type.STRING,
                description="front | front_left | front_right | left | right | unknown",
            ),
            "distance_m": types.Schema(type=types.Type.NUMBER, description="Tahmini mesafe (metre)"),
            "confidence": types.Schema(type=types.Type.NUMBER, description="0.0 ile 1.0 arası güven skoru"),
            "advice": types.Schema(type=types.Type.STRING, description="Kısa Türkçe davranış önerisi"),
        },
        required=["type", "label", "severity", "direction"],
    ),
)


def _safe_choice(valid: set, value: Any, default: str) -> str:
    s = str(value or "").strip().lower()
    return s if s in valid else default


def _build_hazard(args: Dict[str, Any]) -> dict:
    h = Hazard(
        type=_safe_choice(_VALID_TYPES, args.get("type"), "other"),  # type: ignore[arg-type]
        label=str(args.get("label") or "Engel")[:80],
        severity=_safe_choice(_VALID_SEVS, args.get("severity"), "medium"),  # type: ignore[arg-type]
        direction=_safe_choice(_VALID_DIRS, args.get("direction"), "front"),  # type: ignore[arg-type]
        distance_m=float(args["distance_m"]) if args.get("distance_m") is not None else None,
        confidence=max(0.0, min(1.0, float(args.get("confidence", 0.8)))),
        advice=str(args.get("advice") or "")[:140],
    )
    return h.model_dump()


def _max_severity(hazards: List[dict]) -> str:
    if not hazards:
        return "low"
    return max((h["severity"] for h in hazards), key=lambda s: _SEV_ORDER.get(s, 0))


async def _run_snapshot_live(ws: WebSocket, provider, model_label: str) -> None:
    """Live WebSocket protokolünü kare kare analizle sürdürür.

    Gemini Live kullanılamadığında gelen her kare, tek fotoğraf analizinin
    kullandığı sağlayıcıya gönderilir. Mock yalnızca VLM_PROVIDER=mock iken kullanılır.
    """
    await ws.send_json({"type": "ready", "provider": provider.name, "model": model_label})
    try:
        while True:
            msg = await ws.receive_json()
            if msg.get("type") != "frame":
                continue
            t0 = time.perf_counter()
            try:
                raw = base64.b64decode(msg.get("data", ""))
                img = await asyncio.to_thread(process_image_sync, raw, settings.MAX_IMAGE_SIZE, settings.JPEG_QUALITY)
                res = await provider.analyze_images([img])
            except WebSocketDisconnect:
                raise
            except Exception as e:  # tek karedeki hata oturumu kapatmasın
                log.warning("Canlı kare analizi başarısız (%s): %s", provider.name, e)
                await ws.send_json({"type": "error", "detail": "Bu kare analiz edilemedi, tekrar deneniyor."})
                continue
            res.latency_ms = int((time.perf_counter() - t0) * 1000)
            await ws.send_json({"type": "analysis", "analysis": res.model_dump()})
    except WebSocketDisconnect:
        pass


async def handle_live_websocket(ws: WebSocket) -> None:
    """FastAPI WebSocket uç noktası (/v1/live): istemci <-> Gemini Live oturumu."""
    global _live_key_idx
    await ws.accept()

    if settings.VLM_PROVIDER == "mock":
        await _run_snapshot_live(ws, MockProvider("mock-live"), "mock-live")
        return
    if not settings.GEMINI_API_KEYS:
        await ws.send_json({"type": "error", "detail": "Sunucuda Gemini API anahtarı tanımlı değil."})
        await ws.close()
        return

    keys = settings.GEMINI_API_KEYS
    preferred = settings.VLM_LIVE_MODEL
    candidate_models = [preferred]
    for fallback_m in ("gemini-4-live", "gemini-3.1-flash-live-preview", "gemini-2.5-flash-native-audio-latest"):
        if fallback_m not in candidate_models:
            candidate_models.append(fallback_m)

    start_idx = _live_key_idx % len(keys)
    _live_key_idx = (_live_key_idx + 1) % len(keys)

    config = types.LiveConnectConfig(
        response_modalities=["AUDIO"],
        output_audio_transcription=types.AudioTranscriptionConfig(),
        temperature=0.1,
        max_output_tokens=60,
        system_instruction=types.Content(
            role="user", parts=[types.Part.from_text(text=LIVE_SYSTEM_PROMPT)]
        ),
        tools=[types.Tool(function_declarations=[REPORT_HAZARD_DECL])],
    )

    last_err = None
    for model in candidate_models:
        for offset in range(len(keys)):
            key_idx = (start_idx + offset) % len(keys)
            client = genai.Client(api_key=keys[key_idx])
            try:
                async with client.aio.live.connect(model=model, config=config) as session:
                    log.info("Gemini Live oturumu açıldı (anahtar #%d/%d, model=%s)", key_idx + 1, len(keys), model)
                    await ws.send_json({
                        "type": "ready",
                        "provider": "gemini-live",
                        "model": model,
                        "key_index": key_idx + 1,
                    })

                    state: Dict[str, Any] = {"frame_ts": time.perf_counter(), "in_flight": False}

                    async def client_to_gemini():
                        while True:
                            msg = await ws.receive_json()
                            mtype = msg.get("type")
                            if mtype == "frame" and msg.get("data"):
                                # Önceki yanıt bitmeden modeli yeni karelerle boğma (gecikmeyi düşürür)
                                now = time.perf_counter()
                                if state["in_flight"] and (now - state["frame_ts"]) < 6.0:
                                    continue
                                raw = base64.b64decode(msg["data"])
                                jpg = await asyncio.to_thread(process_image_sync, raw, (384, 384), 50)
                                state["frame_ts"] = now
                                state["in_flight"] = True
                                await session.send_client_content(
                                    turns=types.Content(
                                        role="user",
                                        parts=[
                                            types.Part.from_bytes(data=jpg, mime_type="image/jpeg"),
                                            types.Part.from_text(
                                                text="Sadece Türkçe, metre söylemeden en fazla 5 kelime."
                                            ),
                                        ],
                                    ),
                                    turn_complete=True,
                                )
                            elif mtype == "prompt" and msg.get("text"):
                                state["frame_ts"] = time.perf_counter()
                                state["in_flight"] = True
                                await session.send_client_content(
                                    turns=types.Content(
                                        role="user",
                                        parts=[types.Part.from_text(text=str(msg["text"]))],
                                    ),
                                    turn_complete=True,
                                )

                    async def gemini_to_client():
                        transcript_parts: List[str] = []
                        fallback_text_parts: List[str] = []
                        turn_hazards: List[dict] = []
                        while True:
                            async for response in session.receive():
                                # 1. Function Calling (report_hazard)
                                if response.tool_call and response.tool_call.function_calls:
                                    fn_responses = []
                                    for fc in response.tool_call.function_calls:
                                        if fc.name == "report_hazard":
                                            hazard = _build_hazard(fc.args or {})
                                            if hazard["type"] in _DYNAMIC_TYPES:
                                                turn_hazards.append(hazard)
                                            fn_responses.append(
                                                types.FunctionResponse(
                                                    id=fc.id,
                                                    name=fc.name,
                                                    response={"status": "recorded"},
                                                )
                                            )
                                    if fn_responses:
                                        await session.send_tool_response(function_responses=fn_responses)

                                # 2. Ses Transkripti (öncelikli) ve düşünme (thought) dışındaki metin
                                sc = response.server_content
                                if sc:
                                    if sc.output_transcription and sc.output_transcription.text:
                                        transcript_parts.append(sc.output_transcription.text)
                                    if sc.model_turn and sc.model_turn.parts:
                                        for p in sc.model_turn.parts:
                                            if p.text and not getattr(p, "thought", False):
                                                fallback_text_parts.append(p.text)

                                    if sc.turn_complete:
                                        state["in_flight"] = False
                                        speech = "".join(transcript_parts).strip() or "".join(fallback_text_parts).strip()
                                        if not speech and turn_hazards:
                                            first = turn_hazards[0]
                                            speech = f"Dikkat! {first['label']}. {first.get('advice', '')}".strip()
                                        if speech or turn_hazards:
                                            latency_ms = int((time.perf_counter() - state["frame_ts"]) * 1000)
                                            log.info("Live yanıt (%s, %dms, hazards=%d): %s", model, latency_ms, len(turn_hazards), speech[:80])
                                            analysis = {
                                                "summary": speech,
                                                "hazards": turn_hazards,
                                                "speech": speech or "Önünüz açık.",
                                                "max_severity": _max_severity(turn_hazards),
                                                "provider": "gemini-live",
                                                "model": model,
                                                "latency_ms": latency_ms,
                                                "frames_analyzed": 1,
                                            }
                                            await ws.send_json({"type": "analysis", "analysis": analysis})
                                        transcript_parts = []
                                        fallback_text_parts = []
                                        turn_hazards = []

                    t1 = asyncio.create_task(client_to_gemini())
                    t2 = asyncio.create_task(gemini_to_client())
                    done, pending = await asyncio.wait([t1, t2], return_when=asyncio.FIRST_COMPLETED)
                    for task in pending:
                        task.cancel()
                    for task in done:
                        exc = task.exception()
                        if exc and not isinstance(exc, WebSocketDisconnect):
                            log.warning("Gemini Live akış sonlandı (%s): %s", model, exc)
                            raise exc
                    return
            except WebSocketDisconnect:
                log.info("Live istemcisi ayrıldı.")
                return
            except Exception as e:
                last_err = e
                log.warning("Gemini Live (%s) anahtar #%d/%d başarısız: %s", model, key_idx + 1, len(keys), e)

    log.error("Gemini Live tüm anahtarlarda başarısız: %s", last_err)
    # Sahte veriye düşmek yerine gerçek modelle kare kare analize geç
    try:
        provider = build_provider(settings.VLM_PROVIDER)
    except Exception as e:
        await ws.send_json({"type": "error", "detail": f"Canlı analiz başlatılamadı: {e}"})
        await ws.close()
        return
    await ws.send_json({"type": "warning", "detail": "Canlı mod: her kare ayrı ayrı analiz ediliyor."})
    await _run_snapshot_live(ws, provider, settings.VLM_MODEL)

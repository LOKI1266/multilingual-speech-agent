from contextlib import asynccontextmanager
from typing import Optional

from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Response, UploadFile, WebSocket
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from backend.config import BASE_DIR, settings
from backend.database import (
    create_record,
    delete_record,
    get_record,
    init_db,
    list_records,
    update_record,
)
from backend.schemas import (
    TranscriptionCreate,
    TranscriptionListResponse,
    TranscriptionRead,
    TranscriptionUpdate,
    TTSRequest,
)
from backend.stt_service import (
    stream_gemini_live_websocket,
    stream_whisper_websocket,
    whisper_service,
)
from backend.tts_service import tts_service

FRONTEND_DIST = BASE_DIR / "frontend" / "dist"


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _auto_title(text: str) -> str:
    words = text.strip().split()
    if not words:
        return "Untitled Transcription"
    snippet = " ".join(words[:7])
    return snippet if len(words) <= 7 else f"{snippet}..."


@app.get("/api/health")
def health_check() -> dict:
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "whisper": whisper_service.status,
        "tts": {
            "kokoro_cached": tts_service.kokoro_ready,
            "edge_tts_available": True,
        },
        "gemini_server_key_configured": bool(settings.GEMINI_API_KEY),
        "gemini_models": [settings.GEMINI_LIVE_MODEL, settings.GEMINI_TRANSCRIBE_MODEL],
    }


@app.post("/api/models/warmup")
async def warmup_whisper() -> dict:
    """Preload the self-hosted open-source Whisper model into memory."""
    import asyncio

    await asyncio.to_thread(whisper_service.get_model)
    return {"status": "ready", "whisper": whisper_service.status}


# ---------------------------------------------------------------------------
# Transcription History CRUD API
# ---------------------------------------------------------------------------


@app.post("/api/transcriptions", response_model=TranscriptionRead, status_code=201)
def create_transcription(payload: TranscriptionCreate) -> dict:
    clean_text = payload.text.strip()
    if not clean_text:
        raise HTTPException(status_code=422, detail="Transcription text cannot be empty.")

    return create_record(
        {
            "title": (payload.title or "").strip() or _auto_title(clean_text),
            "text": clean_text,
            "language_mode": payload.language_mode,
            "detected_language": payload.detected_language,
            "stt_engine": payload.stt_engine,
            "duration_seconds": payload.duration_seconds,
            "word_count": len(clean_text.split()),
            "tags": payload.tags.strip(),
            "is_pinned": payload.is_pinned,
        }
    )


@app.get("/api/transcriptions", response_model=TranscriptionListResponse)
def list_transcriptions(
    q: Optional[str] = Query(default=None, description="Search in title, text, or tags"),
    engine: Optional[str] = Query(default=None),
    language: Optional[str] = Query(default=None),
    pinned_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict:
    return list_records(
        q=q,
        engine=engine,
        language=language,
        pinned_only=pinned_only,
        limit=limit,
        offset=offset,
    )


@app.get("/api/transcriptions/{transcription_id}", response_model=TranscriptionRead)
def get_transcription(transcription_id: int) -> dict:
    record = get_record(transcription_id)
    if not record:
        raise HTTPException(status_code=404, detail="Transcription not found.")
    return record


@app.patch("/api/transcriptions/{transcription_id}", response_model=TranscriptionRead)
def update_transcription(transcription_id: int, payload: TranscriptionUpdate) -> dict:
    existing = get_record(transcription_id)
    if not existing:
        raise HTTPException(status_code=404, detail="Transcription not found.")

    updates: dict = {}
    if payload.title is not None:
        updates["title"] = payload.title.strip() or _auto_title(payload.text or existing["text"])
    if payload.text is not None:
        clean_text = payload.text.strip()
        if not clean_text:
            raise HTTPException(status_code=422, detail="Transcription text cannot be empty.")
        updates["text"] = clean_text
        updates["word_count"] = len(clean_text.split())
    if payload.language_mode is not None:
        updates["language_mode"] = payload.language_mode
    if payload.detected_language is not None:
        updates["detected_language"] = payload.detected_language
    if payload.tags is not None:
        updates["tags"] = payload.tags.strip()
    if payload.is_pinned is not None:
        updates["is_pinned"] = payload.is_pinned

    updated = update_record(transcription_id, updates)
    if not updated:
        raise HTTPException(status_code=404, detail="Transcription not found.")
    return updated


@app.delete("/api/transcriptions/{transcription_id}")
def delete_transcription(transcription_id: int) -> dict:
    if not delete_record(transcription_id):
        raise HTTPException(status_code=404, detail="Transcription not found.")
    return {"deleted": True, "id": transcription_id}


# ---------------------------------------------------------------------------
# Batch Audio File Transcription (Self-Hosted Whisper)
# ---------------------------------------------------------------------------


@app.post("/api/transcribe-file")
async def transcribe_uploaded_audio(
    file: UploadFile = File(...),
    language_mode: str = Form("hinglish"),
) -> dict:
    import asyncio

    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded audio file is empty.")
    result = await asyncio.to_thread(whisper_service.transcribe_file_bytes, raw, language_mode)
    return {"engine": result.get("backend", "whisper"), **result}


# ---------------------------------------------------------------------------
# Open-Source Text-to-Speech (TTS) Endpoint
# ---------------------------------------------------------------------------


@app.post("/api/tts")
async def text_to_speech(payload: TTSRequest) -> Response:
    try:
        audio_bytes, mime_type, engine_used = await tts_service.synthesize(
            text=payload.text,
            engine=payload.engine,
            voice=payload.voice,
            lang=payload.lang,
            speed=payload.speed,
        )
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"TTS synthesis failed: {exc}") from exc

    return Response(
        content=audio_bytes,
        media_type=mime_type,
        headers={
            "X-TTS-Engine": engine_used,
            "Content-Disposition": 'inline; filename="speech.wav"'
            if mime_type == "audio/wav"
            else 'inline; filename="speech.mp3"',
        },
    )


# ---------------------------------------------------------------------------
# Real-Time Streaming Speech-to-Text WebSockets
# ---------------------------------------------------------------------------


@app.websocket("/ws/transcribe")
async def ws_transcribe(
    websocket: WebSocket,
    engine: str = Query(default="faster-whisper"),
    language_mode: str = Query(default="hinglish"),
    gemini_key: Optional[str] = Query(default=None),
) -> None:
    await websocket.accept()
    if engine in ("gemini-3.8-live", "gemini-transcribe-live-1"):
        await stream_gemini_live_websocket(
            websocket=websocket,
            api_key=gemini_key,
            model_id=engine,
            language_mode=language_mode,
        )
    else:
        await stream_whisper_websocket(websocket=websocket, language_mode=language_mode)


# ---------------------------------------------------------------------------
# Static Frontend Serving (Single-Origin Production Build)
# ---------------------------------------------------------------------------

if FRONTEND_DIST.exists():
    assets_dir = FRONTEND_DIST / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("ws/"):
            raise HTTPException(status_code=404, detail="Endpoint not found.")
        candidate = FRONTEND_DIST / full_path
        if full_path and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(FRONTEND_DIST / "index.html")

import asyncio
import io
import json
import os
import re
import threading
import time
import wave
from typing import Any, Optional

import numpy as np
from fastapi import WebSocket, WebSocketDisconnect
from google import genai
from google.genai import types

from backend.config import settings

DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")
LATIN_RE = re.compile(r"[A-Za-z]")

HINGLISH_INITIAL_PROMPT = (
    "नमस्ते, आज हम Hindi और English mix में बात कर रहे हैं। "
    "Hello everyone, let's test real-time multilingual transcription. "
    "मेरा नाम Rahul है और today I am building a speech to text application."
)


def detect_script_label(text: str, model_lang: Optional[str] = None) -> str:
    """Return a friendly language label such as 'hi+en' when mixed scripts are present."""
    has_hi = bool(DEVANAGARI_RE.search(text))
    has_en = bool(LATIN_RE.search(text))
    if has_hi and has_en:
        return "hi+en (Hinglish)"
    if has_hi:
        return "hi"
    if has_en and model_lang == "hi":
        return "hi+en (Hinglish)"
    return model_lang or ("en" if has_en else "auto")


class WhisperService:
    """
    Thread-safe lazy singleton for self-hosted open-source Whisper STT.
    Uses Faster-Whisper when supported by the host OS, and automatically
    falls back to ONNX Runtime Whisper (`onnx-asr`) when CTranslate2 is unavailable.
    """

    def __init__(self) -> None:
        self._backend: Optional[str] = None  # "faster-whisper" | "onnx-asr"
        self._model: Any = None
        self._lock = threading.Lock()
        self._loading = False
        self._load_error: Optional[str] = None

    @property
    def is_loaded(self) -> bool:
        return self._model is not None

    @property
    def status(self) -> dict[str, Any]:
        return {
            "backend": self._backend or "auto (faster-whisper / onnx-asr)",
            "model": settings.WHISPER_MODEL,
            "device": settings.WHISPER_DEVICE,
            "loaded": self._model is not None,
            "loading": self._loading,
            "error": self._load_error,
        }

    def get_model(self) -> tuple[str, Any]:
        if self._model is not None and self._backend is not None:
            return self._backend, self._model

        with self._lock:
            if self._model is not None and self._backend is not None:
                return self._backend, self._model

            self._loading = True
            self._load_error = None
            preferred = os.getenv("STT_BACKEND", "auto").lower()

            try:
                if preferred in ("auto", "faster-whisper"):
                    try:
                        from faster_whisper import WhisperModel

                        self._model = WhisperModel(
                            settings.WHISPER_MODEL,
                            device=settings.WHISPER_DEVICE,
                            compute_type=settings.WHISPER_COMPUTE_TYPE,
                            download_root=str(settings.MODEL_CACHE_DIR),
                        )
                        self._backend = "faster-whisper"
                        return self._backend, self._model
                    except Exception as fw_exc:
                        if preferred == "faster-whisper":
                            raise fw_exc
                        # Fall through to pure ONNX Runtime Whisper
                import onnx_asr

                onnx_model_name = "whisper-base"
                self._model = onnx_asr.load_model(
                    onnx_model_name,
                    quantization="int8",
                )
                self._backend = "onnx-asr"
                return self._backend, self._model
            except Exception as exc:
                self._load_error = str(exc)
                raise
            finally:
                self._loading = False

    def transcribe_pcm(
        self,
        audio_float32: np.ndarray,
        language_mode: str = "hinglish",
        beam_size: int = 2,
    ) -> dict[str, Any]:
        """Transcribe a 16kHz float32 mono numpy array."""
        if audio_float32.size < 1600:  # < 100ms
            return {"text": "", "language": "auto"}

        backend, model = self.get_model()

        language: Optional[str] = None
        initial_prompt: Optional[str] = None
        if language_mode == "hi":
            language = "hi"
        elif language_mode == "en":
            language = "en"
        elif language_mode == "hinglish":
            language = None
            initial_prompt = HINGLISH_INITIAL_PROMPT
        else:
            language = None

        if backend == "faster-whisper":
            segments, info = model.transcribe(
                audio_float32,
                language=language,
                task="transcribe",
                beam_size=beam_size,
                vad_filter=True,
                vad_parameters={"min_silence_duration_ms": 350, "speech_pad_ms": 150},
                initial_prompt=initial_prompt,
                condition_on_previous_text=False,
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
            detected = detect_script_label(text, getattr(info, "language", None))
            return {
                "text": text,
                "language": detected,
                "backend": backend,
            }

        # ONNX Runtime Whisper (`onnx-asr`)
        raw_res = model.recognize(audio_float32, sample_rate=16000, language=language)
        text = str(raw_res).strip() if raw_res else ""
        return {
            "text": text,
            "language": detect_script_label(text, language),
            "backend": backend,
        }

    def transcribe_file_bytes(
        self,
        file_bytes: bytes,
        language_mode: str = "hinglish",
    ) -> dict[str, Any]:
        """Transcribe an uploaded WAV/audio file using the active self-hosted Whisper backend."""
        backend, model = self.get_model()
        language: Optional[str] = "hi" if language_mode == "hi" else ("en" if language_mode == "en" else None)

        if backend == "faster-whisper":
            initial_prompt = HINGLISH_INITIAL_PROMPT if language_mode == "hinglish" else None
            segments, info = model.transcribe(
                io.BytesIO(file_bytes),
                language=language,
                task="transcribe",
                beam_size=5,
                vad_filter=True,
                initial_prompt=initial_prompt,
            )
            text = " ".join(seg.text.strip() for seg in segments if seg.text.strip()).strip()
            return {
                "text": text,
                "language": detect_script_label(text, getattr(info, "language", None)),
                "duration_seconds": round(float(getattr(info, "duration", 0.0)), 2),
                "backend": backend,
            }

        # Decode WAV/PCM via soundfile for onnx-asr
        import soundfile as sf

        audio, sr = sf.read(io.BytesIO(file_bytes), dtype="float32")
        if audio.ndim > 1:
            audio = np.mean(audio, axis=1)
        if sr != 16000:
            # Simple linear resample to 16kHz
            duration = len(audio) / sr
            target_len = max(1, int(duration * 16000))
            audio = np.interp(
                np.linspace(0, len(audio) - 1, target_len),
                np.arange(len(audio)),
                audio,
            ).astype(np.float32)

        res = self.transcribe_pcm(audio, language_mode=language_mode)
        return {
            "text": res["text"],
            "language": res["language"],
            "duration_seconds": round(len(audio) / 16000.0, 2),
            "backend": backend,
        }


whisper_service = WhisperService()


async def stream_whisper_websocket(
    websocket: WebSocket,
    language_mode: str = "hinglish",
) -> None:
    """
    Real-time streaming transcription over WebSocket using self-hosted open-source Whisper.
    Receives 16kHz mono Int16 PCM frames and emits interim + final JSON events.
    """
    await websocket.send_json(
        {
            "type": "status",
            "engine": "whisper",
            "message": "Loading self-hosted open-source Whisper model...",
        }
    )

    try:
        backend, _ = await asyncio.to_thread(whisper_service.get_model)
    except Exception as exc:
        await websocket.send_json({"type": "error", "message": f"Whisper model load failed: {exc}"})
        return

    await websocket.send_json(
        {
            "type": "ready",
            "engine": backend,
            "model": settings.WHISPER_MODEL if backend == "faster-whisper" else "whisper-base (ONNX)",
            "message": f"Self-hosted {backend} ready — speak in Hindi, English, or Hinglish!",
        }
    )

    sample_rate = 16000
    speech_threshold = 0.012
    silence_commit_sec = 1.15
    interim_interval_sec = 1.1
    max_segment_sec = 18.0

    buffer = np.zeros(0, dtype=np.float32)
    has_speech = False
    last_speech_ts = time.monotonic()
    last_interim_ts = 0.0
    transcribing = False
    current_lang_mode = language_mode

    async def flush_final(reason: str = "pause") -> None:
        nonlocal buffer, has_speech, last_interim_ts
        if buffer.size < 3200 or not has_speech:
            buffer = np.zeros(0, dtype=np.float32)
            has_speech = False
            return

        segment = buffer.copy()
        duration = round(segment.size / sample_rate, 2)
        buffer = np.zeros(0, dtype=np.float32)
        has_speech = False
        last_interim_ts = 0.0

        result = await asyncio.to_thread(
            whisper_service.transcribe_pcm, segment, current_lang_mode, 3
        )
        if result["text"]:
            await websocket.send_json(
                {
                    "type": "final",
                    "text": result["text"],
                    "language": result["language"],
                    "duration": duration,
                    "reason": reason,
                    "engine": result.get("backend", backend),
                }
            )
        else:
            await websocket.send_json({"type": "interim", "text": "", "language": "auto"})

    try:
        while True:
            message = await websocket.receive()
            if message["type"] == "websocket.disconnect":
                break

            if message.get("text") is not None:
                try:
                    cmd = json.loads(message["text"])
                except json.JSONDecodeError:
                    continue
                action = cmd.get("action")
                if "language_mode" in cmd:
                    current_lang_mode = cmd["language_mode"]
                if action in ("commit", "stop"):
                    await flush_final(reason=action)
                    if action == "stop":
                        await websocket.send_json({"type": "stopped"})
                continue

            raw_bytes = message.get("bytes")
            if not raw_bytes:
                continue

            pcm16 = np.frombuffer(raw_bytes, dtype=np.int16)
            if pcm16.size == 0:
                continue
            chunk = pcm16.astype(np.float32) / 32768.0
            rms = float(np.sqrt(np.mean(chunk * chunk)))

            now = time.monotonic()
            if rms >= speech_threshold:
                has_speech = True
                last_speech_ts = now

            if has_speech:
                buffer = np.concatenate([buffer, chunk])

            buf_seconds = buffer.size / sample_rate
            silence_elapsed = now - last_speech_ts

            if has_speech and (
                (silence_elapsed >= silence_commit_sec and buf_seconds >= 0.45)
                or buf_seconds >= max_segment_sec
            ):
                await flush_final(
                    reason="vad_pause" if silence_elapsed >= silence_commit_sec else "max_len"
                )
            elif (
                has_speech
                and not transcribing
                and buf_seconds >= 0.6
                and (now - last_interim_ts) >= interim_interval_sec
            ):
                transcribing = True
                last_interim_ts = now
                snapshot = buffer.copy()
                try:
                    interim = await asyncio.to_thread(
                        whisper_service.transcribe_pcm, snapshot, current_lang_mode, 1
                    )
                    if interim["text"]:
                        await websocket.send_json(
                            {
                                "type": "interim",
                                "text": interim["text"],
                                "language": interim["language"],
                                "engine": interim.get("backend", backend),
                            }
                        )
                finally:
                    transcribing = False

    except WebSocketDisconnect:
        pass
    except Exception as exc:
        try:
            await websocket.send_json({"type": "error", "message": str(exc)})
        except Exception:
            pass


async def stream_gemini_live_websocket(
    websocket: WebSocket,
    api_key: Optional[str],
    model_id: str,
    language_mode: str = "hinglish",
) -> None:
    """
    Real-time transcription proxy using Google Gemini Live API
    (`gemini-3.8-live` or `gemini-transcribe-live-1`).
    """
    resolved_key = (api_key or settings.GEMINI_API_KEY or "").strip()
    if not resolved_key:
        await websocket.send_json(
            {
                "type": "error",
                "message": "Missing Gemini API key. Add your free Google AI Studio key in Settings or .env (GEMINI_API_KEY).",
            }
        )
        return

    client = genai.Client(api_key=resolved_key)
    is_dedicated_transcribe = "transcribe" in model_id

    lang_hint = (
        "The user speaks Hindi, English, or a mixed Hinglish sentence. "
        "Transcribe accurately preserving Hindi in Devanagari and English words as spoken."
    )
    if language_mode == "hi":
        lang_hint = "The user speaks Hindi. Transcribe accurately in Hindi (Devanagari)."
    elif language_mode == "en":
        lang_hint = "The user speaks English. Transcribe accurately in English."

    if is_dedicated_transcribe:
        config = types.LiveConnectConfig(
            response_modalities=[types.Modality.TEXT],
            input_audio_transcription=types.AudioTranscriptionConfig(),
        )
    else:
        config = types.LiveConnectConfig(
            response_modalities=[types.Modality.AUDIO],
            input_audio_transcription=types.AudioTranscriptionConfig(),
            output_audio_transcription=types.AudioTranscriptionConfig(),
            system_instruction=types.Content(
                parts=[
                    types.Part.from_text(
                        text=(
                            f"You are a silent real-time multilingual transcription assistant. {lang_hint} "
                            "Listen silently and do not chat unless asked."
                        )
                    )
                ]
            ),
        )

    await websocket.send_json(
        {
            "type": "status",
            "engine": model_id,
            "message": f"Connecting to Gemini Live ({model_id})...",
        }
    )

    try:
        async with client.aio.live.connect(model=model_id, config=config) as session:
            await websocket.send_json(
                {
                    "type": "ready",
                    "engine": model_id,
                    "model": model_id,
                    "message": f"Connected to {model_id} — speak in Hindi, English, or Hinglish!",
                }
            )

            stop_event = asyncio.Event()

            async def upstream() -> None:
                try:
                    while not stop_event.is_set():
                        msg = await websocket.receive()
                        if msg["type"] == "websocket.disconnect":
                            stop_event.set()
                            break
                        if msg.get("text") is not None:
                            try:
                                payload = json.loads(msg["text"])
                                if payload.get("action") == "stop":
                                    stop_event.set()
                                    await websocket.send_json({"type": "stopped"})
                                    break
                            except json.JSONDecodeError:
                                pass
                            continue
                        raw = msg.get("bytes")
                        if raw:
                            await session.send_realtime_input(
                                audio=types.Blob(mime_type="audio/pcm;rate=16000", data=raw)
                            )
                except WebSocketDisconnect:
                    stop_event.set()

            async def downstream() -> None:
                try:
                    async for response in session.receive():
                        if stop_event.is_set():
                            break
                        sc = response.server_content
                        if sc is None:
                            continue

                        interim_tx = getattr(sc, "interim_input_transcription", None)
                        if interim_tx and getattr(interim_tx, "text", None):
                            text = interim_tx.text
                            await websocket.send_json(
                                {
                                    "type": "interim",
                                    "text": text,
                                    "language": detect_script_label(text),
                                    "engine": model_id,
                                }
                            )

                        input_tx = getattr(sc, "input_transcription", None)
                        if input_tx and getattr(input_tx, "text", None):
                            final_text = input_tx.text.strip()
                            if final_text:
                                await websocket.send_json(
                                    {
                                        "type": "final",
                                        "text": final_text,
                                        "language": detect_script_label(final_text),
                                        "engine": model_id,
                                    }
                                )

                        if is_dedicated_transcribe and sc.model_turn and sc.model_turn.parts:
                            parts_text = "".join(
                                p.text for p in sc.model_turn.parts if getattr(p, "text", None)
                            ).strip()
                            if parts_text:
                                await websocket.send_json(
                                    {
                                        "type": "final" if sc.turn_complete else "interim",
                                        "text": parts_text,
                                        "language": detect_script_label(parts_text),
                                        "engine": model_id,
                                    }
                                )
                except Exception as exc:
                    if not stop_event.is_set():
                        await websocket.send_json(
                            {"type": "error", "message": f"Gemini stream error: {exc}"}
                        )

            await asyncio.gather(upstream(), downstream())

    except Exception as exc:
        try:
            await websocket.send_json(
                {
                    "type": "error",
                    "message": f"Gemini Live connection failed ({model_id}): {exc}",
                }
            )
        except Exception:
            pass

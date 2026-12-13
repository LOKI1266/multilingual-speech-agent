import asyncio
import io
import re
import threading
import urllib.request
from pathlib import Path
from typing import Optional

import edge_tts
import numpy as np
import soundfile as sf
from kokoro_onnx import Kokoro

from backend.config import settings

DEVANAGARI_RE = re.compile(r"[\u0900-\u097F]")


class TTSService:
    """
    Multilingual Text-to-Speech service:
    1. Primary: Self-hosted open-source Kokoro-82M (ONNX) supporting Hindi & English.
    2. Fallback: Edge-TTS neural voices (handles mixed Hindi+English Hinglish seamlessly).
    """

    def __init__(self) -> None:
        self._kokoro: Optional[Kokoro] = None
        self._lock = threading.Lock()
        self._model_path: Path = settings.MODEL_CACHE_DIR / "kokoro-v1.0.onnx"
        self._voices_path: Path = settings.MODEL_CACHE_DIR / "voices-v1.0.bin"

    @property
    def kokoro_ready(self) -> bool:
        return self._model_path.exists() and self._voices_path.exists()

    def _download_kokoro_assets(self) -> None:
        if not self._model_path.exists():
            urllib.request.urlretrieve(settings.KOKORO_MODEL_URL, self._model_path)
        if not self._voices_path.exists():
            urllib.request.urlretrieve(settings.KOKORO_VOICES_URL, self._voices_path)

    def _get_kokoro(self) -> Kokoro:
        if self._kokoro is not None:
            return self._kokoro
        with self._lock:
            if self._kokoro is not None:
                return self._kokoro
            self._download_kokoro_assets()
            self._kokoro = Kokoro(str(self._model_path), str(self._voices_path))
        return self._kokoro

    def _resolve_lang_and_voice(
        self, text: str, lang: str, voice: Optional[str], engine: str
    ) -> tuple[str, str]:
        is_hindi = lang == "hi" or (lang == "auto" and bool(DEVANAGARI_RE.search(text)))
        if engine == "kokoro":
            if is_hindi:
                return "hi", voice if voice and voice.startswith("h") else "hf_alpha"
            return "en-us", voice if voice and not voice.startswith("h") else "af_heart"
        # edge-tts voices
        if is_hindi:
            return "hi", voice if voice and "hi-IN" in voice else "hi-IN-SwaraNeural"
        return "en", voice if voice and "Neural" in voice else "en-IN-NeerjaNeural"

    def _synthesize_kokoro_sync(
        self, text: str, lang: str, voice: Optional[str], speed: float
    ) -> tuple[bytes, str, str]:
        kokoro = self._get_kokoro()
        k_lang, k_voice = self._resolve_lang_and_voice(text, lang, voice, "kokoro")
        samples, sample_rate = kokoro.create(text, voice=k_voice, speed=speed, lang=k_lang)
        buf = io.BytesIO()
        sf.write(buf, np.asarray(samples, dtype=np.float32), sample_rate, format="WAV")
        return buf.getvalue(), "audio/wav", f"kokoro-onnx ({k_voice})"

    async def _synthesize_edge_tts(
        self, text: str, lang: str, voice: Optional[str], speed: float
    ) -> tuple[bytes, str, str]:
        _, e_voice = self._resolve_lang_and_voice(text, lang, voice, "edge-tts")
        rate_pct = int(round((speed - 1.0) * 100))
        rate_str = f"{rate_pct:+d}%"
        communicate = edge_tts.Communicate(text, voice=e_voice, rate=rate_str)
        audio_chunks: list[bytes] = []
        async for chunk in communicate.stream():
            if chunk["type"] == "audio":
                audio_chunks.append(chunk["data"])
        return b"".join(audio_chunks), "audio/mpeg", f"edge-tts ({e_voice})"

    async def synthesize(
        self,
        text: str,
        engine: str = "auto",
        voice: Optional[str] = None,
        lang: str = "auto",
        speed: float = 1.0,
    ) -> tuple[bytes, str, str]:
        """Synthesize speech audio bytes, returning (bytes, mime_type, engine_label)."""
        clean_text = text.strip()
        if not clean_text:
            raise ValueError("Text for synthesis cannot be empty.")

        if engine == "kokoro":
            return await asyncio.to_thread(
                self._synthesize_kokoro_sync, clean_text, lang, voice, speed
            )

        if engine == "edge-tts":
            return await self._synthesize_edge_tts(clean_text, lang, voice, speed)

        # Auto mode: use self-hosted open-source Kokoro first; fall back to Edge-TTS if unavailable
        try:
            return await asyncio.to_thread(
                self._synthesize_kokoro_sync, clean_text, lang, voice, speed
            )
        except Exception:
            return await self._synthesize_edge_tts(clean_text, lang, voice, speed)


tts_service = TTSService()

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


class Settings:
    """Application settings loaded from environment variables with sensible defaults."""

    APP_NAME: str = os.getenv("APP_NAME", "BhashaScribe — Real-Time Multilingual STT & TTS")
    DATABASE_URL: str = os.getenv(
        "DATABASE_URL",
        f"sqlite:///{(BASE_DIR / 'data' / 'transcriptions.db').as_posix()}",
    )

    # Self-hosted open-source Whisper settings
    # "small" with int8 gives strong Hindi + English code-switching accuracy on CPU.
    WHISPER_MODEL: str = os.getenv("WHISPER_MODEL", "small")
    WHISPER_DEVICE: str = os.getenv("WHISPER_DEVICE", "cpu")
    WHISPER_COMPUTE_TYPE: str = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
    MODEL_CACHE_DIR: Path = Path(os.getenv("MODEL_CACHE_DIR", str(BASE_DIR / "models")))

    # Optional Gemini Live API key (server-side default; client may also supply its own key per session)
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")
    GEMINI_LIVE_MODEL: str = os.getenv("GEMINI_LIVE_MODEL", "gemini-3.8-live")
    GEMINI_TRANSCRIBE_MODEL: str = os.getenv("GEMINI_TRANSCRIBE_MODEL", "gemini-transcribe-live-1")

    # Open-source TTS settings (Kokoro-ONNX with Edge-TTS fallback)
    KOKORO_MODEL_URL: str = os.getenv(
        "KOKORO_MODEL_URL",
        "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx",
    )
    KOKORO_VOICES_URL: str = os.getenv(
        "KOKORO_VOICES_URL",
        "https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin",
    )

    CORS_ORIGINS: list[str] = os.getenv("CORS_ORIGINS", "*").split(",")


settings = Settings()
settings.MODEL_CACHE_DIR.mkdir(parents=True, exist_ok=True)
if settings.DATABASE_URL.startswith("sqlite:///"):
    db_path = Path(settings.DATABASE_URL.replace("sqlite:///", "", 1))
    db_path.parent.mkdir(parents=True, exist_ok=True)

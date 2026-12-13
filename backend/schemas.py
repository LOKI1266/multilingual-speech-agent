from datetime import datetime
from typing import Optional
from pydantic import BaseModel, ConfigDict, Field


class TranscriptionCreate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    text: str = Field(..., min_length=1)
    language_mode: str = Field(default="hinglish", max_length=50)
    detected_language: str = Field(default="auto", max_length=64)
    stt_engine: str = Field(default="faster-whisper", max_length=64)
    duration_seconds: float = Field(default=0.0, ge=0.0)
    tags: str = Field(default="", max_length=255)
    is_pinned: bool = False


class TranscriptionUpdate(BaseModel):
    title: Optional[str] = Field(default=None, max_length=200)
    text: Optional[str] = Field(default=None, min_length=1)
    language_mode: Optional[str] = Field(default=None, max_length=50)
    detected_language: Optional[str] = Field(default=None, max_length=64)
    tags: Optional[str] = Field(default=None, max_length=255)
    is_pinned: Optional[bool] = None


class TranscriptionRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    title: str
    text: str
    language_mode: str
    detected_language: str
    stt_engine: str
    duration_seconds: float
    word_count: int
    tags: str
    is_pinned: bool
    created_at: datetime
    updated_at: datetime


class TranscriptionListResponse(BaseModel):
    items: list[TranscriptionRead]
    total: int
    total_words: int
    pinned_count: int


class TTSRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=5000)
    engine: str = Field(default="auto", description="auto | kokoro | edge-tts")
    voice: Optional[str] = Field(default=None)
    lang: str = Field(default="auto", description="auto | hi | en")
    speed: float = Field(default=1.0, ge=0.5, le=2.0)

---
title: BhashaScribe Multilingual STT & TTS
emoji: 🎙️
colorFrom: indigo
colorTo: emerald
sdk: docker
app_port: 7860
pinned: false
---

# BhashaScribe — Real-Time Multilingual Speech-to-Text & TTS Studio

A full-stack web application for **real-time multilingual (Hindi + English / Hinglish) Speech-to-Text**, **open-source Text-to-Speech**, and a **SQLite-backed Transcription History Dashboard with full CRUD operations**.

## Key Features

1. **Real-Time Multilingual Streaming STT**
   - **Self-Deployed Open-Source Whisper** (`faster-whisper` / `onnx-asr` ONNX Runtime) over WebSockets (`/ws/transcribe`) with VAD pause detection and live interim + finalized transcripts.
   - **Gemini Live API Support** (`gemini-3.8-live` and `gemini-transcribe-live-1`) using the official `google-genai` async live WebSocket proxy (bring your free Google AI Studio API key in Settings or `.env`).
   - **Browser Web Speech API** zero-setup fallback (`en-IN` / `hi-IN`).
   - **Audio File Upload** (`/api/transcribe-file`) for batch transcription.
   - **Hinglish Optimization**: Mixed Hindi (Devanagari) + English code-switching prompt & automatic script detection (`hi+en (Hinglish)`).

2. **Open-Source Text-to-Speech (TTS)**
   - **Kokoro-82M (`kokoro-onnx`)** open-weight neural TTS supporting both Hindi and English voices.
   - **Edge Neural TTS** fallback (`hi-IN-SwaraNeural` / `en-IN-NeerjaNeural`) + Browser `SpeechSynthesis` option, with speed control (`0.7x–1.5x`) and audio download.

3. **Transcription History Dashboard (Full CRUD + SQLite)**
   - **Create**: Save live microphone sessions, upload audio files, or add manual notes.
   - **Read**: Real-time search across title/text/tags, filter by STT engine, language mode, or pinned status.
   - **Update**: Edit title, transcript text, language mode, tags, and pin/unpin status.
   - **Delete**: Delete entries with confirmation, plus export to `.txt`.

---

## Local Setup

### 1. Backend
```bash
python -m venv .venv
# Windows: .venv\Scripts\activate | Linux/Mac: source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
uvicorn backend.main:app --reload --port 8000
```

### 2. Frontend (Development)
```bash
cd frontend
npm install
npm run dev
```
Or build once and let FastAPI serve everything on a single port (`http://127.0.0.1:8000`):
```bash
cd frontend && npm run build
uvicorn backend.main:app --port 8000
```

### 3. Run Tests
```bash
pytest -v
```

---

## Free-of-Cost Deployment (Hugging Face Spaces — 16 GB RAM, 2 vCPU Free)

This repository includes a production `Dockerfile` configured for **Hugging Face Spaces (Docker SDK)** on port `7860`:
1. Create a new Space on [Hugging Face Spaces](https://huggingface.co/new-space) with **SDK = Docker** and **Free CPU Basic (16 GB RAM)**.
2. Push this repository (or connect your GitHub repo `LOKI1266/...`) to the Space.
3. (Optional) Add `GEMINI_API_KEY` under Space **Settings → Secrets** to enable `gemini-3.8-live` for all visitors without entering a key in the UI.

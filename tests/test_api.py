import asyncio
import os
import tempfile
from pathlib import Path

import httpx

# Isolate test database before importing backend
TEST_DB = Path(tempfile.gettempdir()) / "bhashascribe_test.db"
if TEST_DB.exists():
    TEST_DB.unlink()
os.environ["DATABASE_URL"] = f"sqlite:///{TEST_DB.as_posix()}"

from backend.database import init_db  # noqa: E402
from backend.main import app  # noqa: E402

init_db()


def _run(coro):
    return asyncio.run(coro)


def test_health_and_frontend_serving():
    async def _check():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            res = await client.get("/api/health")
            assert res.status_code == 200
            data = res.json()
            assert data["status"] == "ok"
            assert "whisper" in data
            assert "gemini-3.8-live" in data["gemini_models"]

            # Built Vite SPA is served on root
            root = await client.get("/")
            assert root.status_code == 200
            assert "BhashaScribe" in root.text

    _run(_check())


def test_transcription_crud_and_filters():
    async def _check():
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        ) as client:
            # Validation on empty text
            bad = await client.post("/api/transcriptions", json={"text": "   "})
            assert bad.status_code == 422

            # Create
            create_payload = {
                "title": "Hinglish Standup",
                "text": "नमस्ते team, today हम real-time speech to text demo test कर रहे हैं।",
                "language_mode": "hinglish",
                "detected_language": "hi+en (Hinglish)",
                "stt_engine": "faster-whisper",
                "duration_seconds": 6.4,
                "tags": "demo,hinglish",
                "is_pinned": True,
            }
            res = await client.post("/api/transcriptions", json=create_payload)
            assert res.status_code == 201
            created = res.json()
            tid = created["id"]
            assert created["title"] == "Hinglish Standup"
            assert created["word_count"] == 13
            assert created["is_pinned"] is True

            # Read List + Search + Filters
            res_list = await client.get(
                "/api/transcriptions?q=demo&engine=faster-whisper&language=hinglish&pinned_only=true"
            )
            assert res_list.status_code == 200
            body = res_list.json()
            assert body["total"] == 1
            assert body["pinned_count"] == 1
            assert body["items"][0]["id"] == tid

            # Read Single
            res_get = await client.get(f"/api/transcriptions/{tid}")
            assert res_get.status_code == 200
            assert res_get.json()["text"] == create_payload["text"]

            # Update
            res_patch = await client.patch(
                f"/api/transcriptions/{tid}",
                json={
                    "title": "Updated Hinglish Note",
                    "text": "Hello दोस्तों, updated text",
                    "is_pinned": False,
                },
            )
            assert res_patch.status_code == 200
            updated = res_patch.json()
            assert updated["title"] == "Updated Hinglish Note"
            assert updated["word_count"] == 4
            assert updated["is_pinned"] is False

            # Delete
            res_del = await client.delete(f"/api/transcriptions/{tid}")
            assert res_del.status_code == 200
            assert res_del.json()["deleted"] is True

            # Confirm 404 after delete
            res_missing = await client.get(f"/api/transcriptions/{tid}")
            assert res_missing.status_code == 404

    try:
        _run(_check())
    finally:
        if TEST_DB.exists():
            TEST_DB.unlink()

from contextlib import contextmanager
import sqlite3
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Generator, Optional

from backend.config import BASE_DIR, settings


def _resolve_sqlite_path() -> Path:
    url = settings.DATABASE_URL
    if url.startswith("sqlite:///"):
        raw = url.replace("sqlite:///", "", 1)
        p = Path(raw)
        if not p.is_absolute():
            p = BASE_DIR / p
        p.parent.mkdir(parents=True, exist_ok=True)
        return p
    default_path = BASE_DIR / "data" / "transcriptions.db"
    default_path.parent.mkdir(parents=True, exist_ok=True)
    return default_path


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


@contextmanager
def get_connection() -> Generator[sqlite3.Connection, None, None]:
    db_path = _resolve_sqlite_path()
    conn = sqlite3.connect(str(db_path), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
    finally:
        conn.close()


def init_db() -> None:
    """Create the transcriptions table if it does not already exist."""
    with get_connection() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS transcriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                title TEXT NOT NULL,
                text TEXT NOT NULL,
                language_mode TEXT NOT NULL DEFAULT 'hinglish',
                detected_language TEXT NOT NULL DEFAULT 'auto',
                stt_engine TEXT NOT NULL DEFAULT 'whisper',
                duration_seconds REAL NOT NULL DEFAULT 0.0,
                word_count INTEGER NOT NULL DEFAULT 0,
                tags TEXT NOT NULL DEFAULT '',
                is_pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def _row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    return {
        "id": row["id"],
        "title": row["title"],
        "text": row["text"],
        "language_mode": row["language_mode"],
        "detected_language": row["detected_language"],
        "stt_engine": row["stt_engine"],
        "duration_seconds": float(row["duration_seconds"]),
        "word_count": int(row["word_count"]),
        "tags": row["tags"],
        "is_pinned": bool(row["is_pinned"]),
        "created_at": row["created_at"],
        "updated_at": row["updated_at"],
    }


def create_record(data: dict[str, Any]) -> dict[str, Any]:
    now = utc_now_iso()
    with get_connection() as conn:
        cur = conn.execute(
            """
            INSERT INTO transcriptions (
                title, text, language_mode, detected_language, stt_engine,
                duration_seconds, word_count, tags, is_pinned, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                data["title"],
                data["text"],
                data["language_mode"],
                data["detected_language"],
                data["stt_engine"],
                data["duration_seconds"],
                data["word_count"],
                data["tags"],
                1 if data["is_pinned"] else 0,
                now,
                now,
            ),
        )
        conn.commit()
        row = conn.execute(
            "SELECT * FROM transcriptions WHERE id = ?", (cur.lastrowid,)
        ).fetchone()
        return _row_to_dict(row)


def list_records(
    q: Optional[str] = None,
    engine: Optional[str] = None,
    language: Optional[str] = None,
    pinned_only: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> dict[str, Any]:
    clauses: list[str] = []
    params: list[Any] = []

    if q and q.strip():
        like = f"%{q.strip()}%"
        clauses.append("(title LIKE ? OR text LIKE ? OR tags LIKE ?)")
        params.extend([like, like, like])
    if engine and engine != "all":
        clauses.append("stt_engine = ?")
        params.append(engine)
    if language and language != "all":
        clauses.append("language_mode = ?")
        params.append(language)
    if pinned_only:
        clauses.append("is_pinned = 1")

    where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""

    with get_connection() as conn:
        total = conn.execute(
            f"SELECT COUNT(*) FROM transcriptions {where_sql}", params
        ).fetchone()[0]

        rows = conn.execute(
            f"""
            SELECT * FROM transcriptions
            {where_sql}
            ORDER BY is_pinned DESC, created_at DESC, id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()

        stats = conn.execute(
            """
            SELECT
                COALESCE(SUM(word_count), 0) AS total_words,
                COALESCE(SUM(CASE WHEN is_pinned = 1 THEN 1 ELSE 0 END), 0) AS pinned_count
            FROM transcriptions
            """
        ).fetchone()

    return {
        "items": [_row_to_dict(r) for r in rows],
        "total": int(total),
        "total_words": int(stats["total_words"]),
        "pinned_count": int(stats["pinned_count"]),
    }


def get_record(record_id: int) -> Optional[dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM transcriptions WHERE id = ?", (record_id,)
        ).fetchone()
        return _row_to_dict(row) if row else None


def update_record(record_id: int, updates: dict[str, Any]) -> Optional[dict[str, Any]]:
    existing = get_record(record_id)
    if not existing:
        return None

    allowed = {
        "title",
        "text",
        "language_mode",
        "detected_language",
        "tags",
        "is_pinned",
        "word_count",
    }
    sets: list[str] = []
    params: list[Any] = []
    for k, v in updates.items():
        if k in allowed:
            sets.append(f"{k} = ?")
            params.append((1 if v else 0) if k == "is_pinned" else v)

    if not sets:
        return existing

    sets.append("updated_at = ?")
    params.append(utc_now_iso())
    params.append(record_id)

    with get_connection() as conn:
        conn.execute(
            f"UPDATE transcriptions SET {', '.join(sets)} WHERE id = ?",
            params,
        )
        conn.commit()

    return get_record(record_id)


def delete_record(record_id: int) -> bool:
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM transcriptions WHERE id = ?", (record_id,))
        conn.commit()
        return cur.rowcount > 0

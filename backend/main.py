import asyncio
import json
import os
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

from .auth import auth_middleware
from .auth import router as auth_router
from .assistant import router as assistant_router
from .bio_vault_sync import sync_bio_vault
from .biohacking import router as biohacking_router
from .finance import router as finance_router
from .household import router as household_router
from .learning import router as learning_router
from .reflection import router as reflection_router
from .card_art_service import generate_unique_card_artwork
from .database import DATA_DIR, get_conn, init_db, row_to_dict
from .importer import import_book_file, parse_text_bytes
from .seed_data import ensure_seed_data
from .tts_service import VOICES, is_paragraph_cached, synthesize_paragraph
from .vault_sync import sync_book_markdown
from .whisper_service import (
    get_whisper_settings,
    save_whisper_settings,
    transcribe_audio_file,
)

WEB_DIR = Path(__file__).resolve().parent.parent / "web"
AUDIO_NOTES_DIR = DATA_DIR / "audio_notes"
CARD_ART_POOL = [
    "/media/card_art/card_journey.png",
    "/media/card_art/card_shadow.png",
    "/media/card_art/card_persona.png",
]


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    await ensure_seed_data()
    yield


app = FastAPI(title="Читалка · Client Brain", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

DATA_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/media", StaticFiles(directory=str(DATA_DIR)), name="media")

# Защита паролем для /api/* (кроме /api/auth/*) — включается, только когда
# пароль задан пользователем через UI; по умолчанию приложение открыто.
app.middleware("http")(auth_middleware)
app.include_router(auth_router)

# Биохакинг · База знаний — самостоятельный раздел Life OS рядом с Читалкой
app.include_router(biohacking_router)
app.include_router(learning_router)
app.include_router(reflection_router)
app.include_router(household_router)
app.include_router(finance_router)

# «Атлас» — общий ИИ-агент, видит сводку по всем разделам или по одному разделу
app.include_router(assistant_router)


# ---------- Pydantic Schemas ----------

class TickPayload(BaseModel):
    seconds: int = 15


class CreateTextBookPayload(BaseModel):
    title: str
    author: str = "Автор не указан"
    text: str
    tags: List[str] = []


class UpdateBookPayload(BaseModel):
    status: Optional[str] = None
    current_paragraph: Optional[int] = None
    progress_pct: Optional[int] = None
    title: Optional[str] = None
    author: Optional[str] = None
    tags: Optional[List[str]] = None


class CreateHighlightPayload(BaseModel):
    para_index: int
    start_offset: int = 0
    end_offset: int = 0
    selected_text: str
    color: str = "blue"
    note: str = ""
    tags: List[str] = []
    client_code: str = ""


class UpdateHighlightPayload(BaseModel):
    color: Optional[str] = None
    note: Optional[str] = None
    tags: Optional[List[str]] = None
    client_code: Optional[str] = None


class CreateCardPayload(BaseModel):
    highlight_id: Optional[str] = None
    para_index: Optional[int] = None
    text: str
    back_note: str = ""
    style: str = "poster"
    artwork_url: Optional[str] = None
    generate_ai_art: bool = True
    custom_art_prompt: str = ""
    tags: List[str] = []


class GenerateCardArtPayload(BaseModel):
    text: str
    custom_prompt: str = ""


class WhisperSettingsPayload(BaseModel):
    model_size: str = "base"
    language: str = "ru"


class UpdateCardPayload(BaseModel):
    text: Optional[str] = None
    back_note: Optional[str] = None
    style: Optional[str] = None
    artwork_url: Optional[str] = None
    tags: Optional[List[str]] = None


class UpdateAudioNotePayload(BaseModel):
    transcript: Optional[str] = None


class TTSPayload(BaseModel):
    text: str
    voice: str = "ru-RU-SvetlanaNeural"


class PrepareChapterPayload(BaseModel):
    start_para: int
    end_para: int
    voice: str = "ru-RU-SvetlanaNeural"
    batch_size: int = 6


class AgentSettingsPayload(BaseModel):
    api_key: str = ""
    base_url: str = "https://api.openai.com/v1"
    model: str = "gpt-4o-mini"


class AgentChatPayload(BaseModel):
    message: str
    current_paragraph: int = 0


# ---------- Stats Endpoints ----------

def _compute_stats(conn: Any) -> Dict[str, int]:
    today = datetime.now().date()
    today_str = today.isoformat()
    week_start = (today - timedelta(days=today.weekday())).isoformat()
    month_prefix = today.strftime("%Y-%m")

    rows = conn.execute("SELECT date_str, seconds FROM reading_sessions").fetchall()
    today_sec = 0
    week_sec = 0
    month_sec = 0
    for r in rows:
        ds = r["date_str"]
        sec = r["seconds"]
        if ds == today_str:
            today_sec += sec
        if ds >= week_start:
            week_sec += sec
        if ds.startswith(month_prefix):
            month_sec += sec
    return {
        "today_seconds": today_sec,
        "week_seconds": max(week_sec, today_sec),
        "month_seconds": max(month_sec, week_sec),
    }


@app.get("/api/stats")
def get_stats() -> Dict[str, Any]:
    conn = get_conn()
    stats = _compute_stats(conn)
    conn.close()
    return stats


@app.post("/api/stats/tick")
def tick_reading_time(payload: TickPayload) -> Dict[str, Any]:
    inc = max(1, min(payload.seconds, 120))
    today_str = datetime.now().date().isoformat()
    conn = get_conn()
    with conn:
        conn.execute(
            """
            INSERT INTO reading_sessions (date_str, seconds)
            VALUES (?, ?)
            ON CONFLICT(date_str) DO UPDATE SET seconds = seconds + excluded.seconds
            """,
            (today_str, inc),
        )
    stats = _compute_stats(conn)
    conn.close()
    return stats


# ---------- Books Endpoints ----------

@app.get("/api/books")
def list_books() -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT b.*,
               (SELECT COUNT(*) FROM highlights h WHERE h.book_id = b.id) AS highlights_count,
               (SELECT COUNT(*) FROM cards c WHERE c.book_id = b.id) AS cards_count,
               (SELECT COUNT(*) FROM audio_notes a WHERE a.book_id = b.id) AS audio_notes_count
        FROM books b
        ORDER BY b.last_opened_at DESC, b.created_at DESC
        """
    ).fetchall()
    books = [row_to_dict(r) for r in rows]
    conn.close()
    return {"books": books, "voices": VOICES}


@app.post("/api/books/import")
async def import_book_endpoint(file: UploadFile = File(...)) -> Dict[str, Any]:
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Пустой файл")

    parsed = import_book_file(file.filename or "book.txt", raw)
    if not parsed["paragraphs"]:
        raise HTTPException(status_code=400, detail="Не удалось извлечь текст из файла")

    book_id = f"bk_{uuid.uuid4().hex[:8]}"
    now = datetime.utcnow().isoformat()
    conn = get_conn()
    with conn:
        conn.execute(
            """
            INSERT INTO books (id, title, author, subtitle, cover_url, status, tags,
                               total_paragraphs, current_paragraph, progress_pct, file_format,
                               footnotes_json, created_at, last_opened_at)
            VALUES (?, ?, ?, '', ?, 'reading', '[]', ?, 0, 0, ?, ?, ?, ?)
            """,
            (
                book_id,
                parsed["title"],
                parsed["author"],
                parsed["cover_url"],
                len(parsed["paragraphs"]),
                parsed["file_format"],
                json.dumps(parsed.get("footnotes", {}), ensure_ascii=False),
                now,
                now,
            ),
        )
        for ch in parsed["chapters"]:
            conn.execute(
                """
                INSERT INTO chapters (id, book_id, parent_id, order_index, title, level, start_paragraph, end_paragraph)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ch["id"],
                    book_id,
                    ch.get("parent_id"),
                    ch["order_index"],
                    ch["title"],
                    ch.get("level", 0),
                    ch["start_paragraph"],
                    ch["end_paragraph"],
                ),
            )
        conn.executemany(
            """
            INSERT INTO paragraphs (book_id, para_index, chapter_id, kind, text)
            VALUES (?, ?, ?, ?, ?)
            """,
            [
                (book_id, p["para_index"], p["chapter_id"], p["kind"], p["text"])
                for p in parsed["paragraphs"]
            ],
        )

    row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    conn.close()
    book = row_to_dict(row)
    book["highlights_count"] = 0
    book["cards_count"] = 0
    book["audio_notes_count"] = 0
    return {"book": book}


@app.post("/api/books/create-text")
def create_text_book(payload: CreateTextBookPayload) -> Dict[str, Any]:
    parsed = parse_text_bytes(payload.text.encode("utf-8"), payload.title, "md")
    if not parsed["paragraphs"]:
        raise HTTPException(status_code=400, detail="Текст книги пуст")

    book_id = f"bk_{uuid.uuid4().hex[:8]}"
    now = datetime.utcnow().isoformat()
    conn = get_conn()
    with conn:
        conn.execute(
            """
            INSERT INTO books (id, title, author, subtitle, cover_url, status, tags,
                               total_paragraphs, current_paragraph, progress_pct, file_format,
                               footnotes_json, created_at, last_opened_at)
            VALUES (?, ?, ?, '', NULL, 'reading', ?, ?, 0, 0, 'md', ?, ?, ?)
            """,
            (
                book_id,
                payload.title.strip() or "Без названия",
                payload.author.strip() or "Автор не указан",
                json.dumps(payload.tags, ensure_ascii=False),
                len(parsed["paragraphs"]),
                json.dumps(parsed.get("footnotes", {}), ensure_ascii=False),
                now,
                now,
            ),
        )
        for ch in parsed["chapters"]:
            conn.execute(
                """
                INSERT INTO chapters (id, book_id, parent_id, order_index, title, level, start_paragraph, end_paragraph)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    ch["id"],
                    book_id,
                    ch.get("parent_id"),
                    ch["order_index"],
                    ch["title"],
                    ch.get("level", 0),
                    ch["start_paragraph"],
                    ch["end_paragraph"],
                ),
            )
        conn.executemany(
            """
            INSERT INTO paragraphs (book_id, para_index, chapter_id, kind, text)
            VALUES (?, ?, ?, ?, ?)
            """,
            [
                (book_id, p["para_index"], p["chapter_id"], p["kind"], p["text"])
                for p in parsed["paragraphs"]
            ],
        )
    row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    conn.close()
    book = row_to_dict(row)
    book["highlights_count"] = 0
    book["cards_count"] = 0
    book["audio_notes_count"] = 0
    return {"book": book}


@app.get("/api/books/{book_id}")
def get_book_detail(book_id: str) -> Dict[str, Any]:
    conn = get_conn()
    book_row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    if not book_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Книга не найдена")

    now = datetime.utcnow().isoformat()
    conn.execute("UPDATE books SET last_opened_at = ? WHERE id = ?", (now, book_id))
    conn.commit()

    book = row_to_dict(book_row)
    chapters = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM chapters WHERE book_id = ? ORDER BY order_index ASC", (book_id,)
        ).fetchall()
    ]
    paragraphs = [
        dict(r)
        for r in conn.execute(
            "SELECT para_index, chapter_id, kind, text FROM paragraphs WHERE book_id = ? ORDER BY para_index ASC",
            (book_id,),
        ).fetchall()
    ]
    highlights = [
        row_to_dict(r)
        for r in conn.execute(
            "SELECT * FROM highlights WHERE book_id = ? ORDER BY para_index ASC, created_at DESC",
            (book_id,),
        ).fetchall()
    ]
    audio_notes = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM audio_notes WHERE book_id = ? ORDER BY created_at DESC",
            (book_id,),
        ).fetchall()
    ]
    cards = [
        row_to_dict(r)
        for r in conn.execute(
            "SELECT * FROM cards WHERE book_id = ? ORDER BY created_at DESC",
            (book_id,),
        ).fetchall()
    ]
    conn.close()

    return {
        "book": book,
        "chapters": chapters,
        "paragraphs": paragraphs,
        "highlights": highlights,
        "audio_notes": audio_notes,
        "cards": cards,
        "voices": VOICES,
    }


@app.patch("/api/books/{book_id}")
def update_book(book_id: str, payload: UpdateBookPayload) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Книга не найдена")

    updates: List[str] = []
    params: List[Any] = []
    if payload.status is not None:
        updates.append("status = ?")
        params.append(payload.status)
    if payload.current_paragraph is not None:
        updates.append("current_paragraph = ?")
        params.append(payload.current_paragraph)
    if payload.progress_pct is not None:
        updates.append("progress_pct = ?")
        params.append(max(0, min(100, payload.progress_pct)))
    if payload.title is not None:
        updates.append("title = ?")
        params.append(payload.title)
    if payload.author is not None:
        updates.append("author = ?")
        params.append(payload.author)
    if payload.tags is not None:
        updates.append("tags = ?")
        params.append(json.dumps(payload.tags, ensure_ascii=False))

    if updates:
        params.append(book_id)
        with conn:
            conn.execute(f"UPDATE books SET {', '.join(updates)} WHERE id = ?", params)

    updated = row_to_dict(conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone())
    conn.close()
    sync_book_markdown(book_id)
    return {"book": updated}


@app.delete("/api/books/{book_id}")
def delete_book(book_id: str) -> Dict[str, Any]:
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM books WHERE id = ?", (book_id,))
    conn.close()
    return {"ok": True}


@app.get("/api/books/{book_id}/search")
def search_book_text(book_id: str, q: str = "") -> Dict[str, Any]:
    query = q.strip()
    if len(query) < 2:
        return {"matches": [], "total": 0}
    q_low = query.lower()
    conn = get_conn()
    chapters = {
        r["id"]: r["title"]
        for r in conn.execute("SELECT id, title FROM chapters WHERE book_id = ?", (book_id,)).fetchall()
    }
    rows = conn.execute(
        "SELECT para_index, chapter_id, text FROM paragraphs WHERE book_id = ? ORDER BY para_index ASC",
        (book_id,),
    ).fetchall()
    conn.close()

    matches: List[Dict[str, Any]] = []
    for r in rows:
        txt = r["text"]
        low = txt.lower()
        pos = 0
        while True:
            idx = low.find(q_low, pos)
            if idx == -1:
                break
            end_idx = idx + len(query)
            ctx_s = max(0, idx - 55)
            ctx_e = min(len(txt), end_idx + 75)
            prefix = "…" if ctx_s > 0 else ""
            suffix = "…" if ctx_e < len(txt) else ""
            matches.append({
                "para_index": r["para_index"],
                "chapter_title": chapters.get(r["chapter_id"] or "", ""),
                "char_start": idx,
                "char_end": end_idx,
                "snippet": f"{prefix}{txt[ctx_s:ctx_e]}{suffix}",
            })
            pos = end_idx
            if len(matches) >= 250:
                break
        if len(matches) >= 250:
            break
    return {"matches": matches, "total": len(matches)}


# ---------- Highlights Endpoints ----------

@app.get("/api/highlights")
def list_all_highlights() -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT h.*, b.title AS book_title, b.author AS book_author,
               EXISTS(SELECT 1 FROM audio_notes a WHERE a.highlight_id = h.id) AS has_audio
        FROM highlights h
        JOIN books b ON b.id = h.book_id
        ORDER BY h.created_at DESC
        """
    ).fetchall()
    items = [row_to_dict(r) for r in rows]
    conn.close()
    return {"highlights": items}


@app.post("/api/books/{book_id}/highlights")
def create_highlight(book_id: str, payload: CreateHighlightPayload) -> Dict[str, Any]:
    hid = uuid.uuid4().hex[:8]
    now = datetime.utcnow().isoformat()
    conn = get_conn()
    with conn:
        conn.execute(
            """
            INSERT INTO highlights (id, book_id, para_index, start_offset, end_offset,
                                    selected_text, color, note, tags, client_code, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                hid,
                book_id,
                payload.para_index,
                payload.start_offset,
                payload.end_offset,
                payload.selected_text,
                payload.color,
                payload.note,
                json.dumps(payload.tags, ensure_ascii=False),
                payload.client_code,
                now,
            ),
        )
    row = conn.execute("SELECT * FROM highlights WHERE id = ?", (hid,)).fetchone()
    conn.close()
    sync_book_markdown(book_id)
    return {"highlight": row_to_dict(row)}


@app.patch("/api/highlights/{highlight_id}")
def update_highlight(highlight_id: str, payload: UpdateHighlightPayload) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM highlights WHERE id = ?", (highlight_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Выделение не найдено")

    updates: List[str] = []
    params: List[Any] = []
    if payload.color is not None:
        updates.append("color = ?")
        params.append(payload.color)
    if payload.note is not None:
        updates.append("note = ?")
        params.append(payload.note)
    if payload.tags is not None:
        updates.append("tags = ?")
        params.append(json.dumps(payload.tags, ensure_ascii=False))
    if payload.client_code is not None:
        updates.append("client_code = ?")
        params.append(payload.client_code)

    if updates:
        params.append(highlight_id)
        with conn:
            conn.execute(f"UPDATE highlights SET {', '.join(updates)} WHERE id = ?", params)

    updated = row_to_dict(conn.execute("SELECT * FROM highlights WHERE id = ?", (highlight_id,)).fetchone())
    conn.close()
    sync_book_markdown(updated["book_id"])
    return {"highlight": updated}


@app.delete("/api/highlights/{highlight_id}")
def delete_highlight(highlight_id: str) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT book_id FROM highlights WHERE id = ?", (highlight_id,)).fetchone()
    with conn:
        conn.execute("DELETE FROM highlights WHERE id = ?", (highlight_id,))
    conn.close()
    if row:
        sync_book_markdown(row["book_id"])
    return {"ok": True}


# ---------- Flashcards (Карточки) Endpoints ----------

@app.get("/api/cards")
def list_all_cards() -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT c.*, b.title AS book_title, b.subtitle AS book_subtitle, b.author AS book_author
        FROM cards c
        JOIN books b ON b.id = c.book_id
        ORDER BY c.created_at DESC
        """
    ).fetchall()
    cards = [row_to_dict(r) for r in rows]
    conn.close()
    return {"cards": cards}


@app.post("/api/cards/generate-art")
async def generate_card_art_preview(payload: GenerateCardArtPayload) -> Dict[str, Any]:
    if not payload.text.strip() and not payload.custom_prompt.strip():
        raise HTTPException(status_code=400, detail="Введите текст мысли или описание иллюстрации")
    res = await generate_unique_card_artwork(payload.text.strip(), payload.custom_prompt.strip())
    return res


@app.post("/api/books/{book_id}/cards")
async def create_card(book_id: str, payload: CreateCardPayload) -> Dict[str, Any]:
    cid = f"crd_{uuid.uuid4().hex[:6]}"
    now = datetime.utcnow().isoformat()
    art = payload.artwork_url
    if payload.style == "poster":
        if payload.generate_ai_art or not art:
            gen = await generate_unique_card_artwork(payload.text, payload.custom_art_prompt)
            art = gen["artwork_url"]

    conn = get_conn()
    with conn:
        conn.execute(
            """
            INSERT INTO cards (id, book_id, highlight_id, para_index, text, back_note, style, artwork_url, tags, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                cid,
                book_id,
                payload.highlight_id,
                payload.para_index,
                payload.text,
                payload.back_note,
                payload.style,
                art,
                json.dumps(payload.tags, ensure_ascii=False),
                now,
            ),
        )
    row = conn.execute("SELECT * FROM cards WHERE id = ?", (cid,)).fetchone()
    conn.close()
    sync_book_markdown(book_id)
    return {"card": row_to_dict(row)}


@app.post("/api/cards/{card_id}/regenerate-art")
async def regenerate_card_art(
    card_id: str,
    payload: Optional[GenerateCardArtPayload] = None,
) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Карточка не найдена")
    custom_prompt = payload.custom_prompt if payload else ""
    quote_text = (payload.text if payload and payload.text.strip() else row["text"])
    conn.close()

    gen = await generate_unique_card_artwork(quote_text, custom_prompt)
    conn = get_conn()
    with conn:
        conn.execute(
            "UPDATE cards SET artwork_url = ?, style = 'poster' WHERE id = ?",
            (gen["artwork_url"], card_id),
        )
    updated = row_to_dict(conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone())
    conn.close()
    sync_book_markdown(updated["book_id"])
    return {"card": updated, "engine": gen["engine"]}


@app.patch("/api/cards/{card_id}")
def update_card(card_id: str, payload: UpdateCardPayload) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Карточка не найдена")

    updates: List[str] = []
    params: List[Any] = []
    if payload.text is not None:
        updates.append("text = ?")
        params.append(payload.text)
    if payload.back_note is not None:
        updates.append("back_note = ?")
        params.append(payload.back_note)
    if payload.style is not None:
        updates.append("style = ?")
        params.append(payload.style)
        if payload.style == "poster" and not row["artwork_url"] and payload.artwork_url is None:
            updates.append("artwork_url = ?")
            params.append(CARD_ART_POOL[0])
    if payload.artwork_url is not None:
        updates.append("artwork_url = ?")
        params.append(payload.artwork_url)
    if payload.tags is not None:
        updates.append("tags = ?")
        params.append(json.dumps(payload.tags, ensure_ascii=False))

    if updates:
        params.append(card_id)
        with conn:
            conn.execute(f"UPDATE cards SET {', '.join(updates)} WHERE id = ?", params)

    updated = row_to_dict(conn.execute("SELECT * FROM cards WHERE id = ?", (card_id,)).fetchone())
    conn.close()
    sync_book_markdown(updated["book_id"])
    return {"card": updated}


@app.delete("/api/cards/{card_id}")
def delete_card(card_id: str) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT book_id FROM cards WHERE id = ?", (card_id,)).fetchone()
    with conn:
        conn.execute("DELETE FROM cards WHERE id = ?", (card_id,))
    conn.close()
    if row:
        sync_book_markdown(row["book_id"])
    return {"ok": True}


# ---------- Local Whisper Transcription + Audio Reflections ----------

@app.get("/api/audio-notes")
def list_all_audio_notes() -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        """
        SELECT a.*, b.title AS book_title, b.author AS book_author,
               h.selected_text AS highlight_text
        FROM audio_notes a
        JOIN books b ON b.id = a.book_id
        LEFT JOIN highlights h ON h.id = a.highlight_id
        ORDER BY a.created_at DESC
        """
    ).fetchall()
    conn.close()
    return {"audio_notes": [dict(r) for r in rows]}


@app.get("/api/whisper/status")
def whisper_status_endpoint() -> Dict[str, Any]:
    return get_whisper_settings()


@app.post("/api/whisper/settings")
def whisper_settings_endpoint(payload: WhisperSettingsPayload) -> Dict[str, Any]:
    return save_whisper_settings(payload.model_size, payload.language)


@app.post("/api/audio/transcribe")
async def transcribe_uploaded_audio(
    audio: UploadFile = File(...),
    model_size: Optional[str] = Form(None),
    language: Optional[str] = Form("ru"),
) -> Dict[str, Any]:
    import tempfile

    ext = Path(audio.filename or "audio.webm").suffix or ".webm"
    raw = await audio.read()
    if not raw:
        raise HTTPException(status_code=400, detail="Пустой аудиофайл")

    tmp_path = Path(tempfile.gettempdir()) / f"whisper_{uuid.uuid4().hex}{ext}"
    tmp_path.write_bytes(raw)
    try:
        res = await transcribe_audio_file(tmp_path, model_size=model_size, language=language)
        return res
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Ошибка локальной расшифровки Whisper: {exc}")
    finally:
        tmp_path.unlink(missing_ok=True)


@app.post("/api/books/{book_id}/audio-notes")
async def create_audio_note(
    book_id: str,
    audio: Optional[UploadFile] = File(None),
    transcript: str = Form(""),
    duration_sec: float = Form(0.0),
    highlight_id: Optional[str] = Form(None),
    para_index: int = Form(0),
    auto_transcribe: bool = Form(True),
) -> Dict[str, Any]:
    AUDIO_NOTES_DIR.mkdir(parents=True, exist_ok=True)
    nid = f"an_{uuid.uuid4().hex[:6]}"
    now = datetime.now().isoformat()

    audio_url = ""
    final_dur = duration_sec
    final_transcript = transcript.strip()
    saved_audio_path: Optional[Path] = None

    if audio is not None:
        ext = Path(audio.filename or "note.webm").suffix or ".webm"
        fname = f"{nid}{ext}"
        raw = await audio.read()
        saved_audio_path = AUDIO_NOTES_DIR / fname
        saved_audio_path.write_bytes(raw)
        audio_url = f"/media/audio_notes/{fname}"

        # Automatically transcribe via local faster-whisper if browser didn't supply transcript
        if (not final_transcript or final_transcript == "Голосовое размышление по фрагменту книги") and auto_transcribe:
            try:
                w_res = await transcribe_audio_file(saved_audio_path)
                if w_res.get("transcript"):
                    final_transcript = w_res["transcript"]
                if w_res.get("duration_sec") and final_dur <= 1.0:
                    final_dur = w_res["duration_sec"]
            except Exception:
                pass
    elif final_transcript:
        tts_res = await synthesize_paragraph(final_transcript, "en-US-BrianMultilingualNeural")
        audio_url = tts_res.get("audio_url", "")
        final_dur = tts_res.get("duration", 5.0)

    conn = get_conn()
    with conn:
        conn.execute(
            """
            INSERT INTO audio_notes (id, book_id, highlight_id, para_index, audio_url, duration_sec, transcript, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                nid,
                book_id,
                highlight_id or None,
                para_index,
                audio_url,
                round(final_dur, 1),
                final_transcript,
                now,
            ),
        )
    row = conn.execute("SELECT * FROM audio_notes WHERE id = ?", (nid,)).fetchone()
    conn.close()
    sync_book_markdown(book_id)
    return {"audio_note": dict(row)}


@app.post("/api/audio-notes/{note_id}/transcribe")
async def retranscribe_saved_audio_note(
    note_id: str,
    file: Optional[UploadFile] = File(None),
) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM audio_notes WHERE id = ?", (note_id,)).fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=404, detail="Аудиозаметка не найдена")

    tmp_wav: Optional[Path] = None
    try:
        if file is not None:
            raw = await file.read()
            if raw:
                tmp_dir = DATA_DIR / "audio_notes" / "_tmp"
                tmp_dir.mkdir(parents=True, exist_ok=True)
                tmp_wav = tmp_dir / f"retrans_{uuid.uuid4().hex[:8]}.wav"
                tmp_wav.write_bytes(raw)

        if tmp_wav is not None:
            res = await transcribe_audio_file(tmp_wav)
        else:
            audio_url = row["audio_url"] or ""
            if not audio_url.startswith("/media/"):
                raise HTTPException(status_code=400, detail="Локальный аудиофайл не найден")
            rel = audio_url[len("/media/") :]
            audio_path = DATA_DIR / rel
            if not audio_path.exists():
                raise HTTPException(status_code=404, detail="Аудиофайл на диске не найден")
            res = await transcribe_audio_file(audio_path)
    finally:
        if tmp_wav and tmp_wav.exists():
            tmp_wav.unlink(missing_ok=True)

    new_tr = res.get("transcript") or row["transcript"]
    new_dur = res.get("duration_sec") or row["duration_sec"]

    conn = get_conn()
    with conn:
        conn.execute(
            "UPDATE audio_notes SET transcript = ?, duration_sec = ? WHERE id = ?",
            (new_tr, round(float(new_dur), 1), note_id),
        )
    updated = dict(conn.execute("SELECT * FROM audio_notes WHERE id = ?", (note_id,)).fetchone())
    conn.close()
    sync_book_markdown(updated["book_id"])
    return {"audio_note": updated, "engine": res.get("engine", "Speech Engine")}


@app.patch("/api/audio-notes/{note_id}")
def update_audio_note(note_id: str, payload: UpdateAudioNotePayload) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM audio_notes WHERE id = ?", (note_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(status_code=404, detail="Аудиозаметка не найдена")
    if payload.transcript is not None:
        with conn:
            conn.execute("UPDATE audio_notes SET transcript = ? WHERE id = ?", (payload.transcript, note_id))
    updated = dict(conn.execute("SELECT * FROM audio_notes WHERE id = ?", (note_id,)).fetchone())
    conn.close()
    sync_book_markdown(updated["book_id"])
    return {"audio_note": updated}


@app.delete("/api/audio-notes/{note_id}")
def delete_audio_note(note_id: str) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT book_id FROM audio_notes WHERE id = ?", (note_id,)).fetchone()
    with conn:
        conn.execute("DELETE FROM audio_notes WHERE id = ?", (note_id,))
    conn.close()
    if row:
        sync_book_markdown(row["book_id"])
    return {"ok": True}


# ---------- Edge TTS + Chapter Preparation ----------

@app.post("/api/tts/synthesize")
async def tts_synthesize_endpoint(payload: TTSPayload) -> Dict[str, Any]:
    try:
        res = await synthesize_paragraph(payload.text, payload.voice)
        return res
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Ошибка синтеза речи: {exc}")


@app.get("/api/books/{book_id}/chapter-tts-status")
def chapter_tts_status(book_id: str, start_para: int = 0, end_para: int = 20, voice: str = "ru-RU-SvetlanaNeural") -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        "SELECT para_index, text FROM paragraphs WHERE book_id = ? AND para_index BETWEEN ? AND ? ORDER BY para_index ASC",
        (book_id, start_para, end_para),
    ).fetchall()
    conn.close()
    total = len(rows)
    ready = sum(1 for r in rows if is_paragraph_cached(r["text"], voice))
    return {"ready": ready, "total": total}


@app.post("/api/books/{book_id}/prepare-chapter")
async def prepare_chapter_tts(book_id: str, payload: PrepareChapterPayload) -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        "SELECT para_index, text FROM paragraphs WHERE book_id = ? AND para_index BETWEEN ? AND ? ORDER BY para_index ASC",
        (book_id, payload.start_para, payload.end_para),
    ).fetchall()
    conn.close()

    uncached = [r for r in rows if not is_paragraph_cached(r["text"], payload.voice)]
    to_process = uncached[: max(1, min(payload.batch_size, 10))]
    for r in to_process:
        try:
            await synthesize_paragraph(r["text"], payload.voice)
        except Exception:
            break

    ready = sum(1 for r in rows if is_paragraph_cached(r["text"], payload.voice))
    return {"ready": ready, "total": len(rows), "done": ready >= len(rows)}


# ---------- Markdown Export ----------

@app.get("/api/books/{book_id}/export-md")
def export_book_markdown(book_id: str) -> PlainTextResponse:
    md = sync_book_markdown(book_id)
    if not md:
        raise HTTPException(status_code=404, detail="Книга не найдена")
    return PlainTextResponse(content=md, media_type="text/markdown; charset=utf-8")


# ---------- AI Book Agent («Гермес») ----------

def _get_agent_settings(conn: Any) -> Dict[str, str]:
    row = conn.execute("SELECT value FROM settings WHERE key = 'agent_llm'").fetchone()
    if row:
        try:
            return json.loads(row["value"])
        except Exception:
            pass
    return {"api_key": "", "base_url": "https://api.openai.com/v1", "model": "gpt-4o-mini"}


@app.get("/api/agent/settings")
def get_agent_settings_endpoint() -> Dict[str, Any]:
    conn = get_conn()
    cfg = _get_agent_settings(conn)
    conn.close()
    return {
        "has_key": bool(cfg.get("api_key")),
        "masked_key": (cfg["api_key"][:6] + "..." + cfg["api_key"][-4:]) if len(cfg.get("api_key", "")) > 12 else "",
        "base_url": cfg.get("base_url", "https://api.openai.com/v1"),
        "model": cfg.get("model", "gpt-4o-mini"),
    }


@app.post("/api/agent/settings")
def save_agent_settings_endpoint(payload: AgentSettingsPayload) -> Dict[str, Any]:
    conn = get_conn()
    cfg = {
        "api_key": payload.api_key.strip(),
        "base_url": payload.base_url.strip().rstrip("/"),
        "model": payload.model.strip() or "gpt-4o-mini",
    }
    with conn:
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('agent_llm', ?)",
            (json.dumps(cfg),),
        )
    conn.close()
    return {"ok": True, "has_key": bool(cfg["api_key"])}


@app.get("/api/books/{book_id}/agent/messages")
def get_agent_messages(book_id: str) -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        "SELECT id, role, content, created_at FROM agent_messages WHERE book_id = ? ORDER BY id ASC",
        (book_id,),
    ).fetchall()
    conn.close()
    return {"messages": [dict(r) for r in rows]}


def _local_agent_reply(
    msg: str,
    book: Dict[str, Any],
    nearby_text: str,
    highlights: List[Dict[str, Any]],
    audio_notes: List[Dict[str, Any]],
    cards: List[Dict[str, Any]],
) -> str:
    low = msg.lower()
    if "карточ" in low:
        source_quote = highlights[0]["selected_text"] if highlights else nearby_text[:240]
        return (
            f"Сформулировал карточку по материалу книги «{book['title']}» и добавил её в раздел **Карточки**:\n\n"
            f"> {source_quote}\n\n"
            f"Вы можете открыть вкладку **Карточки** на верхней панели, чтобы переключить её в визуальный постер или отредактировать."
        )
    if "конспект" in low or "резюм" in low or "глав" in low:
        hl_lines = "\n".join(
            f"- «{h['selected_text'][:140]}…»" + (f" *(заметка: {h['note']})*" if h.get("note") else "")
            for h in highlights[:5]
        ) or "- Пока нет сохранённых выделений в этом разделе."
        an_lines = "\n".join(
            f"- 🎙 {a['transcript'][:150]}" for a in audio_notes[:3] if a.get("transcript")
        )
        res = (
            f"**Краткий конспект по текущему контексту («{book['title']}»):**\n\n"
            f"1. **Фокус фрагмента:** {nearby_text[:280]}…\n\n"
            f"2. **Ваши ключевые выделения ({len(highlights)}):**\n{hl_lines}\n"
        )
        if an_lines:
            res += f"\n3. **Ваши голосовые размышления ({len(audio_notes)}):**\n{an_lines}\n"
        return res

    if "аудио" in low or "голос" in low or "размышл" in low:
        if not audio_notes:
            return "По этой книге пока нет записанных аудиоразмышлений. Выделите любой абзац в тексте и нажмите **«Записать аудиозаметку»** или кнопку микрофона на верхней панели."
        items = "\n\n".join(
            f"- **Заметка `{a['id']}`** ({int(round(a['duration_sec']))} сек"
            + (f", к цитате `#{a['highlight_id']}`" if a.get("highlight_id") else "")
            + f"):\n  «{a.get('transcript') or 'Без текстовой расшифровки'}»"
            for a in audio_notes[:5]
        )
        return f"Я вижу ваши аудиоразмышления по книге «{book['title']}» и их расшифровки:\n\n{items}\n\nМогу превратить любую из этих мыслей в карточку или черновик поста — просто напишите: *«сделай карточку из аудиозаметки»*."

    if "клиент" in low or "пост" in low:
        tagged = [h for h in highlights if h.get("client_code") or h.get("tags")]
        if tagged:
            summary = "\n".join(
                f"- `#{h['id']}` ({h.get('client_code') or ', '.join(h.get('tags', []))}): «{h['selected_text'][:130]}…» — {h.get('note') or 'без комментария'}"
                for h in tagged[:5]
            )
            return f"Собрал отмеченные связки с кейсами и темами постов:\n\n{summary}\n\nВсе они также автоматически синхронизированы в Markdown-конспект книги."

    return (
        f"Я вижу контекст книги **«{book['title']}»** ({book['author']}): "
        f"выделений — **{len(highlights)}**, карточек — **{len(cards)}**, аудиоразмышлений — **{len(audio_notes)}**.\n\n"
        f"Опираясь на текущий фрагмент:\n> {nearby_text[:220]}…\n\n"
        f"Попробуйте команды:\n"
        f"- *«Собери конспект по моим выделениям»*\n"
        f"- *«Сделай карточку из последней мысли»*\n"
        f"- *«Разбери мои аудиоразмышления»*\n"
        f"- *«Покажи цитаты с кодами клиентов и идеями для постов»*\n\n"
        f"*(Для свободного глубокого диалога с внешней LLM можно подключить API-ключ через значок шестерёнки вверху чата.)*"
    )


@app.post("/api/books/{book_id}/agent/chat")
async def chat_with_agent(book_id: str, payload: AgentChatPayload) -> Dict[str, Any]:
    conn = get_conn()
    book_row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    if not book_row:
        conn.close()
        raise HTTPException(status_code=404, detail="Книга не найдена")

    book = row_to_dict(book_row)
    paras = conn.execute(
        "SELECT para_index, text FROM paragraphs WHERE book_id = ? AND para_index BETWEEN ? AND ? ORDER BY para_index ASC",
        (book_id, max(0, payload.current_paragraph - 2), payload.current_paragraph + 5),
    ).fetchall()
    nearby_text = "\n\n".join(r["text"] for r in paras)

    highlights = [
        row_to_dict(r)
        for r in conn.execute(
            "SELECT * FROM highlights WHERE book_id = ? ORDER BY created_at DESC LIMIT 15",
            (book_id,),
        ).fetchall()
    ]
    audio_notes = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM audio_notes WHERE book_id = ? ORDER BY created_at DESC LIMIT 10",
            (book_id,),
        ).fetchall()
    ]
    cards = [
        row_to_dict(r)
        for r in conn.execute(
            "SELECT * FROM cards WHERE book_id = ? ORDER BY created_at DESC LIMIT 10",
            (book_id,),
        ).fetchall()
    ]
    cfg = _get_agent_settings(conn)

    now = datetime.utcnow().isoformat()
    with conn:
        conn.execute(
            "INSERT INTO agent_messages (book_id, role, content, created_at) VALUES (?, 'user', ?, ?)",
            (book_id, payload.message, now),
        )

    created_card = None
    if "карточ" in payload.message.lower():
        card_text = highlights[0]["selected_text"] if highlights else (nearby_text.split("\n\n")[0][:280] if nearby_text else payload.message)
        cid = f"crd_{uuid.uuid4().hex[:6]}"
        gen = await generate_unique_card_artwork(card_text)
        art = gen["artwork_url"]
        with conn:
            conn.execute(
                """
                INSERT INTO cards (id, book_id, highlight_id, para_index, text, back_note, style, artwork_url, tags, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'poster', ?, '["#агент"]', ?)
                """,
                (
                    cid,
                    book_id,
                    highlights[0]["id"] if highlights else None,
                    payload.current_paragraph,
                    card_text,
                    f"Создано агентом по запросу: {payload.message[:80]}",
                    art,
                    now,
                ),
            )
        created_card = row_to_dict(conn.execute("SELECT * FROM cards WHERE id = ?", (cid,)).fetchone())
        sync_book_markdown(book_id)

    reply_text = ""
    if cfg.get("api_key"):
        sys_prompt = (
            f"Ты — персональный интеллектуальный агент «Гермес», встроенный в читалку книг.\n"
            f"Книга: «{book['title']}» ({book['author']}).\n"
            f"Текущий отрывок на экране:\n{nearby_text[:1800]}\n\n"
            f"Выделения и заметки читателя:\n"
            + "\n".join(
                f"- [#{h['id']}] «{h['selected_text'][:220]}» | заметка: {h.get('note','')} | клиент: {h.get('client_code','')}"
                for h in highlights[:10]
            )
            + "\n\nРасшифровки голосовых размышлений читателя:\n"
            + "\n".join(f"- [{a['id']}]: {a.get('transcript','')}" for a in audio_notes[:6])
            + "\n\nОтвечай вдумчиво, лаконично, на русском языке, помогая связывать прочитанное с практикой и идеями."
        )
        try:
            async with httpx.AsyncClient(timeout=25.0) as client:
                resp = await client.post(
                    f"{cfg['base_url']}/chat/completions",
                    headers={"Authorization": f"Bearer {cfg['api_key']}"},
                    json={
                        "model": cfg["model"],
                        "messages": [
                            {"role": "system", "content": sys_prompt},
                            {"role": "user", "content": payload.message},
                        ],
                        "temperature": 0.6,
                    },
                )
                resp.raise_for_status()
                data = resp.json()
                reply_text = data["choices"][0]["message"]["content"]
        except Exception as exc:
            reply_text = f"*(Не удалось обратиться к внешнему API: {exc}. Переключаюсь в локальный режим.)*\n\n" + _local_agent_reply(
                payload.message, book, nearby_text, highlights, audio_notes, cards
            )
    else:
        reply_text = _local_agent_reply(payload.message, book, nearby_text, highlights, audio_notes, cards)

    now2 = datetime.utcnow().isoformat()
    with conn:
        conn.execute(
            "INSERT INTO agent_messages (book_id, role, content, created_at) VALUES (?, 'assistant', ?, ?)",
            (book_id, reply_text, now2),
        )
    conn.close()
    return {"reply": reply_text, "created_card": created_card}


# ---------- Serve Compiled Frontend SPA ----------

if WEB_DIR.exists() and (WEB_DIR / "assets").exists():
    app.mount("/assets", StaticFiles(directory=str(WEB_DIR / "assets")), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str):
    if full_path.startswith("api/") or full_path.startswith("media/"):
        raise HTTPException(status_code=404, detail="Not found")
    target = WEB_DIR / full_path
    if full_path and target.exists() and target.is_file():
        headers = {"Cache-Control": "no-store"} if target.suffix.lower() in {".html", ".htm"} else None
        return FileResponse(str(target), headers=headers)
    index_file = WEB_DIR / "index.html"
    if index_file.exists():
        # Local installations frequently replace the UI while keeping the same
        # localhost URL. Do not let a browser reuse the previous SPA entry point.
        return FileResponse(str(index_file), headers={"Cache-Control": "no-store, no-cache, must-revalidate, max-age=0", "Pragma": "no-cache", "Expires": "0"})
    return PlainTextResponse("Frontend build not ready yet.", status_code=503)

"""Рефлексия — разгрузка мыслей: идеи, планы, заметки, инсайты и «задумки на
проверку» с трекингом статуса мини-эксперимента.

Самостоятельный раздел со своей таблицей `refl_entries` (см. database.py).
Может опционально ссылаться на сущности Биохакинга (bio_entities) через
JSON-поле `linked_entity_ids`, но не требует этого — работает независимо.

Поддерживает голосовую запись мысли: аудио сохраняется в data/refl_audio/ и
расшифровывается локальным faster-whisper (тот же движок, что в Читалке).

Все эндпоинты смонтированы в main.py под префиксом /api/reflection.
"""

import json
import uuid
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from .database import DATA_DIR, get_conn, row_to_dict_json
from .whisper_service import transcribe_audio_file

router = APIRouter(prefix="/api/reflection", tags=["reflection"])

AUDIO_DIR = DATA_DIR / "refl_audio"

ENTRY_JSON_FIELDS = ("linked_entity_ids",)

VALID_CATEGORIES = {"idea", "plan", "note", "insight", "totest"}

# Какие статусы допустимы для какой категории (используется только для
# подсказки на фронте через /meta; на бэке проверяем общий допустимый набор).
STATUS_BY_CATEGORY = {
    "idea": [""],
    "note": [""],
    "insight": [""],
    "plan": ["", "not_started", "in_progress", "done"],
    "totest": ["", "not_started", "trying", "worked", "failed"],
}
ALL_VALID_STATUSES = {s for opts in STATUS_BY_CATEGORY.values() for s in opts}


def now_iso() -> str:
    return datetime.utcnow().isoformat()


def new_id() -> str:
    return f"refl_{uuid.uuid4().hex[:12]}"


# ---------- Schemas ----------

class EntryPayload(BaseModel):
    category: str = "note"
    title: str = ""
    content: str = ""
    status: str = ""
    linked_entity_ids: List[str] = []
    pinned: bool = False


class EntryPatch(BaseModel):
    category: Optional[str] = None
    title: Optional[str] = None
    content: Optional[str] = None
    status: Optional[str] = None
    linked_entity_ids: Optional[List[str]] = None
    pinned: Optional[bool] = None


# ---------- Helpers ----------

def _entry_dict(row) -> Dict[str, Any]:
    d = row_to_dict_json(row, ENTRY_JSON_FIELDS)
    d["pinned"] = bool(d.get("pinned", 0))
    return d


def _validate_category(category: str) -> None:
    if category not in VALID_CATEGORIES:
        raise HTTPException(400, f"Недопустимая категория: {category}")


def _validate_status(status: str) -> None:
    if status not in ALL_VALID_STATUSES:
        raise HTTPException(400, f"Недопустимый статус: {status}")


# ---------- Meta ----------

@router.get("/meta")
def meta() -> Dict[str, Any]:
    return {
        "categories": [
            {"id": "idea", "label": "Идея", "icon": "💡"},
            {"id": "plan", "label": "План", "icon": "🗓️"},
            {"id": "note", "label": "Заметка", "icon": "📝"},
            {"id": "insight", "label": "Инсайт", "icon": "✨"},
            {"id": "totest", "label": "Задумка на проверку", "icon": "🧪"},
        ],
        "statuses_by_category": STATUS_BY_CATEGORY,
        "status_labels": {
            "not_started": "Не начато",
            "in_progress": "В процессе",
            "done": "Выполнено",
            "trying": "Пробую",
            "worked": "Сработало",
            "failed": "Не сработало",
        },
    }


# ---------- Entries ----------

@router.get("/entries")
def list_entries(
    category: Optional[str] = None,
    status: Optional[str] = None,
    q: Optional[str] = None,
    entity_id: Optional[str] = None,
    pinned: Optional[bool] = None,
):
    conn = get_conn()
    sql = "SELECT * FROM refl_entries WHERE 1=1"
    params: List[Any] = []
    if category:
        sql += " AND category = ?"
        params.append(category)
    if status is not None:
        sql += " AND status = ?"
        params.append(status)
    if entity_id:
        sql += " AND linked_entity_ids LIKE ?"
        params.append(f'%"{entity_id}"%')
    if pinned is not None:
        sql += " AND pinned = ?"
        params.append(1 if pinned else 0)
    if q:
        sql += " AND (title LIKE ? OR content LIKE ?)"
        like = f"%{q}%"
        params += [like, like]
    sql += " ORDER BY pinned DESC, created_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [_entry_dict(r) for r in rows]
    conn.close()
    return {"entries": out}


@router.post("/entries")
def create_entry(payload: EntryPayload):
    _validate_category(payload.category)
    _validate_status(payload.status)
    conn = get_conn()
    eid = new_id()
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO refl_entries
               (id, category, title, content, status, linked_entity_ids, audio_url, pinned, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (
                eid, payload.category, payload.title, payload.content, payload.status,
                json.dumps(payload.linked_entity_ids, ensure_ascii=False), "",
                1 if payload.pinned else 0, ts, ts,
            ),
        )
    row = conn.execute("SELECT * FROM refl_entries WHERE id = ?", (eid,)).fetchone()
    out = _entry_dict(row)
    conn.close()
    return out


@router.get("/entries/{entry_id}")
def get_entry(entry_id: str):
    conn = get_conn()
    row = conn.execute("SELECT * FROM refl_entries WHERE id = ?", (entry_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Запись не найдена")
    out = _entry_dict(row)
    conn.close()
    return out


@router.patch("/entries/{entry_id}")
def update_entry(entry_id: str, payload: EntryPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM refl_entries WHERE id = ?", (entry_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Запись не найдена")
    fields = payload.dict(exclude_unset=True)
    if "category" in fields:
        _validate_category(fields["category"])
    if "status" in fields:
        _validate_status(fields["status"])
    sets, params = [], []
    for k, v in fields.items():
        if k == "linked_entity_ids":
            sets.append("linked_entity_ids = ?")
            params.append(json.dumps(v, ensure_ascii=False))
        elif k == "pinned":
            sets.append("pinned = ?")
            params.append(1 if v else 0)
        else:
            sets.append(f"{k} = ?")
            params.append(v)
    sets.append("updated_at = ?")
    params.append(now_iso())
    params.append(entry_id)
    with conn:
        if sets:
            conn.execute(f"UPDATE refl_entries SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM refl_entries WHERE id = ?", (entry_id,)).fetchone()
    out = _entry_dict(row)
    conn.close()
    return out


@router.delete("/entries/{entry_id}")
def delete_entry(entry_id: str):
    conn = get_conn()
    row = conn.execute("SELECT audio_url FROM refl_entries WHERE id = ?", (entry_id,)).fetchone()
    with conn:
        conn.execute("DELETE FROM refl_entries WHERE id = ?", (entry_id,))
    conn.close()
    if row and row["audio_url"]:
        fname = row["audio_url"].rsplit("/", 1)[-1]
        fpath = AUDIO_DIR / fname
        fpath.unlink(missing_ok=True)
    return {"ok": True}


# ---------- Голосовая запись мысли ----------

@router.post("/voice")
async def create_voice_entry(
    audio: UploadFile = File(...),
    category: str = Form("note"),
    title: str = Form(""),
    linked_entity_ids: str = Form("[]"),
) -> Dict[str, Any]:
    _validate_category(category)
    try:
        entity_ids = json.loads(linked_entity_ids) if linked_entity_ids else []
    except (json.JSONDecodeError, TypeError):
        entity_ids = []

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    eid = new_id()
    ext = Path(audio.filename or "note.webm").suffix or ".webm"
    fname = f"{eid}{ext}"
    raw = await audio.read()
    if not raw:
        raise HTTPException(400, "Пустой аудиофайл")
    (AUDIO_DIR / fname).write_bytes(raw)
    audio_url = f"/media/refl_audio/{fname}"

    transcript = ""
    try:
        res = await transcribe_audio_file(AUDIO_DIR / fname)
        transcript = (res.get("transcript") or "").strip()
    except Exception:
        transcript = ""

    ts = now_iso()
    conn = get_conn()
    with conn:
        conn.execute(
            """INSERT INTO refl_entries
               (id, category, title, content, status, linked_entity_ids, audio_url, pinned, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,0,?,?)""",
            (
                eid, category, title, transcript, "",
                json.dumps(entity_ids, ensure_ascii=False), audio_url, ts, ts,
            ),
        )
    row = conn.execute("SELECT * FROM refl_entries WHERE id = ?", (eid,)).fetchone()
    out = _entry_dict(row)
    conn.close()
    return out


# ---------- Статистика ----------

@router.get("/stats")
def stats() -> Dict[str, Any]:
    conn = get_conn()
    by_category: Dict[str, int] = {}
    for r in conn.execute("SELECT category, COUNT(*) c FROM refl_entries GROUP BY category").fetchall():
        by_category[r["category"]] = r["c"]
    totest_by_status: Dict[str, int] = {}
    for r in conn.execute(
        "SELECT status, COUNT(*) c FROM refl_entries WHERE category = 'totest' GROUP BY status"
    ).fetchall():
        totest_by_status[r["status"] or "not_started"] = r["c"]
    plan_by_status: Dict[str, int] = {}
    for r in conn.execute(
        "SELECT status, COUNT(*) c FROM refl_entries WHERE category = 'plan' GROUP BY status"
    ).fetchall():
        plan_by_status[r["status"] or "not_started"] = r["c"]
    total = conn.execute("SELECT COUNT(*) c FROM refl_entries").fetchone()["c"]
    conn.close()
    return {
        "total": total,
        "by_category": by_category,
        "totest_by_status": totest_by_status,
        "plan_by_status": plan_by_status,
    }

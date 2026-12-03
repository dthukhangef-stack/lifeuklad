"""Обучение — учебная папка на каждую тему/курс: конспект, дневник,
ментальные карты, граф понятий, факт-карты с повторением (проверка знаний),
заметки на полях, аудиомысли.

Самостоятельный модуль со своими SQLite-таблицами (см. database.py):
  - learn_topics         — темы / курсы (верхний уровень)
  - learn_concepts       — понятия внутри темы (узлы графа "внутри темы")
  - learn_entries        — конспект / заметки (текстовое содержимое темы)
  - learn_entry_concepts — связь N:N «запись конспекта <-> понятие»
  - learn_margin_notes   — заметки на полях, привязанные к месту в конспекте
  - learn_audio_notes    — аудиомысли (голос + расшифровка faster-whisper)
  - learn_relations      — произвольные рёбра графа (темы <-> темы, понятия <-> понятия)
  - learn_fact_cards     — факт-карты с интервальным повторением (проверка знаний)
  - learn_mindmaps       — ментальные карты, по одной теме на карту
  - learn_diary          — дневник учебных сессий (дата, время, что пройдено)

Все эндпоинты смонтированы в main.py под префиксом /api/learning.
"""

import json
import uuid
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from pydantic import BaseModel

from .database import DATA_DIR, get_conn, row_to_dict_json
from .whisper_service import transcribe_audio_file

router = APIRouter(prefix="/api/learning", tags=["learning"])

AUDIO_DIR = DATA_DIR / "learn_audio"

TOPIC_JSON_FIELDS = ("tags",)
CONCEPT_JSON_FIELDS = ("tags",)
ENTRY_JSON_FIELDS = ("tags",)
CARD_JSON_FIELDS = ("tags",)
MINDMAP_JSON_FIELDS = ("data_json",)

VALID_TOPIC_STATUSES = {"not_started", "studying", "completed", "abandoned"}
VALID_ENTRY_TYPES = {"conspect", "note"}

# Интервалы повторения факт-карт (дни) по номеру "коробки" Лейтнера.
LEITNER_INTERVALS_DAYS = [0, 1, 3, 7, 16, 30]
MAX_BOX = len(LEITNER_INTERVALS_DAYS) - 1


def now_iso() -> str:
    return datetime.utcnow().isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


# ---------- Schemas ----------

class TopicPayload(BaseModel):
    name: str
    description: str = ""
    color: str = "#7691c9"
    icon: str = "🎓"
    status: str = "not_started"
    source_url: str = ""
    source_name: str = ""
    tags: List[str] = []


class TopicPatch(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    status: Optional[str] = None
    source_url: Optional[str] = None
    source_name: Optional[str] = None
    tags: Optional[List[str]] = None
    archived: Optional[bool] = None


class ConceptPayload(BaseModel):
    topic_id: str
    name: str
    description: str = ""
    color: str = "#9ab4e6"
    icon: str = "🔹"
    tags: List[str] = []


class ConceptPatch(BaseModel):
    name: Optional[str] = None
    description: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    tags: Optional[List[str]] = None


class EntryPayload(BaseModel):
    topic_id: str
    type: str = "conspect"
    title: str = ""
    content: str = ""
    content_html: str = ""
    tags: List[str] = []
    pinned: bool = False
    concept_ids: List[str] = []


class EntryPatch(BaseModel):
    type: Optional[str] = None
    title: Optional[str] = None
    content: Optional[str] = None
    content_html: Optional[str] = None
    tags: Optional[List[str]] = None
    pinned: Optional[bool] = None
    concept_ids: Optional[List[str]] = None


class MarginNotePayload(BaseModel):
    entry_id: str
    start_offset: int = 0
    end_offset: int = 0
    selected_text: str = ""
    note: str = ""


class MarginNotePatch(BaseModel):
    note: Optional[str] = None


class AudioTextPayload(BaseModel):
    topic_id: str
    title: str = ""
    transcript: str = ""
    comment: str = ""
    entry_id: Optional[str] = None


class RelationPayload(BaseModel):
    from_ref: str
    to_ref: str
    relation_type: str = "связано"
    note: str = ""


class FactCardPayload(BaseModel):
    topic_id: str
    concept_id: Optional[str] = None
    entry_id: Optional[str] = None
    front: str
    back: str = ""
    tags: List[str] = []


class FactCardPatch(BaseModel):
    front: Optional[str] = None
    back: Optional[str] = None
    tags: Optional[List[str]] = None
    concept_id: Optional[str] = None


class ReviewPayload(BaseModel):
    correct: bool


class MindmapPayload(BaseModel):
    topic_id: str
    title: str = "Новая карта"
    data_json: Dict[str, Any] = {"nodes": [], "edges": []}


class MindmapPatch(BaseModel):
    title: Optional[str] = None
    data_json: Optional[Dict[str, Any]] = None


class DiaryPayload(BaseModel):
    topic_id: str
    date_str: Optional[str] = None
    duration_min: int = 0
    covered: str = ""
    reflection: str = ""
    mood: Optional[int] = None


class DiaryPatch(BaseModel):
    date_str: Optional[str] = None
    duration_min: Optional[int] = None
    covered: Optional[str] = None
    reflection: Optional[str] = None
    mood: Optional[int] = None


# ---------- Helpers ----------

def _topic_entry_concept_ids(conn, entry_id: str) -> List[str]:
    rows = conn.execute(
        "SELECT concept_id FROM learn_entry_concepts WHERE entry_id = ?", (entry_id,)
    ).fetchall()
    return [r["concept_id"] for r in rows]


def _topic_dict(conn, row) -> Dict[str, Any]:
    d = row_to_dict_json(row, TOPIC_JSON_FIELDS)
    d["archived"] = bool(d.get("archived", 0))
    d["concepts_count"] = conn.execute(
        "SELECT COUNT(*) c FROM learn_concepts WHERE topic_id = ?", (d["id"],)
    ).fetchone()["c"]
    d["entries_count"] = conn.execute(
        "SELECT COUNT(*) c FROM learn_entries WHERE topic_id = ?", (d["id"],)
    ).fetchone()["c"]
    d["cards_count"] = conn.execute(
        "SELECT COUNT(*) c FROM learn_fact_cards WHERE topic_id = ?", (d["id"],)
    ).fetchone()["c"]
    d["total_minutes"] = conn.execute(
        "SELECT COALESCE(SUM(duration_min),0) s FROM learn_diary WHERE topic_id = ?", (d["id"],)
    ).fetchone()["s"]
    return d


def _entry_dict(conn, row) -> Dict[str, Any]:
    d = row_to_dict_json(row, ENTRY_JSON_FIELDS)
    d["pinned"] = bool(d.get("pinned", 0))
    d["concept_ids"] = _topic_entry_concept_ids(conn, d["id"])
    return d


def _validate_topic_status(status: str) -> None:
    if status not in VALID_TOPIC_STATUSES:
        raise HTTPException(400, f"Недопустимый статус темы: {status}")


# ---------- Topics ----------

@router.get("/topics")
def list_topics(status: Optional[str] = None, q: Optional[str] = None, archived: Optional[bool] = None):
    conn = get_conn()
    sql = "SELECT * FROM learn_topics WHERE 1=1"
    params: List[Any] = []
    if status:
        sql += " AND status = ?"
        params.append(status)
    if archived is not None:
        sql += " AND archived = ?"
        params.append(1 if archived else 0)
    if q:
        sql += " AND (name LIKE ? OR description LIKE ?)"
        like = f"%{q}%"
        params += [like, like]
    sql += " ORDER BY updated_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [_topic_dict(conn, r) for r in rows]
    conn.close()
    return {"topics": out}


@router.post("/topics")
def create_topic(payload: TopicPayload):
    _validate_topic_status(payload.status)
    conn = get_conn()
    tid = new_id("topic")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO learn_topics
               (id, name, description, color, icon, status, source_url, source_name, tags, archived, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,0,?,?)""",
            (
                tid, payload.name, payload.description, payload.color, payload.icon, payload.status,
                payload.source_url, payload.source_name, json.dumps(payload.tags, ensure_ascii=False), ts, ts,
            ),
        )
    row = conn.execute("SELECT * FROM learn_topics WHERE id = ?", (tid,)).fetchone()
    out = _topic_dict(conn, row)
    conn.close()
    return out


@router.get("/topics/{topic_id}")
def get_topic(topic_id: str):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_topics WHERE id = ?", (topic_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Тема не найдена")
    out = _topic_dict(conn, row)
    conn.close()
    return out


@router.patch("/topics/{topic_id}")
def update_topic(topic_id: str, payload: TopicPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_topics WHERE id = ?", (topic_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Тема не найдена")
    fields = payload.dict(exclude_unset=True)
    if "status" in fields:
        _validate_topic_status(fields["status"])
    sets, params = [], []
    for k, v in fields.items():
        if k == "tags":
            sets.append("tags = ?")
            params.append(json.dumps(v, ensure_ascii=False))
        elif k == "archived":
            sets.append("archived = ?")
            params.append(1 if v else 0)
        else:
            sets.append(f"{k} = ?")
            params.append(v)
    sets.append("updated_at = ?")
    params.append(now_iso())
    params.append(topic_id)
    with conn:
        conn.execute(f"UPDATE learn_topics SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM learn_topics WHERE id = ?", (topic_id,)).fetchone()
    out = _topic_dict(conn, row)
    conn.close()
    return out


@router.delete("/topics/{topic_id}")
def delete_topic(topic_id: str):
    conn = get_conn()
    with conn:
        conn.execute(
            "DELETE FROM learn_relations WHERE from_ref = ? OR to_ref = ?",
            (f"topic:{topic_id}", f"topic:{topic_id}"),
        )
        conn.execute("DELETE FROM learn_topics WHERE id = ?", (topic_id,))
    conn.close()
    return {"ok": True}


# ---------- Concepts (понятия внутри темы) ----------

@router.get("/concepts")
def list_concepts(topic_id: Optional[str] = None, q: Optional[str] = None):
    conn = get_conn()
    sql = "SELECT * FROM learn_concepts WHERE 1=1"
    params: List[Any] = []
    if topic_id:
        sql += " AND topic_id = ?"
        params.append(topic_id)
    if q:
        sql += " AND (name LIKE ? OR description LIKE ?)"
        like = f"%{q}%"
        params += [like, like]
    sql += " ORDER BY name COLLATE NOCASE ASC"
    rows = conn.execute(sql, params).fetchall()
    out = [row_to_dict_json(r, CONCEPT_JSON_FIELDS) for r in rows]
    conn.close()
    return {"concepts": out}


@router.post("/concepts")
def create_concept(payload: ConceptPayload):
    conn = get_conn()
    topic = conn.execute("SELECT id FROM learn_topics WHERE id = ?", (payload.topic_id,)).fetchone()
    if not topic:
        conn.close()
        raise HTTPException(404, "Тема не найдена")
    cid = new_id("concept")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO learn_concepts (id, topic_id, name, description, color, icon, tags, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (cid, payload.topic_id, payload.name, payload.description, payload.color, payload.icon,
             json.dumps(payload.tags, ensure_ascii=False), ts, ts),
        )
    row = conn.execute("SELECT * FROM learn_concepts WHERE id = ?", (cid,)).fetchone()
    out = row_to_dict_json(row, CONCEPT_JSON_FIELDS)
    conn.close()
    return out


@router.patch("/concepts/{concept_id}")
def update_concept(concept_id: str, payload: ConceptPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_concepts WHERE id = ?", (concept_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Понятие не найдено")
    fields = payload.dict(exclude_unset=True)
    sets, params = [], []
    for k, v in fields.items():
        if k == "tags":
            sets.append("tags = ?")
            params.append(json.dumps(v, ensure_ascii=False))
        else:
            sets.append(f"{k} = ?")
            params.append(v)
    sets.append("updated_at = ?")
    params.append(now_iso())
    params.append(concept_id)
    with conn:
        conn.execute(f"UPDATE learn_concepts SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM learn_concepts WHERE id = ?", (concept_id,)).fetchone()
    out = row_to_dict_json(row, CONCEPT_JSON_FIELDS)
    conn.close()
    return out


@router.delete("/concepts/{concept_id}")
def delete_concept(concept_id: str):
    conn = get_conn()
    with conn:
        conn.execute(
            "DELETE FROM learn_relations WHERE from_ref = ? OR to_ref = ?",
            (f"concept:{concept_id}", f"concept:{concept_id}"),
        )
        conn.execute("DELETE FROM learn_concepts WHERE id = ?", (concept_id,))
    conn.close()
    return {"ok": True}


# ---------- Entries (конспект / заметки) ----------

@router.get("/entries")
def list_entries(topic_id: Optional[str] = None, concept_id: Optional[str] = None, type: Optional[str] = None, q: Optional[str] = None):
    conn = get_conn()
    if concept_id:
        ids = [r["entry_id"] for r in conn.execute(
            "SELECT entry_id FROM learn_entry_concepts WHERE concept_id = ?", (concept_id,)
        ).fetchall()]
        if not ids:
            conn.close()
            return {"entries": []}
        placeholders = ",".join("?" * len(ids))
        sql = f"SELECT * FROM learn_entries WHERE id IN ({placeholders})"
        params: List[Any] = list(ids)
    else:
        sql = "SELECT * FROM learn_entries WHERE 1=1"
        params = []
    if topic_id:
        sql += " AND topic_id = ?"
        params.append(topic_id)
    if type:
        sql += " AND type = ?"
        params.append(type)
    if q:
        sql += " AND (title LIKE ? OR content LIKE ?)"
        like = f"%{q}%"
        params += [like, like]
    sql += " ORDER BY pinned DESC, updated_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [_entry_dict(conn, r) for r in rows]
    conn.close()
    return {"entries": out}


@router.post("/entries")
def create_entry(payload: EntryPayload):
    if payload.type not in VALID_ENTRY_TYPES:
        raise HTTPException(400, f"Недопустимый тип записи: {payload.type}")
    conn = get_conn()
    topic = conn.execute("SELECT id FROM learn_topics WHERE id = ?", (payload.topic_id,)).fetchone()
    if not topic:
        conn.close()
        raise HTTPException(404, "Тема не найдена")
    eid = new_id("lentry")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO learn_entries (id, topic_id, type, title, content, content_html, tags, pinned, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (eid, payload.topic_id, payload.type, payload.title, payload.content, payload.content_html,
             json.dumps(payload.tags, ensure_ascii=False), 1 if payload.pinned else 0, ts, ts),
        )
        for cid in payload.concept_ids:
            conn.execute(
                "INSERT OR IGNORE INTO learn_entry_concepts (entry_id, concept_id) VALUES (?, ?)", (eid, cid)
            )
    row = conn.execute("SELECT * FROM learn_entries WHERE id = ?", (eid,)).fetchone()
    out = _entry_dict(conn, row)
    conn.close()
    return out


@router.get("/entries/{entry_id}")
def get_entry(entry_id: str):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_entries WHERE id = ?", (entry_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Запись не найдена")
    out = _entry_dict(conn, row)
    out["margin_notes"] = [
        dict(r) for r in conn.execute(
            "SELECT * FROM learn_margin_notes WHERE entry_id = ? ORDER BY start_offset ASC", (entry_id,)
        ).fetchall()
    ]
    conn.close()
    return out


@router.patch("/entries/{entry_id}")
def update_entry(entry_id: str, payload: EntryPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_entries WHERE id = ?", (entry_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Запись не найдена")
    fields = payload.dict(exclude_unset=True)
    concept_ids = fields.pop("concept_ids", None)
    if "type" in fields and fields["type"] not in VALID_ENTRY_TYPES:
        conn.close()
        raise HTTPException(400, f"Недопустимый тип записи: {fields['type']}")
    sets, params = [], []
    for k, v in fields.items():
        if k == "tags":
            sets.append("tags = ?")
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
            conn.execute(f"UPDATE learn_entries SET {', '.join(sets)} WHERE id = ?", params)
        if concept_ids is not None:
            conn.execute("DELETE FROM learn_entry_concepts WHERE entry_id = ?", (entry_id,))
            for cid in concept_ids:
                conn.execute(
                    "INSERT OR IGNORE INTO learn_entry_concepts (entry_id, concept_id) VALUES (?, ?)", (entry_id, cid)
                )
    row = conn.execute("SELECT * FROM learn_entries WHERE id = ?", (entry_id,)).fetchone()
    out = _entry_dict(conn, row)
    conn.close()
    return out


@router.delete("/entries/{entry_id}")
def delete_entry(entry_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM learn_entries WHERE id = ?", (entry_id,))
    conn.close()
    return {"ok": True}


# ---------- Margin notes (заметки на полях конспекта) ----------

@router.post("/margin-notes")
def create_margin_note(payload: MarginNotePayload):
    conn = get_conn()
    entry = conn.execute("SELECT id FROM learn_entries WHERE id = ?", (payload.entry_id,)).fetchone()
    if not entry:
        conn.close()
        raise HTTPException(404, "Запись конспекта не найдена")
    mid = new_id("margin")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO learn_margin_notes (id, entry_id, start_offset, end_offset, selected_text, note, created_at)
               VALUES (?,?,?,?,?,?,?)""",
            (mid, payload.entry_id, payload.start_offset, payload.end_offset, payload.selected_text, payload.note, ts),
        )
    row = conn.execute("SELECT * FROM learn_margin_notes WHERE id = ?", (mid,)).fetchone()
    conn.close()
    return dict(row)


@router.patch("/margin-notes/{note_id}")
def update_margin_note(note_id: str, payload: MarginNotePatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_margin_notes WHERE id = ?", (note_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Заметка не найдена")
    if payload.note is not None:
        with conn:
            conn.execute("UPDATE learn_margin_notes SET note = ? WHERE id = ?", (payload.note, note_id))
    row = conn.execute("SELECT * FROM learn_margin_notes WHERE id = ?", (note_id,)).fetchone()
    conn.close()
    return dict(row)


@router.delete("/margin-notes/{note_id}")
def delete_margin_note(note_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM learn_margin_notes WHERE id = ?", (note_id,))
    conn.close()
    return {"ok": True}


# ---------- Аудиомысли ----------

@router.get("/audio")
def list_audio(topic_id: Optional[str] = None, entry_id: Optional[str] = None):
    conn = get_conn()
    sql = "SELECT * FROM learn_audio_notes WHERE 1=1"
    params: List[Any] = []
    if topic_id:
        sql += " AND topic_id = ?"
        params.append(topic_id)
    if entry_id:
        sql += " AND entry_id = ?"
        params.append(entry_id)
    sql += " ORDER BY created_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [dict(r) for r in rows]
    conn.close()
    return {"audio_notes": out}


@router.post("/audio")
async def create_audio_note(
    topic_id: str = Form(...),
    audio: UploadFile = File(...),
    entry_id: Optional[str] = Form(None),
    margin_note_id: Optional[str] = Form(None),
    title: str = Form(""),
    comment: str = Form(""),
) -> Dict[str, Any]:
    conn = get_conn()
    topic = conn.execute("SELECT id FROM learn_topics WHERE id = ?", (topic_id,)).fetchone()
    if not topic:
        conn.close()
        raise HTTPException(404, "Тема не найдена")

    AUDIO_DIR.mkdir(parents=True, exist_ok=True)
    aid = new_id("laudio")
    ext = Path(audio.filename or "thought.webm").suffix or ".webm"
    fname = f"{aid}{ext}"
    raw = await audio.read()
    if not raw:
        conn.close()
        raise HTTPException(400, "Пустой аудиофайл")
    (AUDIO_DIR / fname).write_bytes(raw)
    audio_url = f"/media/learn_audio/{fname}"

    transcript = ""
    duration_sec = 0.0
    try:
        res = await transcribe_audio_file(AUDIO_DIR / fname)
        transcript = (res.get("transcript") or "").strip()
        duration_sec = float(res.get("duration_sec") or 0)
    except Exception:
        pass

    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO learn_audio_notes
               (id, topic_id, entry_id, margin_note_id, audio_url, duration_sec, title, transcript, comment, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (aid, topic_id, entry_id, margin_note_id, audio_url, round(duration_sec, 1), title.strip(), transcript, comment.strip(), ts),
        )
    row = conn.execute("SELECT * FROM learn_audio_notes WHERE id = ?", (aid,)).fetchone()
    out = dict(row)
    conn.close()
    return out


@router.post("/audio/text")
def create_audio_text_note(payload: AudioTextPayload) -> Dict[str, Any]:
    if not any((payload.title.strip(), payload.transcript.strip(), payload.comment.strip())):
        raise HTTPException(400, "Добавьте название, расшифровку или комментарий")
    conn = get_conn()
    topic = conn.execute("SELECT id FROM learn_topics WHERE id = ?", (payload.topic_id,)).fetchone()
    if not topic:
        conn.close()
        raise HTTPException(404, "Тема не найдена")

    aid = new_id("laudio")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO learn_audio_notes
               (id, topic_id, entry_id, margin_note_id, audio_url, duration_sec, title, transcript, comment, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?)""",
            (aid, payload.topic_id, payload.entry_id, None, "", 0, payload.title.strip(), payload.transcript.strip(), payload.comment.strip(), ts),
        )
    row = conn.execute("SELECT * FROM learn_audio_notes WHERE id = ?", (aid,)).fetchone()
    out = dict(row)
    conn.close()
    return out


@router.delete("/audio/{audio_id}")
def delete_audio_note(audio_id: str):
    conn = get_conn()
    row = conn.execute("SELECT audio_url FROM learn_audio_notes WHERE id = ?", (audio_id,)).fetchone()
    with conn:
        conn.execute("DELETE FROM learn_audio_notes WHERE id = ?", (audio_id,))
    conn.close()
    if row and row["audio_url"]:
        fname = row["audio_url"].rsplit("/", 1)[-1]
        (AUDIO_DIR / fname).unlink(missing_ok=True)
    return {"ok": True}


# ---------- Relations / graph (внутри темы и между темами) ----------

@router.get("/relations")
def list_relations(ref: Optional[str] = None):
    conn = get_conn()
    if ref:
        rows = conn.execute(
            "SELECT * FROM learn_relations WHERE from_ref = ? OR to_ref = ? ORDER BY created_at DESC", (ref, ref)
        ).fetchall()
    else:
        rows = conn.execute("SELECT * FROM learn_relations ORDER BY created_at DESC").fetchall()
    out = [dict(r) for r in rows]
    conn.close()
    return {"relations": out}


@router.post("/relations")
def create_relation(payload: RelationPayload):
    conn = get_conn()
    rid = new_id("lrel")
    ts = now_iso()
    with conn:
        conn.execute(
            "INSERT INTO learn_relations (id, from_ref, to_ref, relation_type, note, created_at) VALUES (?,?,?,?,?,?)",
            (rid, payload.from_ref, payload.to_ref, payload.relation_type, payload.note, ts),
        )
    row = conn.execute("SELECT * FROM learn_relations WHERE id = ?", (rid,)).fetchone()
    conn.close()
    return dict(row)


@router.delete("/relations/{relation_id}")
def delete_relation(relation_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM learn_relations WHERE id = ?", (relation_id,))
    conn.close()
    return {"ok": True}


@router.get("/graph")
def get_graph(topic_id: Optional[str] = None):
    """Если topic_id передан — граф понятий внутри темы. Иначе — граф тем между собой."""
    conn = get_conn()
    nodes = []
    if topic_id:
        rows = conn.execute("SELECT * FROM learn_concepts WHERE topic_id = ?", (topic_id,)).fetchall()
        for r in rows:
            d = row_to_dict_json(r, CONCEPT_JSON_FIELDS)
            entries_count = conn.execute(
                "SELECT COUNT(*) c FROM learn_entry_concepts WHERE concept_id = ?", (d["id"],)
            ).fetchone()["c"]
            nodes.append({
                "ref": f"concept:{d['id']}", "id": d["id"], "label": d["name"],
                "node_kind": "concept", "color": d["color"], "icon": d["icon"], "weight": entries_count,
            })
    else:
        rows = conn.execute("SELECT * FROM learn_topics WHERE archived = 0").fetchall()
        for r in rows:
            d = _topic_dict(conn, r)
            nodes.append({
                "ref": f"topic:{d['id']}", "id": d["id"], "label": d["name"],
                "node_kind": "topic", "color": d["color"], "icon": d["icon"],
                "weight": d["entries_count"] + d["cards_count"],
            })
    node_refs = {n["ref"] for n in nodes}
    edges = []
    rel_rows = conn.execute("SELECT * FROM learn_relations").fetchall()
    for r in rel_rows:
        if r["from_ref"] in node_refs and r["to_ref"] in node_refs:
            edges.append({
                "id": r["id"], "source": r["from_ref"], "target": r["to_ref"],
                "relation_type": r["relation_type"], "note": r["note"],
            })
    conn.close()
    return {"nodes": nodes, "edges": edges}


# ---------- Fact cards + проверка знаний (интервальное повторение) ----------

@router.get("/cards")
def list_fact_cards(topic_id: Optional[str] = None, concept_id: Optional[str] = None, q: Optional[str] = None):
    conn = get_conn()
    sql = "SELECT * FROM learn_fact_cards WHERE 1=1"
    params: List[Any] = []
    if topic_id:
        sql += " AND topic_id = ?"
        params.append(topic_id)
    if concept_id:
        sql += " AND concept_id = ?"
        params.append(concept_id)
    if q:
        sql += " AND (front LIKE ? OR back LIKE ?)"
        like = f"%{q}%"
        params += [like, like]
    sql += " ORDER BY created_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [row_to_dict_json(r, CARD_JSON_FIELDS) for r in rows]
    conn.close()
    return {"cards": out}


@router.get("/cards/due")
def list_due_cards(topic_id: Optional[str] = None):
    """Карточки, которые пора повторить (next_review_at в прошлом или ещё не назначен)."""
    conn = get_conn()
    now = now_iso()
    sql = "SELECT * FROM learn_fact_cards WHERE (next_review_at IS NULL OR next_review_at <= ?)"
    params: List[Any] = [now]
    if topic_id:
        sql += " AND topic_id = ?"
        params.append(topic_id)
    sql += " ORDER BY next_review_at ASC NULLS FIRST, created_at ASC"
    try:
        rows = conn.execute(sql, params).fetchall()
    except Exception:
        # SQLite < 3.30 lacks "NULLS FIRST" — fallback without it
        sql2 = sql.replace(" NULLS FIRST", "")
        rows = conn.execute(sql2, params).fetchall()
    out = [row_to_dict_json(r, CARD_JSON_FIELDS) for r in rows]
    conn.close()
    return {"cards": out}


@router.post("/cards")
def create_fact_card(payload: FactCardPayload):
    conn = get_conn()
    tid = conn.execute("SELECT id FROM learn_topics WHERE id = ?", (payload.topic_id,)).fetchone()
    if not tid:
        conn.close()
        raise HTTPException(404, "Тема не найдена")
    cid = new_id("lcard")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO learn_fact_cards
               (id, topic_id, concept_id, entry_id, front, back, tags, box, next_review_at, created_at)
               VALUES (?,?,?,?,?,?,?,0,?,?)""",
            (cid, payload.topic_id, payload.concept_id, payload.entry_id, payload.front, payload.back,
             json.dumps(payload.tags, ensure_ascii=False), ts, ts),
        )
    row = conn.execute("SELECT * FROM learn_fact_cards WHERE id = ?", (cid,)).fetchone()
    out = row_to_dict_json(row, CARD_JSON_FIELDS)
    conn.close()
    return out


@router.patch("/cards/{card_id}")
def update_fact_card(card_id: str, payload: FactCardPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_fact_cards WHERE id = ?", (card_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Карточка не найдена")
    fields = payload.dict(exclude_unset=True)
    sets, params = [], []
    for k, v in fields.items():
        if k == "tags":
            sets.append("tags = ?")
            params.append(json.dumps(v, ensure_ascii=False))
        else:
            sets.append(f"{k} = ?")
            params.append(v)
    if sets:
        params.append(card_id)
        with conn:
            conn.execute(f"UPDATE learn_fact_cards SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM learn_fact_cards WHERE id = ?", (card_id,)).fetchone()
    out = row_to_dict_json(row, CARD_JSON_FIELDS)
    conn.close()
    return out


@router.post("/cards/{card_id}/review")
def review_fact_card(card_id: str, payload: ReviewPayload):
    """Оценка себя после переворота карточки — сдвигает интервал повторения."""
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_fact_cards WHERE id = ?", (card_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Карточка не найдена")
    box = row["box"] or 0
    if payload.correct:
        box = min(box + 1, MAX_BOX)
    else:
        box = 0
    next_review = (datetime.utcnow() + timedelta(days=LEITNER_INTERVALS_DAYS[box])).isoformat()
    with conn:
        conn.execute(
            "UPDATE learn_fact_cards SET box = ?, next_review_at = ? WHERE id = ?", (box, next_review, card_id)
        )
    row = conn.execute("SELECT * FROM learn_fact_cards WHERE id = ?", (card_id,)).fetchone()
    out = row_to_dict_json(row, CARD_JSON_FIELDS)
    conn.close()
    return out


@router.delete("/cards/{card_id}")
def delete_fact_card(card_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM learn_fact_cards WHERE id = ?", (card_id,))
    conn.close()
    return {"ok": True}


# ---------- Mindmaps ----------

@router.get("/mindmaps")
def list_mindmaps(topic_id: Optional[str] = None):
    conn = get_conn()
    sql = "SELECT id, topic_id, title, created_at, updated_at FROM learn_mindmaps WHERE 1=1"
    params: List[Any] = []
    if topic_id:
        sql += " AND topic_id = ?"
        params.append(topic_id)
    sql += " ORDER BY updated_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [dict(r) for r in rows]
    conn.close()
    return {"mindmaps": out}


@router.post("/mindmaps")
def create_mindmap(payload: MindmapPayload):
    conn = get_conn()
    tid = conn.execute("SELECT id FROM learn_topics WHERE id = ?", (payload.topic_id,)).fetchone()
    if not tid:
        conn.close()
        raise HTTPException(404, "Тема не найдена")
    mid = new_id("lmap")
    ts = now_iso()
    with conn:
        conn.execute(
            "INSERT INTO learn_mindmaps (id, topic_id, title, data_json, created_at, updated_at) VALUES (?,?,?,?,?,?)",
            (mid, payload.topic_id, payload.title, json.dumps(payload.data_json, ensure_ascii=False), ts, ts),
        )
    row = conn.execute("SELECT * FROM learn_mindmaps WHERE id = ?", (mid,)).fetchone()
    out = row_to_dict_json(row, MINDMAP_JSON_FIELDS)
    conn.close()
    return out


@router.get("/mindmaps/{map_id}")
def get_mindmap(map_id: str):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_mindmaps WHERE id = ?", (map_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Карта не найдена")
    out = row_to_dict_json(row, MINDMAP_JSON_FIELDS)
    conn.close()
    return out


@router.put("/mindmaps/{map_id}")
def save_mindmap(map_id: str, payload: MindmapPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_mindmaps WHERE id = ?", (map_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Карта не найдена")
    sets, params = [], []
    if payload.title is not None:
        sets.append("title = ?")
        params.append(payload.title)
    if payload.data_json is not None:
        sets.append("data_json = ?")
        params.append(json.dumps(payload.data_json, ensure_ascii=False))
    sets.append("updated_at = ?")
    params.append(now_iso())
    params.append(map_id)
    with conn:
        conn.execute(f"UPDATE learn_mindmaps SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM learn_mindmaps WHERE id = ?", (map_id,)).fetchone()
    out = row_to_dict_json(row, MINDMAP_JSON_FIELDS)
    conn.close()
    return out


@router.delete("/mindmaps/{map_id}")
def delete_mindmap(map_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM learn_mindmaps WHERE id = ?", (map_id,))
    conn.close()
    return {"ok": True}


# ---------- Diary (дневник учебных сессий) ----------

@router.get("/diary")
def list_diary(topic_id: Optional[str] = None, date_from: Optional[str] = None, date_to: Optional[str] = None):
    conn = get_conn()
    sql = "SELECT * FROM learn_diary WHERE 1=1"
    params: List[Any] = []
    if topic_id:
        sql += " AND topic_id = ?"
        params.append(topic_id)
    if date_from:
        sql += " AND date_str >= ?"
        params.append(date_from)
    if date_to:
        sql += " AND date_str <= ?"
        params.append(date_to)
    sql += " ORDER BY date_str DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [dict(r) for r in rows]
    conn.close()
    return {"diary": out}


@router.post("/diary")
def create_diary_entry(payload: DiaryPayload):
    conn = get_conn()
    tid = conn.execute("SELECT id FROM learn_topics WHERE id = ?", (payload.topic_id,)).fetchone()
    if not tid:
        conn.close()
        raise HTTPException(404, "Тема не найдена")
    did = new_id("ldiary")
    ts = now_iso()
    date_str = payload.date_str or ts[:10]
    with conn:
        conn.execute(
            """INSERT INTO learn_diary (id, topic_id, date_str, duration_min, covered, reflection, mood, created_at)
               VALUES (?,?,?,?,?,?,?,?)""",
            (did, payload.topic_id, date_str, payload.duration_min, payload.covered, payload.reflection, payload.mood, ts),
        )
    row = conn.execute("SELECT * FROM learn_diary WHERE id = ?", (did,)).fetchone()
    conn.close()
    return dict(row)


@router.patch("/diary/{diary_id}")
def update_diary_entry(diary_id: str, payload: DiaryPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM learn_diary WHERE id = ?", (diary_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Запись дневника не найдена")
    fields = payload.dict(exclude_unset=True)
    sets, params = [], []
    for k, v in fields.items():
        sets.append(f"{k} = ?")
        params.append(v)
    if sets:
        params.append(diary_id)
        with conn:
            conn.execute(f"UPDATE learn_diary SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM learn_diary WHERE id = ?", (diary_id,)).fetchone()
    conn.close()
    return dict(row)


@router.delete("/diary/{diary_id}")
def delete_diary_entry(diary_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM learn_diary WHERE id = ?", (diary_id,))
    conn.close()
    return {"ok": True}


# ---------- Stats ----------

@router.get("/stats")
def learning_stats() -> Dict[str, Any]:
    conn = get_conn()
    counts = {
        "topics": conn.execute("SELECT COUNT(*) c FROM learn_topics WHERE archived=0").fetchone()["c"],
        "concepts": conn.execute("SELECT COUNT(*) c FROM learn_concepts").fetchone()["c"],
        "entries": conn.execute("SELECT COUNT(*) c FROM learn_entries").fetchone()["c"],
        "cards": conn.execute("SELECT COUNT(*) c FROM learn_fact_cards").fetchone()["c"],
        "mindmaps": conn.execute("SELECT COUNT(*) c FROM learn_mindmaps").fetchone()["c"],
    }
    by_status = conn.execute(
        "SELECT status, COUNT(*) c FROM learn_topics WHERE archived=0 GROUP BY status"
    ).fetchall()
    counts["topics_by_status"] = {r["status"]: r["c"] for r in by_status}
    now = now_iso()
    counts["cards_due"] = conn.execute(
        "SELECT COUNT(*) c FROM learn_fact_cards WHERE next_review_at IS NULL OR next_review_at <= ?", (now,)
    ).fetchone()["c"]
    counts["total_minutes"] = conn.execute("SELECT COALESCE(SUM(duration_min),0) s FROM learn_diary").fetchone()["s"]
    week_ago = (datetime.utcnow() - timedelta(days=7)).isoformat()[:10]
    counts["minutes_last_7d"] = conn.execute(
        "SELECT COALESCE(SUM(duration_min),0) s FROM learn_diary WHERE date_str >= ?", (week_ago,)
    ).fetchone()["s"]
    conn.close()
    return counts

"""Быт — домашняя рутина: повторяющиеся дела (стирка/уборка/готовка) с
интервалом повторения и статусом «просрочено / сегодня / через N дней»,
доска идей и планов по обустройству комнаты (идея → в планах → сделано),
и список покупок.

Самостоятельный раздел со своими таблицами (см. database.py):
  - household_chores        — повторяющиеся дела
  - household_chore_log     — история выполнения дел
  - household_notes         — идеи/планы по комнате
  - household_shopping_items — список покупок

Все эндпоинты смонтированы в main.py под префиксом /api/household.
"""

import json
import uuid
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .database import get_conn, row_to_dict_json

router = APIRouter(prefix="/api/household", tags=["household"])

NOTE_JSON_FIELDS = ("tags",)

VALID_NOTE_STATUSES = {"idea", "planned", "done"}


def now_iso() -> str:
    return datetime.utcnow().isoformat()


def today_str() -> str:
    return date.today().isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def _chore_dict(row) -> Dict[str, Any]:
    d = dict(row)
    d["archived"] = bool(d.get("archived", 0))
    due = d.get("next_due_at") or today_str()
    try:
        delta = (date.fromisoformat(due) - date.today()).days
    except Exception:
        delta = 0
    d["days_until_due"] = delta
    d["due_state"] = "overdue" if delta < 0 else ("today" if delta == 0 else "upcoming")
    return d


def _note_dict(row) -> Dict[str, Any]:
    d = row_to_dict_json(row, NOTE_JSON_FIELDS)
    d["pinned"] = bool(d.get("pinned", 0))
    return d


def _shopping_dict(row) -> Dict[str, Any]:
    d = dict(row)
    d["done"] = bool(d.get("done", 0))
    return d


# ---------- Schemas ----------

class ChorePayload(BaseModel):
    name: str
    category: str = "другое"
    icon: str = "🧹"
    color: str = "#9ad1c9"
    recurrence_days: int = 7
    notes: str = ""
    last_done_at: Optional[str] = None


class ChorePatch(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    icon: Optional[str] = None
    color: Optional[str] = None
    recurrence_days: Optional[int] = None
    notes: Optional[str] = None
    archived: Optional[bool] = None


class NotePayload(BaseModel):
    title: str = ""
    content: str = ""
    category: str = "идея"
    status: str = "idea"
    tags: List[str] = []
    pinned: bool = False


class NotePatch(BaseModel):
    title: Optional[str] = None
    content: Optional[str] = None
    category: Optional[str] = None
    status: Optional[str] = None
    tags: Optional[List[str]] = None
    pinned: Optional[bool] = None


class ShoppingPayload(BaseModel):
    name: str
    note: str = ""
    category: str = "продукты"


class ShoppingPatch(BaseModel):
    name: Optional[str] = None
    note: Optional[str] = None
    category: Optional[str] = None
    done: Optional[bool] = None


# ---------- Дела (повторяющиеся) ----------

@router.get("/chores")
def list_chores(include_archived: bool = False) -> Dict[str, Any]:
    conn = get_conn()
    sql = "SELECT * FROM household_chores"
    if not include_archived:
        sql += " WHERE archived = 0"
    sql += " ORDER BY next_due_at ASC"
    rows = conn.execute(sql).fetchall()
    out = [_chore_dict(r) for r in rows]
    conn.close()
    return {"chores": out}


@router.post("/chores")
def create_chore(payload: ChorePayload) -> Dict[str, Any]:
    if payload.recurrence_days < 1:
        raise HTTPException(400, "Интервал повторения должен быть не меньше 1 дня")
    conn = get_conn()
    cid = new_id("chore")
    ts = now_iso()
    last_done = payload.last_done_at
    base = date.fromisoformat(last_done) if last_done else date.today()
    next_due = (base + timedelta(days=payload.recurrence_days)).isoformat() if last_done else date.today().isoformat()
    with conn:
        conn.execute(
            """INSERT INTO household_chores
               (id, name, category, icon, color, recurrence_days, last_done_at, next_due_at, notes, archived, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,0,?,?)""",
            (cid, payload.name, payload.category, payload.icon, payload.color, payload.recurrence_days,
             last_done, next_due, payload.notes, ts, ts),
        )
    row = conn.execute("SELECT * FROM household_chores WHERE id = ?", (cid,)).fetchone()
    conn.close()
    return _chore_dict(row)


@router.patch("/chores/{chore_id}")
def update_chore(chore_id: str, patch: ChorePatch) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM household_chores WHERE id = ?", (chore_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Дело не найдено")
    fields = patch.dict(exclude_unset=True)
    if "recurrence_days" in fields and (fields["recurrence_days"] or 0) < 1:
        conn.close()
        raise HTTPException(400, "Интервал повторения должен быть не меньше 1 дня")
    if fields:
        sets = ", ".join(f"{k} = ?" for k in fields)
        vals = list(fields.values())
        with conn:
            conn.execute(f"UPDATE household_chores SET {sets}, updated_at = ? WHERE id = ?", (*vals, now_iso(), chore_id))
    row = conn.execute("SELECT * FROM household_chores WHERE id = ?", (chore_id,)).fetchone()
    conn.close()
    return _chore_dict(row)


@router.post("/chores/{chore_id}/done")
def mark_chore_done(chore_id: str) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT * FROM household_chores WHERE id = ?", (chore_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Дело не найдено")
    ts = now_iso()
    today = today_str()
    next_due = (date.today() + timedelta(days=row["recurrence_days"])).isoformat()
    with conn:
        conn.execute(
            "UPDATE household_chores SET last_done_at = ?, next_due_at = ?, updated_at = ? WHERE id = ?",
            (today, next_due, ts, chore_id),
        )
        conn.execute(
            "INSERT INTO household_chore_log (id, chore_id, done_at) VALUES (?,?,?)",
            (new_id("chorelog"), chore_id, ts),
        )
    row = conn.execute("SELECT * FROM household_chores WHERE id = ?", (chore_id,)).fetchone()
    conn.close()
    return _chore_dict(row)


@router.delete("/chores/{chore_id}")
def delete_chore(chore_id: str) -> Dict[str, Any]:
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM household_chores WHERE id = ?", (chore_id,))
    conn.close()
    return {"ok": True}


@router.get("/chores/{chore_id}/log")
def chore_log(chore_id: str) -> Dict[str, Any]:
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM household_chore_log WHERE chore_id = ? ORDER BY done_at DESC LIMIT 50", (chore_id,)
    ).fetchall()
    out = [dict(r) for r in rows]
    conn.close()
    return {"log": out}


# ---------- Идеи и планы по комнате ----------

@router.get("/notes")
def list_notes(status: Optional[str] = None, category: Optional[str] = None, q: Optional[str] = None) -> Dict[str, Any]:
    conn = get_conn()
    sql = "SELECT * FROM household_notes WHERE 1=1"
    params: List[Any] = []
    if status:
        sql += " AND status = ?"
        params.append(status)
    if category:
        sql += " AND category = ?"
        params.append(category)
    if q:
        sql += " AND (title LIKE ? OR content LIKE ?)"
        params.extend([f"%{q}%", f"%{q}%"])
    sql += " ORDER BY pinned DESC, updated_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [_note_dict(r) for r in rows]
    conn.close()
    return {"notes": out}


@router.post("/notes")
def create_note(payload: NotePayload) -> Dict[str, Any]:
    if payload.status not in VALID_NOTE_STATUSES:
        raise HTTPException(400, f"Недопустимый статус: {payload.status}")
    conn = get_conn()
    nid = new_id("hnote")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO household_notes
               (id, title, content, category, status, tags, pinned, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            (nid, payload.title, payload.content, payload.category, payload.status,
             json.dumps(payload.tags, ensure_ascii=False), int(payload.pinned), ts, ts),
        )
    row = conn.execute("SELECT * FROM household_notes WHERE id = ?", (nid,)).fetchone()
    conn.close()
    return _note_dict(row)


@router.patch("/notes/{note_id}")
def update_note(note_id: str, patch: NotePatch) -> Dict[str, Any]:
    if patch.status is not None and patch.status not in VALID_NOTE_STATUSES:
        raise HTTPException(400, f"Недопустимый статус: {patch.status}")
    conn = get_conn()
    row = conn.execute("SELECT id FROM household_notes WHERE id = ?", (note_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Заметка не найдена")
    fields = patch.dict(exclude_unset=True)
    if "tags" in fields:
        fields["tags"] = json.dumps(fields["tags"], ensure_ascii=False)
    if "pinned" in fields:
        fields["pinned"] = int(fields["pinned"])
    if fields:
        sets = ", ".join(f"{k} = ?" for k in fields)
        vals = list(fields.values())
        with conn:
            conn.execute(f"UPDATE household_notes SET {sets}, updated_at = ? WHERE id = ?", (*vals, now_iso(), note_id))
    row = conn.execute("SELECT * FROM household_notes WHERE id = ?", (note_id,)).fetchone()
    conn.close()
    return _note_dict(row)


@router.delete("/notes/{note_id}")
def delete_note(note_id: str) -> Dict[str, Any]:
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM household_notes WHERE id = ?", (note_id,))
    conn.close()
    return {"ok": True}


# ---------- Список покупок ----------

@router.get("/shopping")
def list_shopping(done: Optional[bool] = None) -> Dict[str, Any]:
    conn = get_conn()
    sql = "SELECT * FROM household_shopping_items"
    params: List[Any] = []
    if done is not None:
        sql += " WHERE done = ?"
        params.append(int(done))
    sql += " ORDER BY done ASC, created_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [_shopping_dict(r) for r in rows]
    conn.close()
    return {"items": out}


@router.post("/shopping")
def create_shopping_item(payload: ShoppingPayload) -> Dict[str, Any]:
    conn = get_conn()
    sid = new_id("shop")
    ts = now_iso()
    with conn:
        conn.execute(
            "INSERT INTO household_shopping_items (id, name, note, category, done, created_at) VALUES (?,?,?,?,0,?)",
            (sid, payload.name, payload.note, payload.category, ts),
        )
    row = conn.execute("SELECT * FROM household_shopping_items WHERE id = ?", (sid,)).fetchone()
    conn.close()
    return _shopping_dict(row)


@router.patch("/shopping/{item_id}")
def update_shopping_item(item_id: str, patch: ShoppingPatch) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT id FROM household_shopping_items WHERE id = ?", (item_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Покупка не найдена")
    fields = patch.dict(exclude_unset=True)
    if "done" in fields:
        fields["done"] = int(fields["done"])
    if fields:
        sets = ", ".join(f"{k} = ?" for k in fields)
        vals = list(fields.values())
        with conn:
            conn.execute(f"UPDATE household_shopping_items SET {sets} WHERE id = ?", (*vals, item_id))
    row = conn.execute("SELECT * FROM household_shopping_items WHERE id = ?", (item_id,)).fetchone()
    conn.close()
    return _shopping_dict(row)


@router.delete("/shopping/{item_id}")
def delete_shopping_item(item_id: str) -> Dict[str, Any]:
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM household_shopping_items WHERE id = ?", (item_id,))
    conn.close()
    return {"ok": True}


@router.delete("/shopping/clear-done")
def clear_done_shopping() -> Dict[str, Any]:
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM household_shopping_items WHERE done = 1")
    conn.close()
    return {"ok": True}


# ---------- Статистика ----------

@router.get("/stats")
def stats() -> Dict[str, Any]:
    conn = get_conn()
    chores = conn.execute("SELECT * FROM household_chores WHERE archived = 0").fetchall()
    chores_d = [_chore_dict(r) for r in chores]
    overdue = sum(1 for c in chores_d if c["due_state"] == "overdue")
    due_today = sum(1 for c in chores_d if c["due_state"] == "today")
    notes_by_status: Dict[str, int] = {}
    for r in conn.execute("SELECT status, COUNT(*) as cnt FROM household_notes GROUP BY status").fetchall():
        notes_by_status[r["status"]] = r["cnt"]
    shopping_pending = conn.execute("SELECT COUNT(*) as cnt FROM household_shopping_items WHERE done = 0").fetchone()["cnt"]
    conn.close()
    return {
        "chores_total": len(chores_d),
        "chores_overdue": overdue,
        "chores_due_today": due_today,
        "notes_total": sum(notes_by_status.values()),
        "notes_by_status": notes_by_status,
        "shopping_pending": shopping_pending,
    }

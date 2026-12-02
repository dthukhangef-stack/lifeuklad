"""Биохакинг · База знаний — второй «мозг» рядом с Читалкой.

Самостоятельный модуль со своими SQLite-таблицами (см. database.py):
  - bio_entities        — темы / вещества / протоколы / симптомы / цели (узлы графа)
  - bio_entries         — записи базы знаний: ответы ИИ, материалы, ссылки, видео, отчёты, заметки
  - bio_entry_entities  — связь N:N «запись <-> сущность» (по каким темам/веществам она распределена)
  - bio_relations       — произвольные рёбра графа между любыми узлами (сущность или запись)
  - bio_intake_logs     — дневник приёма веществ (календарь)
  - bio_fact_cards      — атомарные факт-карты (как флеш-карточки)
  - bio_mindmaps        — произвольные ментальные карты (узлы + рёбра с координатами)

Все эндпоинты смонтированы в main.py под префиксом /api/bio.
"""

import io
import json
import uuid
import zipfile
from datetime import datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse, StreamingResponse
from pydantic import BaseModel, Field

from .bio_vault_sync import VAULT_DIR, export_json_dump, sync_bio_vault
from .database import get_conn, row_to_dict_json

router = APIRouter(prefix="/api/bio", tags=["biohacking"])

ENTITY_JSON_FIELDS = ("aliases", "tags")
ENTRY_JSON_FIELDS = ("tags",)
INTAKE_JSON_FIELDS = ("effects",)
CARD_JSON_FIELDS = ("tags",)
MINDMAP_JSON_FIELDS = ("data_json",)

VALID_ENTITY_KINDS = {"substance", "topic", "protocol", "symptom", "goal"}
VALID_ENTRY_TYPES = {"ai_answer", "material", "link", "video", "report", "note", "fact"}


def now_iso() -> str:
    return datetime.utcnow().isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


# ---------- Schemas ----------

class EntityPayload(BaseModel):
    kind: str = "topic"
    name: str
    aliases: List[str] = []
    description: str = ""
    color: str = "#6fae8f"
    icon: str = "🧬"
    default_unit: str = "мг"
    default_dose: Optional[float] = None
    tags: List[str] = []


class EntityPatch(BaseModel):
    kind: Optional[str] = None
    name: Optional[str] = None
    aliases: Optional[List[str]] = None
    description: Optional[str] = None
    color: Optional[str] = None
    icon: Optional[str] = None
    default_unit: Optional[str] = None
    default_dose: Optional[float] = None
    tags: Optional[List[str]] = None
    archived: Optional[bool] = None


class EntryPayload(BaseModel):
    type: str = "note"
    title: str = ""
    content: str = ""
    source_url: str = ""
    source_name: str = ""
    rating: int = 0
    tags: List[str] = []
    pinned: bool = False
    entity_ids: List[str] = []


class EntryPatch(BaseModel):
    type: Optional[str] = None
    title: Optional[str] = None
    content: Optional[str] = None
    source_url: Optional[str] = None
    source_name: Optional[str] = None
    rating: Optional[int] = None
    tags: Optional[List[str]] = None
    pinned: Optional[bool] = None
    entity_ids: Optional[List[str]] = None


class RelationPayload(BaseModel):
    from_ref: str
    to_ref: str
    relation_type: str = "связано"
    note: str = ""


class IntakePayload(BaseModel):
    entity_id: Optional[str] = None
    substance_name: str = ""
    dose: Optional[float] = None
    unit: str = ""
    taken_at: Optional[str] = None
    route: str = "перорально"
    stack_id: str = ""
    mood_before: Optional[int] = None
    mood_after: Optional[int] = None
    effects: List[str] = []
    side_effects: str = ""
    notes: str = ""


class IntakePatch(BaseModel):
    entity_id: Optional[str] = None
    substance_name: Optional[str] = None
    dose: Optional[float] = None
    unit: Optional[str] = None
    taken_at: Optional[str] = None
    route: Optional[str] = None
    stack_id: Optional[str] = None
    mood_before: Optional[int] = None
    mood_after: Optional[int] = None
    effects: Optional[List[str]] = None
    side_effects: Optional[str] = None
    notes: Optional[str] = None


class FactCardPayload(BaseModel):
    entity_id: Optional[str] = None
    entry_id: Optional[str] = None
    front: str
    back: str = ""
    tags: List[str] = []
    artwork_url: Optional[str] = None


class FactCardPatch(BaseModel):
    entity_id: Optional[str] = None
    entry_id: Optional[str] = None
    front: Optional[str] = None
    back: Optional[str] = None
    tags: Optional[List[str]] = None
    artwork_url: Optional[str] = None
    box: Optional[int] = None


class MindmapPayload(BaseModel):
    title: str = "Новая карта"
    data_json: Dict[str, Any] = Field(default_factory=lambda: {"nodes": [], "edges": []})


class MindmapPatch(BaseModel):
    title: Optional[str] = None
    data_json: Optional[Dict[str, Any]] = None


# ---------- Helpers ----------

def _entity_entry_ids(conn, entity_id: str) -> List[str]:
    rows = conn.execute(
        "SELECT entry_id FROM bio_entry_entities WHERE entity_id = ?", (entity_id,)
    ).fetchall()
    return [r["entry_id"] for r in rows]


def _entry_entity_ids(conn, entry_id: str) -> List[str]:
    rows = conn.execute(
        "SELECT entity_id FROM bio_entry_entities WHERE entry_id = ?", (entry_id,)
    ).fetchall()
    return [r["entity_id"] for r in rows]


def _entity_dict(conn, row) -> Dict[str, Any]:
    d = row_to_dict_json(row, ENTITY_JSON_FIELDS)
    d["archived"] = bool(d.get("archived", 0))
    d["entries_count"] = conn.execute(
        "SELECT COUNT(*) c FROM bio_entry_entities WHERE entity_id = ?", (d["id"],)
    ).fetchone()["c"]
    d["intake_count"] = conn.execute(
        "SELECT COUNT(*) c FROM bio_intake_logs WHERE entity_id = ?", (d["id"],)
    ).fetchone()["c"]
    return d


def _entry_dict(conn, row) -> Dict[str, Any]:
    d = row_to_dict_json(row, ENTRY_JSON_FIELDS)
    d["pinned"] = bool(d.get("pinned", 0))
    d["entity_ids"] = _entry_entity_ids(conn, d["id"])
    return d


# ---------- Entities (темы / вещества / протоколы / симптомы / цели) ----------

@router.get("/entities")
def list_entities(kind: Optional[str] = None, q: Optional[str] = None, archived: Optional[bool] = None):
    conn = get_conn()
    sql = "SELECT * FROM bio_entities WHERE 1=1"
    params: List[Any] = []
    if kind:
        sql += " AND kind = ?"
        params.append(kind)
    if archived is not None:
        sql += " AND archived = ?"
        params.append(1 if archived else 0)
    if q:
        sql += " AND (name LIKE ? OR description LIKE ? OR aliases LIKE ?)"
        like = f"%{q}%"
        params += [like, like, like]
    sql += " ORDER BY name COLLATE NOCASE ASC"
    rows = conn.execute(sql, params).fetchall()
    out = [_entity_dict(conn, r) for r in rows]
    conn.close()
    return {"entities": out}


@router.post("/entities")
def create_entity(payload: EntityPayload):
    if payload.kind not in VALID_ENTITY_KINDS:
        raise HTTPException(400, f"Недопустимый тип сущности: {payload.kind}")
    conn = get_conn()
    eid = new_id("ent")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO bio_entities
               (id, kind, name, aliases, description, color, icon, default_unit, default_dose, tags, archived, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,0,?,?)""",
            (
                eid, payload.kind, payload.name, json.dumps(payload.aliases, ensure_ascii=False),
                payload.description, payload.color, payload.icon, payload.default_unit,
                payload.default_dose, json.dumps(payload.tags, ensure_ascii=False), ts, ts,
            ),
        )
    row = conn.execute("SELECT * FROM bio_entities WHERE id = ?", (eid,)).fetchone()
    out = _entity_dict(conn, row)
    conn.close()
    return out


@router.get("/entities/{entity_id}")
def get_entity(entity_id: str):
    conn = get_conn()
    row = conn.execute("SELECT * FROM bio_entities WHERE id = ?", (entity_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Сущность не найдена")
    out = _entity_dict(conn, row)
    conn.close()
    return out


@router.patch("/entities/{entity_id}")
def update_entity(entity_id: str, payload: EntityPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM bio_entities WHERE id = ?", (entity_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Сущность не найдена")
    fields = payload.dict(exclude_unset=True)
    if "kind" in fields and fields["kind"] not in VALID_ENTITY_KINDS:
        conn.close()
        raise HTTPException(400, f"Недопустимый тип сущности: {fields['kind']}")
    sets, params = [], []
    for k, v in fields.items():
        if k in ("aliases", "tags"):
            sets.append(f"{k} = ?")
            params.append(json.dumps(v, ensure_ascii=False))
        elif k == "archived":
            sets.append("archived = ?")
            params.append(1 if v else 0)
        else:
            sets.append(f"{k} = ?")
            params.append(v)
    sets.append("updated_at = ?")
    params.append(now_iso())
    params.append(entity_id)
    with conn:
        conn.execute(f"UPDATE bio_entities SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM bio_entities WHERE id = ?", (entity_id,)).fetchone()
    out = _entity_dict(conn, row)
    conn.close()
    return out


@router.delete("/entities/{entity_id}")
def delete_entity(entity_id: str):
    conn = get_conn()
    with conn:
        conn.execute(
            "DELETE FROM bio_relations WHERE from_ref = ? OR to_ref = ?",
            (f"entity:{entity_id}", f"entity:{entity_id}"),
        )
        conn.execute("DELETE FROM bio_entities WHERE id = ?", (entity_id,))
    conn.close()
    return {"ok": True}


# ---------- Entries (ответы ИИ / материалы / ссылки / видео / отчёты / заметки) ----------

@router.get("/entries")
def list_entries(
    type: Optional[str] = None,
    entity_id: Optional[str] = None,
    q: Optional[str] = None,
    pinned: Optional[bool] = None,
):
    conn = get_conn()
    if entity_id:
        ids = _entity_entry_ids(conn, entity_id)
        if not ids:
            conn.close()
            return {"entries": []}
        placeholders = ",".join("?" * len(ids))
        sql = f"SELECT * FROM bio_entries WHERE id IN ({placeholders})"
        params: List[Any] = list(ids)
    else:
        sql = "SELECT * FROM bio_entries WHERE 1=1"
        params = []
    if type:
        sql += " AND type = ?"
        params.append(type)
    if pinned is not None:
        sql += " AND pinned = ?"
        params.append(1 if pinned else 0)
    if q:
        sql += " AND (title LIKE ? OR content LIKE ? OR tags LIKE ? OR source_name LIKE ?)"
        like = f"%{q}%"
        params += [like, like, like, like]
    sql += " ORDER BY pinned DESC, created_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [_entry_dict(conn, r) for r in rows]
    conn.close()
    return {"entries": out}


@router.post("/entries")
def create_entry(payload: EntryPayload):
    if payload.type not in VALID_ENTRY_TYPES:
        raise HTTPException(400, f"Недопустимый тип записи: {payload.type}")
    conn = get_conn()
    eid = new_id("entry")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO bio_entries
               (id, type, title, content, source_url, source_name, rating, tags, pinned, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            (
                eid, payload.type, payload.title, payload.content, payload.source_url,
                payload.source_name, payload.rating, json.dumps(payload.tags, ensure_ascii=False),
                1 if payload.pinned else 0, ts, ts,
            ),
        )
        for ent_id in payload.entity_ids:
            conn.execute(
                "INSERT OR IGNORE INTO bio_entry_entities (entry_id, entity_id) VALUES (?, ?)",
                (eid, ent_id),
            )
    row = conn.execute("SELECT * FROM bio_entries WHERE id = ?", (eid,)).fetchone()
    out = _entry_dict(conn, row)
    conn.close()
    return out


@router.get("/entries/{entry_id}")
def get_entry(entry_id: str):
    conn = get_conn()
    row = conn.execute("SELECT * FROM bio_entries WHERE id = ?", (entry_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Запись не найдена")
    out = _entry_dict(conn, row)
    conn.close()
    return out


@router.patch("/entries/{entry_id}")
def update_entry(entry_id: str, payload: EntryPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM bio_entries WHERE id = ?", (entry_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Запись не найдена")
    fields = payload.dict(exclude_unset=True)
    entity_ids = fields.pop("entity_ids", None)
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
            conn.execute(f"UPDATE bio_entries SET {', '.join(sets)} WHERE id = ?", params)
        if entity_ids is not None:
            conn.execute("DELETE FROM bio_entry_entities WHERE entry_id = ?", (entry_id,))
            for ent_id in entity_ids:
                conn.execute(
                    "INSERT OR IGNORE INTO bio_entry_entities (entry_id, entity_id) VALUES (?, ?)",
                    (entry_id, ent_id),
                )
    row = conn.execute("SELECT * FROM bio_entries WHERE id = ?", (entry_id,)).fetchone()
    out = _entry_dict(conn, row)
    conn.close()
    return out


@router.delete("/entries/{entry_id}")
def delete_entry(entry_id: str):
    conn = get_conn()
    with conn:
        conn.execute(
            "DELETE FROM bio_relations WHERE from_ref = ? OR to_ref = ?",
            (f"entry:{entry_id}", f"entry:{entry_id}"),
        )
        conn.execute("DELETE FROM bio_entries WHERE id = ?", (entry_id,))
    conn.close()
    return {"ok": True}


# ---------- Relations (граф связей) ----------

@router.get("/relations")
def list_relations(ref: Optional[str] = None):
    conn = get_conn()
    if ref:
        rows = conn.execute(
            "SELECT * FROM bio_relations WHERE from_ref = ? OR to_ref = ? ORDER BY created_at DESC",
            (ref, ref),
        ).fetchall()
    else:
        rows = conn.execute("SELECT * FROM bio_relations ORDER BY created_at DESC").fetchall()
    out = [dict(r) for r in rows]
    conn.close()
    return {"relations": out}


@router.post("/relations")
def create_relation(payload: RelationPayload):
    conn = get_conn()
    rid = new_id("rel")
    ts = now_iso()
    with conn:
        conn.execute(
            "INSERT INTO bio_relations (id, from_ref, to_ref, relation_type, note, created_at) VALUES (?,?,?,?,?,?)",
            (rid, payload.from_ref, payload.to_ref, payload.relation_type, payload.note, ts),
        )
    row = conn.execute("SELECT * FROM bio_relations WHERE id = ?", (rid,)).fetchone()
    conn.close()
    return dict(row)


@router.delete("/relations/{relation_id}")
def delete_relation(relation_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM bio_relations WHERE id = ?", (relation_id,))
    conn.close()
    return {"ok": True}


def _ref_label(conn, ref: str) -> Dict[str, Any]:
    kind, _, rid = ref.partition(":")
    if kind == "entity":
        row = conn.execute("SELECT * FROM bio_entities WHERE id = ?", (rid,)).fetchone()
        if row:
            return {"ref": ref, "label": row["name"], "node_kind": row["kind"], "color": row["color"], "icon": row["icon"]}
    elif kind == "entry":
        row = conn.execute("SELECT * FROM bio_entries WHERE id = ?", (rid,)).fetchone()
        if row:
            return {"ref": ref, "label": row["title"] or row["type"], "node_kind": f"entry:{row['type']}", "color": "#8891a8", "icon": "📄"}
    return {"ref": ref, "label": ref, "node_kind": "unknown", "color": "#666", "icon": "•"}


@router.get("/graph")
def get_graph(kind: Optional[str] = None):
    """Собирает узлы (сущности + при необходимости записи) и рёбра для визуализации графа."""
    conn = get_conn()
    ent_rows = conn.execute("SELECT * FROM bio_entities WHERE archived = 0").fetchall()
    nodes = []
    for r in ent_rows:
        d = _entity_dict(conn, r)
        nodes.append({
            "ref": f"entity:{d['id']}",
            "id": d["id"],
            "label": d["name"],
            "node_kind": d["kind"],
            "color": d["color"],
            "icon": d["icon"],
            "weight": d["entries_count"] + d["intake_count"],
        })
    node_refs = {n["ref"] for n in nodes}
    edges = []
    rel_rows = conn.execute("SELECT * FROM bio_relations").fetchall()
    for r in rel_rows:
        if r["from_ref"] in node_refs and r["to_ref"] in node_refs:
            edges.append({
                "id": r["id"],
                "source": r["from_ref"],
                "target": r["to_ref"],
                "relation_type": r["relation_type"],
                "note": r["note"],
            })
    # Implicit co-occurrence edges: entities that share a knowledge entry are "related"
    cross = conn.execute(
        """SELECT a.entity_id AS e1, b.entity_id AS e2, COUNT(*) c,
                  GROUP_CONCAT(a.entry_id) AS entry_ids
           FROM bio_entry_entities a JOIN bio_entry_entities b
           ON a.entry_id = b.entry_id AND a.entity_id < b.entity_id
           GROUP BY a.entity_id, b.entity_id"""
    ).fetchall()
    explicit_pairs = {tuple(sorted((e["source"].split(":")[1], e["target"].split(":")[1]))) for e in edges}
    for r in cross:
        pair = tuple(sorted((r["e1"], r["e2"])))
        if pair in explicit_pairs:
            continue
        if f"entity:{r['e1']}" in node_refs and f"entity:{r['e2']}" in node_refs:
            edges.append({
                "id": f"cooc_{r['e1']}_{r['e2']}",
                "source": f"entity:{r['e1']}",
                "target": f"entity:{r['e2']}",
                "relation_type": "общий материал",
                "note": f"Связаны через {r['c']} общих записей",
                "implicit": True,
                "weight": r["c"],
                "entry_ids": [entry_id for entry_id in (r["entry_ids"] or "").split(",") if entry_id],
            })
    conn.close()
    return {"nodes": nodes, "edges": edges}


# ---------- Intake diary (дневник приёма веществ + календарь) ----------

@router.get("/intake")
def list_intake(date_from: Optional[str] = None, date_to: Optional[str] = None, entity_id: Optional[str] = None):
    conn = get_conn()
    sql = "SELECT * FROM bio_intake_logs WHERE 1=1"
    params: List[Any] = []
    if date_from:
        sql += " AND taken_at >= ?"
        params.append(date_from)
    if date_to:
        sql += " AND taken_at <= ?"
        params.append(date_to)
    if entity_id:
        sql += " AND entity_id = ?"
        params.append(entity_id)
    sql += " ORDER BY taken_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [row_to_dict_json(r, INTAKE_JSON_FIELDS) for r in rows]
    # attach entity display info (name/color/icon) for convenience in the UI
    ent_cache: Dict[str, Any] = {}
    for d in out:
        eid = d.get("entity_id")
        if eid:
            if eid not in ent_cache:
                er = conn.execute("SELECT name, color, icon FROM bio_entities WHERE id=?", (eid,)).fetchone()
                ent_cache[eid] = dict(er) if er else None
            info = ent_cache[eid]
            if info:
                d["entity_name"] = info["name"]
                d["entity_color"] = info["color"]
                d["entity_icon"] = info["icon"]
    conn.close()
    return {"intake": out}


@router.get("/intake/calendar")
def intake_calendar(month: str):
    """month = 'YYYY-MM' -> {date: [{entity_name, dose, unit}, ...]}"""
    conn = get_conn()
    rows = conn.execute(
        "SELECT * FROM bio_intake_logs WHERE taken_at LIKE ? ORDER BY taken_at ASC", (f"{month}%",)
    ).fetchall()
    by_day: Dict[str, List[Dict[str, Any]]] = {}
    for r in rows:
        d = row_to_dict_json(r, INTAKE_JSON_FIELDS)
        day = (d["taken_at"] or "")[:10]
        name = d.get("substance_name") or ""
        if d.get("entity_id"):
            er = conn.execute("SELECT name, color, icon FROM bio_entities WHERE id=?", (d["entity_id"],)).fetchone()
            if er:
                name = er["name"]
                d["entity_color"] = er["color"]
                d["entity_icon"] = er["icon"]
        d["display_name"] = name
        by_day.setdefault(day, []).append(d)
    conn.close()
    return {"month": month, "days": by_day}


@router.post("/intake")
def create_intake(payload: IntakePayload):
    conn = get_conn()
    iid = new_id("intake")
    ts = now_iso()
    taken_at = payload.taken_at or ts
    with conn:
        conn.execute(
            """INSERT INTO bio_intake_logs
               (id, entity_id, substance_name, dose, unit, taken_at, route, stack_id,
                mood_before, mood_after, effects, side_effects, notes, created_at)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)""",
            (
                iid, payload.entity_id, payload.substance_name, payload.dose, payload.unit,
                taken_at, payload.route, payload.stack_id, payload.mood_before, payload.mood_after,
                json.dumps(payload.effects, ensure_ascii=False), payload.side_effects, payload.notes, ts,
            ),
        )
    row = conn.execute("SELECT * FROM bio_intake_logs WHERE id = ?", (iid,)).fetchone()
    out = row_to_dict_json(row, INTAKE_JSON_FIELDS)
    conn.close()
    return out


@router.patch("/intake/{intake_id}")
def update_intake(intake_id: str, payload: IntakePatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM bio_intake_logs WHERE id = ?", (intake_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Запись дневника не найдена")
    fields = payload.dict(exclude_unset=True)
    sets, params = [], []
    for k, v in fields.items():
        if k == "effects":
            sets.append("effects = ?")
            params.append(json.dumps(v, ensure_ascii=False))
        else:
            sets.append(f"{k} = ?")
            params.append(v)
    if sets:
        params.append(intake_id)
        with conn:
            conn.execute(f"UPDATE bio_intake_logs SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM bio_intake_logs WHERE id = ?", (intake_id,)).fetchone()
    out = row_to_dict_json(row, INTAKE_JSON_FIELDS)
    conn.close()
    return out


@router.delete("/intake/{intake_id}")
def delete_intake(intake_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM bio_intake_logs WHERE id = ?", (intake_id,))
    conn.close()
    return {"ok": True}


# ---------- Fact cards (атомарные факт-карты) ----------

@router.get("/cards")
def list_fact_cards(entity_id: Optional[str] = None, entry_id: Optional[str] = None, q: Optional[str] = None):
    conn = get_conn()
    sql = "SELECT * FROM bio_fact_cards WHERE 1=1"
    params: List[Any] = []
    if entity_id:
        sql += " AND entity_id = ?"
        params.append(entity_id)
    if entry_id:
        sql += " AND entry_id = ?"
        params.append(entry_id)
    if q:
        sql += " AND (front LIKE ? OR back LIKE ?)"
        like = f"%{q}%"
        params += [like, like]
    sql += " ORDER BY created_at DESC"
    rows = conn.execute(sql, params).fetchall()
    out = [row_to_dict_json(r, CARD_JSON_FIELDS) for r in rows]
    conn.close()
    return {"cards": out}


@router.post("/cards")
def create_fact_card(payload: FactCardPayload):
    conn = get_conn()
    cid = new_id("card")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO bio_fact_cards
               (id, entity_id, entry_id, front, back, tags, artwork_url, box, next_review_at, created_at)
               VALUES (?,?,?,?,?,?,?,0,?,?)""",
            (
                cid, payload.entity_id, payload.entry_id, payload.front, payload.back,
                json.dumps(payload.tags, ensure_ascii=False), payload.artwork_url, ts, ts,
            ),
        )
    row = conn.execute("SELECT * FROM bio_fact_cards WHERE id = ?", (cid,)).fetchone()
    out = row_to_dict_json(row, CARD_JSON_FIELDS)
    conn.close()
    return out


@router.patch("/cards/{card_id}")
def update_fact_card(card_id: str, payload: FactCardPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM bio_fact_cards WHERE id = ?", (card_id,)).fetchone()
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
            conn.execute(f"UPDATE bio_fact_cards SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM bio_fact_cards WHERE id = ?", (card_id,)).fetchone()
    out = row_to_dict_json(row, CARD_JSON_FIELDS)
    conn.close()
    return out


@router.delete("/cards/{card_id}")
def delete_fact_card(card_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM bio_fact_cards WHERE id = ?", (card_id,))
    conn.close()
    return {"ok": True}


# ---------- Mindmaps (ментальные карты) ----------

@router.get("/mindmaps")
def list_mindmaps():
    conn = get_conn()
    rows = conn.execute("SELECT id, title, created_at, updated_at FROM bio_mindmaps ORDER BY updated_at DESC").fetchall()
    out = [dict(r) for r in rows]
    conn.close()
    return {"mindmaps": out}


@router.post("/mindmaps")
def create_mindmap(payload: MindmapPayload):
    conn = get_conn()
    mid = new_id("map")
    ts = now_iso()
    with conn:
        conn.execute(
            "INSERT INTO bio_mindmaps (id, title, data_json, created_at, updated_at) VALUES (?,?,?,?,?)",
            (mid, payload.title, json.dumps(payload.data_json, ensure_ascii=False), ts, ts),
        )
    row = conn.execute("SELECT * FROM bio_mindmaps WHERE id = ?", (mid,)).fetchone()
    out = row_to_dict_json(row, MINDMAP_JSON_FIELDS)
    conn.close()
    return out


@router.get("/mindmaps/{map_id}")
def get_mindmap(map_id: str):
    conn = get_conn()
    row = conn.execute("SELECT * FROM bio_mindmaps WHERE id = ?", (map_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Карта не найдена")
    out = row_to_dict_json(row, MINDMAP_JSON_FIELDS)
    conn.close()
    return out


@router.put("/mindmaps/{map_id}")
def save_mindmap(map_id: str, payload: MindmapPatch):
    conn = get_conn()
    row = conn.execute("SELECT * FROM bio_mindmaps WHERE id = ?", (map_id,)).fetchone()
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
        conn.execute(f"UPDATE bio_mindmaps SET {', '.join(sets)} WHERE id = ?", params)
    row = conn.execute("SELECT * FROM bio_mindmaps WHERE id = ?", (map_id,)).fetchone()
    out = row_to_dict_json(row, MINDMAP_JSON_FIELDS)
    conn.close()
    return out


@router.delete("/mindmaps/{map_id}")
def delete_mindmap(map_id: str):
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM bio_mindmaps WHERE id = ?", (map_id,))
    conn.close()
    return {"ok": True}


# ---------- Global search & stats ----------

@router.get("/search")
def global_search(q: str):
    conn = get_conn()
    like = f"%{q}%"
    ent_rows = conn.execute(
        "SELECT * FROM bio_entities WHERE name LIKE ? OR description LIKE ? OR aliases LIKE ? LIMIT 20",
        (like, like, like),
    ).fetchall()
    entry_rows = conn.execute(
        "SELECT * FROM bio_entries WHERE title LIKE ? OR content LIKE ? OR tags LIKE ? LIMIT 30",
        (like, like, like),
    ).fetchall()
    card_rows = conn.execute(
        "SELECT * FROM bio_fact_cards WHERE front LIKE ? OR back LIKE ? LIMIT 20", (like, like)
    ).fetchall()
    out = {
        "entities": [_entity_dict(conn, r) for r in ent_rows],
        "entries": [_entry_dict(conn, r) for r in entry_rows],
        "cards": [row_to_dict_json(r, CARD_JSON_FIELDS) for r in card_rows],
    }
    conn.close()
    return out


@router.get("/stats")
def bio_stats():
    conn = get_conn()
    counts = {
        "entities": conn.execute("SELECT COUNT(*) c FROM bio_entities WHERE archived=0").fetchone()["c"],
        "substances": conn.execute("SELECT COUNT(*) c FROM bio_entities WHERE kind='substance' AND archived=0").fetchone()["c"],
        "entries": conn.execute("SELECT COUNT(*) c FROM bio_entries").fetchone()["c"],
        "cards": conn.execute("SELECT COUNT(*) c FROM bio_fact_cards").fetchone()["c"],
        "mindmaps": conn.execute("SELECT COUNT(*) c FROM bio_mindmaps").fetchone()["c"],
        "relations": conn.execute("SELECT COUNT(*) c FROM bio_relations").fetchone()["c"],
    }
    by_type = conn.execute("SELECT type, COUNT(*) c FROM bio_entries GROUP BY type").fetchall()
    counts["entries_by_type"] = {r["type"]: r["c"] for r in by_type}

    week_ago = (datetime.utcnow() - timedelta(days=7)).isoformat()
    counts["intake_last_7d"] = conn.execute(
        "SELECT COUNT(*) c FROM bio_intake_logs WHERE taken_at >= ?", (week_ago,)
    ).fetchone()["c"]

    today = datetime.utcnow().date().isoformat()
    today_rows = conn.execute(
        "SELECT * FROM bio_intake_logs WHERE taken_at LIKE ? ORDER BY taken_at ASC", (f"{today}%",)
    ).fetchall()
    today_list = []
    for r in today_rows:
        d = row_to_dict_json(r, INTAKE_JSON_FIELDS)
        if d.get("entity_id"):
            er = conn.execute("SELECT name, icon FROM bio_entities WHERE id=?", (d["entity_id"],)).fetchone()
            if er:
                d["entity_name"] = er["name"]
                d["entity_icon"] = er["icon"]
        today_list.append(d)
    counts["today_intake"] = today_list

    recent_entries = conn.execute("SELECT * FROM bio_entries ORDER BY created_at DESC LIMIT 6").fetchall()
    counts["recent_entries"] = [_entry_dict(conn, r) for r in recent_entries]
    conn.close()
    return counts


# ---------- Экспорт / бэкап ----------

@router.post("/export/vault")
def export_vault():
    """Перегенерирует человекочитаемый Markdown-бэкап в data/bio_vault/."""
    result = sync_bio_vault()
    return result


@router.get("/export/json")
def export_json():
    """Полный JSON-снимок всей базы знаний Биохакинга — для скачивания/переноса."""
    data = export_json_dump()
    filename = f"biohacking_export_{datetime.utcnow().strftime('%Y%m%d_%H%M')}.json"
    return JSONResponse(
        content=data,
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/export/zip")
def export_zip():
    """Markdown-бэкап (data/bio_vault) + JSON-снимок одним zip-файлом для скачивания."""
    sync_bio_vault()
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as zf:
        for path in VAULT_DIR.rglob("*"):
            if path.is_file():
                zf.write(path, arcname=str(path.relative_to(VAULT_DIR.parent)))
    buf.seek(0)
    filename = f"biohacking_export_{datetime.utcnow().strftime('%Y%m%d_%H%M')}.zip"
    return StreamingResponse(
        buf,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )

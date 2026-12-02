"""Экспорт/бэкап раздела «Биохакинг» в читаемые Markdown-файлы — по аналогии
с `vault_sync.py` у Читалки. Результат кладётся в `data/bio_vault/` и его
можно открыть хоть в Obsidian, хоть просто в проводнике — это человекочитаемая
копия всей базы знаний, независимая от SQLite."""

import json
import re
import shutil
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List

from .database import DATA_DIR, get_conn, row_to_dict_json

VAULT_DIR = DATA_DIR / "bio_vault"

KIND_FOLDERS = {
    "substance": "Вещества",
    "topic": "Темы",
    "protocol": "Протоколы",
    "symptom": "Симптомы",
    "goal": "Цели",
}
TYPE_LABELS = {
    "ai_answer": "Ответы ИИ",
    "material": "Материалы",
    "link": "Ссылки",
    "video": "Видео",
    "report": "Отчёты",
    "note": "Заметки",
    "fact": "Факты",
}


def _slugify(s: str, fallback: str) -> str:
    s = re.sub(r"[^\w\s-]", "", s, flags=re.U).strip().lower()
    s = re.sub(r"[-\s]+", "-", s)
    return (s[:60] or fallback)


def _clean_dir(path: Path) -> None:
    if path.exists():
        shutil.rmtree(path)
    path.mkdir(parents=True, exist_ok=True)


def _dump_all(conn) -> Dict[str, Any]:
    entities = [row_to_dict_json(r, ("aliases", "tags")) for r in conn.execute("SELECT * FROM bio_entities").fetchall()]
    entries = [row_to_dict_json(r, ("tags",)) for r in conn.execute("SELECT * FROM bio_entries").fetchall()]
    links = [dict(r) for r in conn.execute("SELECT * FROM bio_entry_entities").fetchall()]
    relations = [dict(r) for r in conn.execute("SELECT * FROM bio_relations").fetchall()]
    intake = [row_to_dict_json(r, ("effects",)) for r in conn.execute("SELECT * FROM bio_intake_logs").fetchall()]
    cards = [row_to_dict_json(r, ("tags",)) for r in conn.execute("SELECT * FROM bio_fact_cards").fetchall()]
    mindmaps = [row_to_dict_json(r, ("data_json",)) for r in conn.execute("SELECT * FROM bio_mindmaps").fetchall()]
    for e in entries:
        e["entity_ids"] = [l["entity_id"] for l in links if l["entry_id"] == e["id"]]
    return {
        "exported_at": datetime.utcnow().isoformat(),
        "entities": entities,
        "entries": entries,
        "relations": relations,
        "intake_logs": intake,
        "fact_cards": cards,
        "mindmaps": mindmaps,
    }


def export_json_dump() -> Dict[str, Any]:
    conn = get_conn()
    data = _dump_all(conn)
    conn.close()
    return data


def sync_bio_vault() -> Dict[str, Any]:
    """Полностью перегенерирует data/bio_vault/ из текущего состояния БД."""
    conn = get_conn()
    data = _dump_all(conn)
    entities_by_id = {e["id"]: e for e in data["entities"]}
    _clean_dir(VAULT_DIR)
    file_count = 0

    # ---- Темы и вещества ----
    for e in data["entities"]:
        folder = VAULT_DIR / "Темы и вещества" / KIND_FOLDERS.get(e["kind"], "Прочее")
        folder.mkdir(parents=True, exist_ok=True)
        lines = [f"# {e['icon']} {e['name']}", ""]
        if e["aliases"]:
            lines.append(f"**Синонимы:** {', '.join(e['aliases'])}  ")
        if e["tags"]:
            lines.append(f"**Теги:** {', '.join('#' + t for t in e['tags'])}  ")
        if e["kind"] == "substance":
            lines.append(f"**Доза по умолчанию:** {e.get('default_dose') or '—'} {e.get('default_unit','')}  ")
        lines.append("")
        if e["description"]:
            lines.append(e["description"])
            lines.append("")

        linked_entries = [en for en in data["entries"] if e["id"] in en.get("entity_ids", [])]
        if linked_entries:
            lines.append("## Записи базы знаний")
            lines.append("")
            for en in linked_entries:
                lines.append(f"- **[{TYPE_LABELS.get(en['type'], en['type'])}]** {en['title'] or en['content'][:60]}")
            lines.append("")

        rels = [r for r in data["relations"] if r["from_ref"] == f"entity:{e['id']}" or r["to_ref"] == f"entity:{e['id']}"]
        if rels:
            lines.append("## Связи")
            lines.append("")
            for r in rels:
                other_ref = r["to_ref"] if r["from_ref"] == f"entity:{e['id']}" else r["from_ref"]
                other_id = other_ref.split(":", 1)[1] if ":" in other_ref else other_ref
                other = entities_by_id.get(other_id)
                other_name = other["name"] if other else other_ref
                lines.append(f"- {r['relation_type']} → **{other_name}**" + (f" _({r['note']})_" if r.get("note") else ""))
            lines.append("")

        if e["kind"] == "substance":
            logs = [i for i in data["intake_logs"] if i.get("entity_id") == e["id"]]
            if logs:
                lines.append(f"## Дневник приёма ({len(logs)})")
                lines.append("")
                lines.append("| Дата | Доза | Способ | Самочувствие до→после | Заметка |")
                lines.append("|---|---|---|---|---|")
                for i in sorted(logs, key=lambda x: x["taken_at"], reverse=True)[:200]:
                    mood = f"{i.get('mood_before') or '—'}→{i.get('mood_after') or '—'}"
                    lines.append(
                        f"| {i['taken_at'][:16].replace('T', ' ')} | {i.get('dose') or '—'} {i.get('unit','')} | {i.get('route','')} | {mood} | {i.get('notes','')} |"
                    )
                lines.append("")

        fname = _slugify(e["name"], e["id"]) + ".md"
        (folder / fname).write_text("\n".join(lines), encoding="utf-8")
        file_count += 1

    # ---- База знаний (все записи, сгруппированные по типу) ----
    for en in data["entries"]:
        folder = VAULT_DIR / "База знаний" / TYPE_LABELS.get(en["type"], "Прочее")
        folder.mkdir(parents=True, exist_ok=True)
        lines = [f"# {en['title'] or '(без названия)'}", ""]
        meta = [f"создано: {en['created_at'][:10]}"]
        if en.get("source_name"):
            meta.append(f"источник: {en['source_name']}")
        lines.append(f"_{' · '.join(meta)}_")
        lines.append("")
        if en.get("source_url"):
            lines.append(f"🔗 {en['source_url']}")
            lines.append("")
        lines.append(en["content"] or "")
        lines.append("")
        linked = [entities_by_id[eid]["name"] for eid in en.get("entity_ids", []) if eid in entities_by_id]
        if linked:
            lines.append(f"**Темы/вещества:** {', '.join(linked)}")
        if en["tags"]:
            lines.append(f"**Теги:** {', '.join('#' + t for t in en['tags'])}")
        fname = _slugify(en["title"] or en["id"], en["id"]) + ".md"
        (folder / fname).write_text("\n".join(lines), encoding="utf-8")
        file_count += 1

    # ---- Дневник приёма по месяцам ----
    by_month: Dict[str, List[Dict[str, Any]]] = {}
    for i in data["intake_logs"]:
        month = i["taken_at"][:7]
        by_month.setdefault(month, []).append(i)
    if by_month:
        folder = VAULT_DIR / "Дневник приёма"
        folder.mkdir(parents=True, exist_ok=True)
        for month, logs in by_month.items():
            lines = [f"# Дневник приёма — {month}", "", "| Дата | Вещество | Доза | Способ | Эффекты | Заметка |", "|---|---|---|---|---|---|"]
            for i in sorted(logs, key=lambda x: x["taken_at"]):
                name = entities_by_id.get(i.get("entity_id"), {}).get("name") if i.get("entity_id") else None
                name = name or i.get("substance_name") or "—"
                effects = ", ".join(i.get("effects") or [])
                lines.append(
                    f"| {i['taken_at'][:16].replace('T',' ')} | {name} | {i.get('dose') or '—'} {i.get('unit','')} | {i.get('route','')} | {effects} | {i.get('notes','')} |"
                )
            (folder / f"{month}.md").write_text("\n".join(lines), encoding="utf-8")
            file_count += 1

    # ---- Факт-карты ----
    if data["fact_cards"]:
        lines = ["# Факт-карты", ""]
        for c in data["fact_cards"]:
            lines.append(f"## {c['front']}")
            if c.get("back"):
                lines.append(c["back"])
            lines.append("")
        (VAULT_DIR / "Факт-карты.md").write_text("\n".join(lines), encoding="utf-8")
        file_count += 1

    # ---- Полный JSON-снимок на всякий случай ----
    (VAULT_DIR / "_full_export.json").write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    file_count += 1

    return {"path": str(VAULT_DIR), "files": file_count, "exported_at": data["exported_at"]}

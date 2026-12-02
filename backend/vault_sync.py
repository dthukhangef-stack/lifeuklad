import json
import re
from pathlib import Path
from typing import Any, Dict, List
from .database import get_conn, row_to_dict

VAULT_DIR = Path(__file__).resolve().parent.parent / "data" / "vault"


def _slugify(s: str) -> str:
    s = re.sub(r"[^\w\s-]", "", s, flags=re.U).strip().lower()
    s = re.sub(r"[-\s]+", "-", s)
    return s[:60] or "book"


def sync_book_markdown(book_id: str) -> str:
    """Export book highlights, comments, cards, and voice-note transcripts to Markdown."""
    conn = get_conn()
    book_row = conn.execute("SELECT * FROM books WHERE id = ?", (book_id,)).fetchone()
    if not book_row:
        conn.close()
        return ""

    book = row_to_dict(book_row)
    highlights = [
        row_to_dict(r)
        for r in conn.execute(
            "SELECT * FROM highlights WHERE book_id = ? ORDER BY para_index ASC, created_at ASC",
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
    audio_notes = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM audio_notes WHERE book_id = ? ORDER BY created_at DESC",
            (book_id,),
        ).fetchall()
    ]
    conn.close()

    lines: List[str] = [
        f"# {book['title']}",
        f"**Автор:** {book['author']}  ",
        f"**Статус:** {book['status']} · **Прогресс:** {book['progress_pct']}%  ",
        "",
    ]

    if cards:
        lines.append("## Карточки (Ключевые мысли)")
        lines.append("")
        for c in cards:
            lines.append(f"- **{c['text']}**")
            if c.get("back_note"):
                lines.append(f"  - *Размышление:* {c['back_note']}")
        lines.append("")

    if highlights:
        lines.append("## Выделения и цитаты")
        lines.append("")
        for h in highlights:
            meta_bits = [f"`#{h['id']}`", f"цвет: {h['color']}"]
            if h.get("client_code"):
                meta_bits.append(f"клиент: `{h['client_code']}`")
            if h.get("tags"):
                meta_bits.extend(f"#{t.lstrip('#')}" for t in h["tags"])
            lines.append(f"### Цитата ({' · '.join(meta_bits)})")
            lines.append(f"> {h['selected_text']}")
            if h.get("note"):
                lines.append(f"\n**Комментарий:** {h['note']}")
            lines.append("")

    if audio_notes:
        lines.append("## Аудиоразмышления (Расшифровки)")
        lines.append("")
        for a in audio_notes:
            ref = f" · к цитате `#{a['highlight_id']}`" if a.get("highlight_id") else ""
            lines.append(f"### Аудиозаметка `{a['id']}` ({a['created_at'][:10]}{ref})")
            lines.append(f"- Аудиофайл: `{a['audio_url']}` ({int(round(a['duration_sec']))} сек)")
            if a.get("transcript"):
                lines.append(f"- **Расшифровка:** {a['transcript']}")
            lines.append("")

    md_content = "\n".join(lines)
    folder = VAULT_DIR / f"{_slugify(book['title'])}_{book_id[:6]}"
    folder.mkdir(parents=True, exist_ok=True)
    md_path = folder / "конспект_и_цитаты.md"
    md_path.write_text(md_content, encoding="utf-8")
    return md_content

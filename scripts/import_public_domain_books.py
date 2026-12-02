#!/usr/bin/env python3
"""Add verified local public-domain Markdown books to the personal reader DB.

This is additive and idempotent by title: it never deletes or rewrites existing
books, notes, highlights, cards, reading history, or account settings.
"""
from __future__ import annotations

import json
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from backend.database import get_conn
from backend.importer import parse_text_bytes

BOOK_DIR = ROOT / "data" / "public_domain"

BOOKS = [
    {
        "slug": "crime-and-punishment",
        "title": "Преступление и наказание",
        "author": "Фёдор Михайлович Достоевский",
        "cover_url": "/media/covers/pd_crime.svg",
        "tags": ["Русская классика", "Достоевский"],
    },
    {
        "slug": "fathers-and-sons",
        "title": "Отцы и дети",
        "author": "Иван Сергеевич Тургенев",
        "cover_url": "/media/covers/pd_fathers.svg",
        "tags": ["Русская классика", "Тургенев"],
    },
    {
        "slug": "notes-from-underground",
        "title": "Записки из подполья",
        "author": "Фёдор Михайлович Достоевский",
        "cover_url": "/media/covers/pd_underground.svg",
        "tags": ["Русская классика", "Достоевский"],
    },
]


def safe_book_id(conn: Any, slug: str) -> str:
    base = f"pd_{slug.replace('-', '_')}"
    candidate = base
    suffix = 2
    while conn.execute("SELECT 1 FROM books WHERE id = ?", (candidate,)).fetchone():
        candidate = f"{base}_{suffix}"
        suffix += 1
    return candidate


def main() -> None:
    imported = 0
    skipped = 0
    conn = get_conn()
    try:
        for meta in BOOKS:
            path = BOOK_DIR / f"{meta['slug']}.md"
            if not path.exists():
                raise FileNotFoundError(f"Missing full text: {path}")
            raw = path.read_bytes()
            parsed = parse_text_bytes(raw, meta["title"], "md")
            if not parsed["paragraphs"] or len(raw) < 100_000:
                raise RuntimeError(f"Unexpectedly short or empty text: {path.name}")

            duplicate = conn.execute(
                "SELECT id, total_paragraphs FROM books WHERE lower(trim(title)) = lower(trim(?)) LIMIT 1",
                (meta["title"],),
            ).fetchone()
            if duplicate:
                print(f"SKIP already present: {meta['title']} ({duplicate['total_paragraphs']} paragraphs)")
                skipped += 1
                continue

            book_id = safe_book_id(conn, meta["slug"])
            now = datetime.now(timezone.utc).replace(tzinfo=None).isoformat(timespec="seconds")
            chapter_id_map = {chapter["id"]: f"{book_id}_{chapter['id']}" for chapter in parsed["chapters"]}
            with conn:
                conn.execute(
                    """INSERT INTO books (
                        id, title, author, subtitle, cover_url, status, tags,
                        total_paragraphs, current_paragraph, progress_pct, file_format,
                        footnotes_json, created_at, last_opened_at
                    ) VALUES (?, ?, ?, ?, ?, 'planned', ?, ?, 0, 0, 'md', ?, ?, ?)""",
                    (
                        book_id,
                        meta["title"],
                        meta["author"],
                        "Полный текст",
                        meta["cover_url"],
                        json.dumps(meta["tags"], ensure_ascii=False),
                        len(parsed["paragraphs"]),
                        json.dumps(parsed.get("footnotes", {}), ensure_ascii=False),
                        now,
                        now,
                    ),
                )
                conn.executemany(
                    """INSERT INTO chapters (
                        id, book_id, parent_id, order_index, title, level, start_paragraph, end_paragraph
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                    [
                        (
                            chapter_id_map[chapter["id"]],
                            book_id,
                            chapter_id_map.get(chapter.get("parent_id")),
                            chapter["order_index"],
                            chapter["title"],
                            chapter.get("level", 0),
                            chapter["start_paragraph"],
                            chapter["end_paragraph"],
                        )
                        for chapter in parsed["chapters"]
                    ],
                )
                conn.executemany(
                    """INSERT INTO paragraphs (book_id, para_index, chapter_id, kind, text)
                    VALUES (?, ?, ?, ?, ?)""",
                    [
                        (
                            book_id,
                            paragraph["para_index"],
                            chapter_id_map.get(paragraph.get("chapter_id")),
                            paragraph["kind"],
                            paragraph["text"],
                        )
                        for paragraph in parsed["paragraphs"]
                    ],
                )

            print(
                f"IMPORTED {meta['title']}: id={book_id}, "
                f"{len(parsed['chapters'])} chapters/sections, "
                f"{len(parsed['paragraphs'])} paragraphs, "
                f"{len(raw):,} chars"
            )
            imported += 1
    finally:
        conn.close()

    print(f"Done. Added {imported}; skipped {skipped}; existing reader data was preserved.")


if __name__ == "__main__":
    main()

import json
import os
import re
import sqlite3
from pathlib import Path
from typing import Any, Dict, List, Optional

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "reader.db"


def _sql_like_pattern_to_regex(pattern: str) -> str:
    out: List[str] = []
    for ch in pattern:
        if ch == "%":
            out.append(".*")
        elif ch == "_":
            out.append(".")
        else:
            out.append(re.escape(ch))
    return "^" + "".join(out) + "$"


def _unicode_aware_like(pattern: Optional[str], value: Optional[str]) -> bool:
    """SQLite's built-in LIKE only case-folds ASCII a-z/A-Z, so searches for
    Cyrillic text (e.g. "магний" vs "Магний") silently return nothing. We
    override LIKE for every connection with a Python implementation that
    uses Unicode-aware case-insensitive matching instead."""
    if pattern is None or value is None:
        return False
    try:
        regex = _sql_like_pattern_to_regex(pattern)
        return re.match(regex, value, re.IGNORECASE | re.UNICODE | re.DOTALL) is not None
    except Exception:
        return pattern.lower() in value.lower()


def get_conn() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    # value LIKE pattern -> SQLite calls the registered function as (pattern, value)
    conn.create_function("LIKE", 2, lambda pattern, value: _unicode_aware_like(pattern, value))
    return conn


def init_db() -> None:
    conn = get_conn()
    with conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS books (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                author TEXT NOT NULL DEFAULT 'Неизвестный автор',
                subtitle TEXT NOT NULL DEFAULT '',
                cover_url TEXT,
                status TEXT NOT NULL DEFAULT 'reading',
                tags TEXT NOT NULL DEFAULT '[]',
                total_paragraphs INTEGER NOT NULL DEFAULT 0,
                current_paragraph INTEGER NOT NULL DEFAULT 0,
                progress_pct INTEGER NOT NULL DEFAULT 0,
                file_format TEXT NOT NULL DEFAULT 'fb2',
                created_at TEXT NOT NULL,
                last_opened_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chapters (
                id TEXT PRIMARY KEY,
                book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                parent_id TEXT,
                order_index INTEGER NOT NULL,
                title TEXT NOT NULL,
                level INTEGER NOT NULL DEFAULT 0,
                start_paragraph INTEGER NOT NULL DEFAULT 0,
                end_paragraph INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_chapters_book ON chapters(book_id, order_index);

            CREATE TABLE IF NOT EXISTS paragraphs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                para_index INTEGER NOT NULL,
                chapter_id TEXT,
                kind TEXT NOT NULL DEFAULT 'p',
                text TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_paragraphs_book ON paragraphs(book_id, para_index);

            CREATE TABLE IF NOT EXISTS highlights (
                id TEXT PRIMARY KEY,
                book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                para_index INTEGER NOT NULL,
                start_offset INTEGER NOT NULL DEFAULT 0,
                end_offset INTEGER NOT NULL DEFAULT 0,
                selected_text TEXT NOT NULL,
                color TEXT NOT NULL DEFAULT 'blue',
                note TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '[]',
                client_code TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_highlights_book ON highlights(book_id, para_index);

            CREATE TABLE IF NOT EXISTS audio_notes (
                id TEXT PRIMARY KEY,
                book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                highlight_id TEXT REFERENCES highlights(id) ON DELETE SET NULL,
                para_index INTEGER NOT NULL DEFAULT 0,
                audio_url TEXT NOT NULL,
                duration_sec REAL NOT NULL DEFAULT 0,
                transcript TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_audio_notes_book ON audio_notes(book_id);

            CREATE TABLE IF NOT EXISTS cards (
                id TEXT PRIMARY KEY,
                book_id TEXT NOT NULL REFERENCES books(id) ON DELETE CASCADE,
                highlight_id TEXT REFERENCES highlights(id) ON DELETE SET NULL,
                para_index INTEGER,
                text TEXT NOT NULL,
                back_note TEXT NOT NULL DEFAULT '',
                style TEXT NOT NULL DEFAULT 'poster',
                artwork_url TEXT,
                tags TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_cards_book ON cards(book_id);

            CREATE TABLE IF NOT EXISTS reading_sessions (
                date_str TEXT PRIMARY KEY,
                seconds INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS agent_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                book_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            -- Общий ИИ-агент «Атлас» (не привязан к книге, см. backend/assistant.py).
            -- scope = 'global' (экран «Уклад») либо 'reflection' / 'biohacking' /
            -- 'learning' / 'household' / 'finance' — своя история на каждый раздел.
            CREATE TABLE IF NOT EXISTS assistant_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                scope TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            -- ================= Биохакинг . База знаний =================

            CREATE TABLE IF NOT EXISTS bio_entities (
                id TEXT PRIMARY KEY,
                kind TEXT NOT NULL DEFAULT 'topic',
                name TEXT NOT NULL,
                aliases TEXT NOT NULL DEFAULT '[]',
                description TEXT NOT NULL DEFAULT '',
                color TEXT NOT NULL DEFAULT '#6fae8f',
                icon TEXT NOT NULL DEFAULT '🧬',
                default_unit TEXT NOT NULL DEFAULT 'мг',
                default_dose REAL,
                tags TEXT NOT NULL DEFAULT '[]',
                archived INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_bio_entities_kind ON bio_entities(kind);

            CREATE TABLE IF NOT EXISTS bio_entries (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL DEFAULT 'note',
                title TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL DEFAULT '',
                source_url TEXT NOT NULL DEFAULT '',
                source_name TEXT NOT NULL DEFAULT '',
                rating INTEGER NOT NULL DEFAULT 0,
                tags TEXT NOT NULL DEFAULT '[]',
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_bio_entries_type ON bio_entries(type);

            CREATE TABLE IF NOT EXISTS bio_entry_entities (
                entry_id TEXT NOT NULL REFERENCES bio_entries(id) ON DELETE CASCADE,
                entity_id TEXT NOT NULL REFERENCES bio_entities(id) ON DELETE CASCADE,
                PRIMARY KEY (entry_id, entity_id)
            );
            CREATE INDEX IF NOT EXISTS idx_bee_entity ON bio_entry_entities(entity_id);

            CREATE TABLE IF NOT EXISTS bio_relations (
                id TEXT PRIMARY KEY,
                from_ref TEXT NOT NULL,
                to_ref TEXT NOT NULL,
                relation_type TEXT NOT NULL DEFAULT 'связано',
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_bio_rel_from ON bio_relations(from_ref);
            CREATE INDEX IF NOT EXISTS idx_bio_rel_to ON bio_relations(to_ref);

            CREATE TABLE IF NOT EXISTS bio_intake_logs (
                id TEXT PRIMARY KEY,
                entity_id TEXT REFERENCES bio_entities(id) ON DELETE SET NULL,
                substance_name TEXT NOT NULL DEFAULT '',
                dose REAL,
                unit TEXT NOT NULL DEFAULT '',
                taken_at TEXT NOT NULL,
                route TEXT NOT NULL DEFAULT 'перорально',
                stack_id TEXT NOT NULL DEFAULT '',
                mood_before INTEGER,
                mood_after INTEGER,
                effects TEXT NOT NULL DEFAULT '[]',
                side_effects TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_bio_intake_date ON bio_intake_logs(taken_at);
            CREATE INDEX IF NOT EXISTS idx_bio_intake_entity ON bio_intake_logs(entity_id);

            CREATE TABLE IF NOT EXISTS bio_fact_cards (
                id TEXT PRIMARY KEY,
                entity_id TEXT REFERENCES bio_entities(id) ON DELETE SET NULL,
                entry_id TEXT REFERENCES bio_entries(id) ON DELETE SET NULL,
                front TEXT NOT NULL DEFAULT '',
                back TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '[]',
                artwork_url TEXT,
                box INTEGER NOT NULL DEFAULT 0,
                next_review_at TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_bio_cards_entity ON bio_fact_cards(entity_id);

            CREATE TABLE IF NOT EXISTS bio_mindmaps (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT 'Новая карта',
                data_json TEXT NOT NULL DEFAULT '{"nodes":[],"edges":[]}',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            -- ================= Обучение (темы / курсы) =================
            -- Полная учебная структура на каждую тему: конспект, дневник,
            -- ментальные карты, граф понятий, факт-карты с повторением
            -- (проверка знаний), заметки на полях, аудиомысли.

            CREATE TABLE IF NOT EXISTS learn_topics (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                color TEXT NOT NULL DEFAULT '#7691c9',
                icon TEXT NOT NULL DEFAULT '🎓',
                status TEXT NOT NULL DEFAULT 'not_started',
                source_url TEXT NOT NULL DEFAULT '',
                source_name TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '[]',
                archived INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_topics_status ON learn_topics(status);

            CREATE TABLE IF NOT EXISTS learn_concepts (
                id TEXT PRIMARY KEY,
                topic_id TEXT NOT NULL REFERENCES learn_topics(id) ON DELETE CASCADE,
                name TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                color TEXT NOT NULL DEFAULT '#9ab4e6',
                icon TEXT NOT NULL DEFAULT '🔹',
                tags TEXT NOT NULL DEFAULT '[]',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_concepts_topic ON learn_concepts(topic_id);

            CREATE TABLE IF NOT EXISTS learn_entries (
                id TEXT PRIMARY KEY,
                topic_id TEXT NOT NULL REFERENCES learn_topics(id) ON DELETE CASCADE,
                type TEXT NOT NULL DEFAULT 'conspect',
                title TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL DEFAULT '',
                content_html TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '[]',
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_entries_topic ON learn_entries(topic_id);

            CREATE TABLE IF NOT EXISTS learn_entry_concepts (
                entry_id TEXT NOT NULL REFERENCES learn_entries(id) ON DELETE CASCADE,
                concept_id TEXT NOT NULL REFERENCES learn_concepts(id) ON DELETE CASCADE,
                PRIMARY KEY (entry_id, concept_id)
            );
            CREATE INDEX IF NOT EXISTS idx_lec_concept ON learn_entry_concepts(concept_id);

            CREATE TABLE IF NOT EXISTS learn_margin_notes (
                id TEXT PRIMARY KEY,
                entry_id TEXT NOT NULL REFERENCES learn_entries(id) ON DELETE CASCADE,
                start_offset INTEGER NOT NULL DEFAULT 0,
                end_offset INTEGER NOT NULL DEFAULT 0,
                selected_text TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_margin_entry ON learn_margin_notes(entry_id);

            CREATE TABLE IF NOT EXISTS learn_audio_notes (
                id TEXT PRIMARY KEY,
                topic_id TEXT NOT NULL REFERENCES learn_topics(id) ON DELETE CASCADE,
                entry_id TEXT REFERENCES learn_entries(id) ON DELETE SET NULL,
                margin_note_id TEXT REFERENCES learn_margin_notes(id) ON DELETE SET NULL,
                audio_url TEXT NOT NULL DEFAULT '',
                duration_sec REAL NOT NULL DEFAULT 0,
                transcript TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_audio_topic ON learn_audio_notes(topic_id);

            CREATE TABLE IF NOT EXISTS learn_relations (
                id TEXT PRIMARY KEY,
                from_ref TEXT NOT NULL,
                to_ref TEXT NOT NULL,
                relation_type TEXT NOT NULL DEFAULT 'связано',
                note TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_rel_from ON learn_relations(from_ref);
            CREATE INDEX IF NOT EXISTS idx_learn_rel_to ON learn_relations(to_ref);

            CREATE TABLE IF NOT EXISTS learn_fact_cards (
                id TEXT PRIMARY KEY,
                topic_id TEXT NOT NULL REFERENCES learn_topics(id) ON DELETE CASCADE,
                concept_id TEXT REFERENCES learn_concepts(id) ON DELETE SET NULL,
                entry_id TEXT REFERENCES learn_entries(id) ON DELETE SET NULL,
                front TEXT NOT NULL DEFAULT '',
                back TEXT NOT NULL DEFAULT '',
                tags TEXT NOT NULL DEFAULT '[]',
                box INTEGER NOT NULL DEFAULT 0,
                next_review_at TEXT,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_cards_topic ON learn_fact_cards(topic_id);
            CREATE INDEX IF NOT EXISTS idx_learn_cards_due ON learn_fact_cards(next_review_at);

            CREATE TABLE IF NOT EXISTS learn_mindmaps (
                id TEXT PRIMARY KEY,
                topic_id TEXT NOT NULL REFERENCES learn_topics(id) ON DELETE CASCADE,
                title TEXT NOT NULL DEFAULT 'Новая карта',
                data_json TEXT NOT NULL DEFAULT '{"nodes":[],"edges":[]}',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_mindmaps_topic ON learn_mindmaps(topic_id);

            CREATE TABLE IF NOT EXISTS learn_diary (
                id TEXT PRIMARY KEY,
                topic_id TEXT NOT NULL REFERENCES learn_topics(id) ON DELETE CASCADE,
                date_str TEXT NOT NULL,
                duration_min INTEGER NOT NULL DEFAULT 0,
                covered TEXT NOT NULL DEFAULT '',
                reflection TEXT NOT NULL DEFAULT '',
                mood INTEGER,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learn_diary_topic ON learn_diary(topic_id, date_str);

            -- ================= Рефлексия / разгрузка мыслей =================
            -- Отдельный раздел: быстрая запись идей/планов/заметок/инсайтов и
            -- "задумок на проверку" с трекингом статуса мини-эксперимента.
            -- Может опционально ссылаться на сущности Биохакинга (entity_ids).

            CREATE TABLE IF NOT EXISTS refl_entries (
                id TEXT PRIMARY KEY,
                category TEXT NOT NULL DEFAULT 'note',
                title TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT '',
                linked_entity_ids TEXT NOT NULL DEFAULT '[]',
                audio_url TEXT NOT NULL DEFAULT '',
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_refl_category ON refl_entries(category);
            CREATE INDEX IF NOT EXISTS idx_refl_status ON refl_entries(status);

            -- ================= Быт / домашняя рутина =================
            -- Повторяющиеся дела (стирка/уборка/готовка) с интервалом повторения,
            -- доска идей и планов по обустройству комнаты, список покупок.

            CREATE TABLE IF NOT EXISTS household_chores (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'другое',
                icon TEXT NOT NULL DEFAULT '🧹',
                color TEXT NOT NULL DEFAULT '#9ad1c9',
                recurrence_days INTEGER NOT NULL DEFAULT 7,
                last_done_at TEXT,
                next_due_at TEXT NOT NULL,
                notes TEXT NOT NULL DEFAULT '',
                archived INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_household_chores_due ON household_chores(next_due_at);

            CREATE TABLE IF NOT EXISTS household_chore_log (
                id TEXT PRIMARY KEY,
                chore_id TEXT NOT NULL REFERENCES household_chores(id) ON DELETE CASCADE,
                done_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_household_chore_log_chore ON household_chore_log(chore_id);

            CREATE TABLE IF NOT EXISTS household_notes (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL DEFAULT '',
                content TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'идея',
                status TEXT NOT NULL DEFAULT 'idea',
                tags TEXT NOT NULL DEFAULT '[]',
                pinned INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_household_notes_status ON household_notes(status);

            CREATE TABLE IF NOT EXISTS household_shopping_items (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                category TEXT NOT NULL DEFAULT 'продукты',
                done INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_household_shopping_done ON household_shopping_items(done);

            -- ================= Финансы =================
            -- Журнал доходов/расходов + регулярные платежи (аренда, Сплит,
            -- интернет, мама, связь, свет, лечение, лекарства, ...) с расчётом
            -- "сколько нужно накопить к дате X" и текущим балансом.

            CREATE TABLE IF NOT EXISTS fin_bills (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'другое',
                amount REAL NOT NULL DEFAULT 0,
                is_recurring INTEGER NOT NULL DEFAULT 1,
                due_day INTEGER NOT NULL DEFAULT 1,
                one_off_date TEXT,
                active INTEGER NOT NULL DEFAULT 1,
                last_paid_period TEXT NOT NULL DEFAULT '',
                notes TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_fin_bills_active ON fin_bills(active);

            CREATE TABLE IF NOT EXISTS fin_transactions (
                id TEXT PRIMARY KEY,
                type TEXT NOT NULL DEFAULT 'expense',
                category TEXT NOT NULL DEFAULT 'другое',
                amount REAL NOT NULL DEFAULT 0,
                date_str TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                linked_bill_id TEXT REFERENCES fin_bills(id) ON DELETE SET NULL,
                created_at TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_fin_tx_date ON fin_transactions(date_str);
            CREATE INDEX IF NOT EXISTS idx_fin_tx_type ON fin_transactions(type);

            CREATE TABLE IF NOT EXISTS fin_settings (
                id TEXT PRIMARY KEY DEFAULT 'singleton',
                opening_balance REAL NOT NULL DEFAULT 0,
                updated_at TEXT NOT NULL
            );

            -- ================= Доступ / защита паролем =================
            -- Используется, если сервер открывают за пределы домашней сети
            -- (например через Tailscale) — чужие без пароля не попадут ни в
            -- Читалку, ни в Биохакинг. Пока пароль не задан, приложение
            -- работает полностью открытым (как раньше), без логина.

            CREATE TABLE IF NOT EXISTS app_sessions (
                token_hash TEXT PRIMARY KEY,
                created_at TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                label TEXT NOT NULL DEFAULT ''
            );
            """
        )
        # Non-destructive schema migrations for existing user databases
        cols = {
            r["name"]
            for r in conn.execute("PRAGMA table_info(books)").fetchall()
        }
        if "footnotes_json" not in cols:
            conn.execute("ALTER TABLE books ADD COLUMN footnotes_json TEXT NOT NULL DEFAULT '{}'")
        learn_entry_cols = {r["name"] for r in conn.execute("PRAGMA table_info(learn_entries)").fetchall()}
        if "content_html" not in learn_entry_cols:
            conn.execute("ALTER TABLE learn_entries ADD COLUMN content_html TEXT NOT NULL DEFAULT ''")
    conn.close()


def row_to_dict(row: sqlite3.Row) -> Dict[str, Any]:
    d = dict(row)
    for json_field in ("tags",):
        if json_field in d and isinstance(d[json_field], str):
            try:
                d[json_field] = json.loads(d[json_field])
            except Exception:
                d[json_field] = []
    if "footnotes_json" in d:
        raw_fn = d.pop("footnotes_json")
        if isinstance(raw_fn, str):
            try:
                d["footnotes"] = json.loads(raw_fn)
            except Exception:
                d["footnotes"] = {}
        elif isinstance(raw_fn, dict):
            d["footnotes"] = raw_fn
        else:
            d["footnotes"] = {}
    return d


def row_to_dict_json(row: sqlite3.Row, json_fields: tuple = ()) -> Dict[str, Any]:
    """Generic row->dict helper that JSON-decodes the given field names.

    Used by newer modules (e.g. Биохакинг) that store list/dict values as
    TEXT columns without touching the legacy `row_to_dict` behaviour above.
    """
    d = dict(row)
    for field in json_fields:
        if field in d and isinstance(d[field], str):
            try:
                d[field] = json.loads(d[field])
            except Exception:
                d[field] = [] if field != "data_json" else {"nodes": [], "edges": []}
    return d

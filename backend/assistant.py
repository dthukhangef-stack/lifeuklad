"""«Атлас» — общий ИИ-агент life/os, не привязанный к конкретной книге.

В отличие от книжного агента «Гермес» (см. main.py — работает только внутри
Читалки и видит контекст одной открытой книги), «Атлас» работает в двух
режимах через параметр `scope`:

  - scope="global"      — экран «Уклад»: видит сводку сразу по всем 6 разделам.
  - scope="reflection" / "biohacking" / "learning" / "household" / "finance"
                         — встроен в конкретный раздел, видит только его данные.

У «Атласа» своя история переписки на каждый scope (таблица
`assistant_messages`) и собственные настройки LLM-подключения под ключом
`settings.assistant_llm` — независимо от настроек «Гермеса», чтобы не
смешивать ключи книжного агента и общего.

Помимо ответов на вопросы, «Атлас» умеет выполнять простые действия прямо из
диалога: создать запись в Рефлексии, дело/покупку в Быту, операцию в
Финансах, активность в дневнике Интересов или запись конспекта в Обучении.
Когда подключён внешний LLM и пользователь просит что-то добавить, модель
дописывает в конце ответа JSON-блок ```action, который бэкенд распознаёт,
выполняет и вырезает из текста, заменяя коротким подтверждением.
"""

import json
import re
from datetime import date, datetime
from typing import Any, Dict, List, Optional

import httpx
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from . import biohacking, finance, household, learning, reflection
from .database import get_conn

router = APIRouter(prefix="/api/assistant", tags=["assistant"])

SCOPES = {"global", "reflection", "biohacking", "learning", "household", "finance"}

SCOPE_LABELS = {
    "global": "Уклад (все разделы)",
    "reflection": "Рефлексия",
    "biohacking": "Интересы",
    "learning": "Обучение",
    "household": "Быт",
    "finance": "Финансы",
}

ACTION_BLOCK_RE = re.compile(r"```action\s*(\{.*?\})\s*```", re.DOTALL)


def _validate_scope(scope: str) -> None:
    if scope not in SCOPES:
        raise HTTPException(400, f"Неизвестный scope: {scope}")


def now_iso() -> str:
    return datetime.utcnow().isoformat()


# ---------- Settings (отдельно от «Гермеса») ----------

class AssistantSettingsPayload(BaseModel):
    api_key: str = ""
    base_url: str = "https://api.openai.com/v1"
    model: str = "gpt-4o-mini"


def _get_settings(conn: Any) -> Dict[str, str]:
    row = conn.execute("SELECT value FROM settings WHERE key = 'assistant_llm'").fetchone()
    if row:
        try:
            return json.loads(row["value"])
        except Exception:
            pass
    return {"api_key": "", "base_url": "https://api.openai.com/v1", "model": "gpt-4o-mini"}


@router.get("/settings")
def get_settings_endpoint() -> Dict[str, Any]:
    conn = get_conn()
    cfg = _get_settings(conn)
    conn.close()
    return {
        "has_key": bool(cfg.get("api_key")),
        "masked_key": (cfg["api_key"][:6] + "..." + cfg["api_key"][-4:]) if len(cfg.get("api_key", "")) > 12 else "",
        "base_url": cfg.get("base_url", "https://api.openai.com/v1"),
        "model": cfg.get("model", "gpt-4o-mini"),
    }


@router.post("/settings")
def save_settings_endpoint(payload: AssistantSettingsPayload) -> Dict[str, Any]:
    conn = get_conn()
    cfg = {
        "api_key": payload.api_key.strip(),
        "base_url": payload.base_url.strip().rstrip("/"),
        "model": payload.model.strip() or "gpt-4o-mini",
    }
    with conn:
        conn.execute(
            "INSERT OR REPLACE INTO settings (key, value) VALUES ('assistant_llm', ?)",
            (json.dumps(cfg),),
        )
    conn.close()
    return {"ok": True, "has_key": bool(cfg["api_key"])}


# ---------- История переписки ----------

@router.get("/messages")
def get_messages(scope: str) -> Dict[str, Any]:
    _validate_scope(scope)
    conn = get_conn()
    rows = conn.execute(
        "SELECT id, role, content, created_at FROM assistant_messages WHERE scope = ? ORDER BY id ASC",
        (scope,),
    ).fetchall()
    conn.close()
    return {"messages": [dict(r) for r in rows]}


# ---------- Сбор контекста по каждому разделу ----------

def _context_reflection(conn: Any) -> str:
    rows = conn.execute(
        "SELECT category, title, content, status, created_at FROM refl_entries ORDER BY created_at DESC LIMIT 12"
    ).fetchall()
    counts = conn.execute("SELECT category, COUNT(*) as c FROM refl_entries GROUP BY category").fetchall()
    counts_s = ", ".join(f"{r['category']}: {r['c']}" for r in counts) or "записей пока нет"
    lines = [f"Количество записей по категориям: {counts_s}.", "Последние записи:"]
    for r in rows:
        lines.append(f"- [{r['category']}{', ' + r['status'] if r['status'] else ''}] «{r['title'] or r['content'][:60]}»")
    return "\n".join(lines)


def _context_biohacking(conn: Any) -> str:
    entities = conn.execute("SELECT id, name, kind FROM bio_entities ORDER BY created_at DESC LIMIT 20").fetchall()
    intakes = conn.execute(
        "SELECT substance_name, dose, unit, taken_at, mood_before, mood_after FROM bio_intake_logs ORDER BY taken_at DESC LIMIT 8"
    ).fetchall()
    ent_lines = ", ".join(f"{e['name']} (id={e['id']})" for e in entities) or "тем/увлечений пока нет"
    intake_lines = "\n".join(
        f"- {r['substance_name']} {r['dose'] or ''}{r['unit'] or ''} в {r['taken_at']}"
        + (f", настроение {r['mood_before']}→{r['mood_after']}" if r["mood_before"] is not None else "")
        for r in intakes
    ) or "активностей пока не записано"
    return f"Темы и увлечения: {ent_lines}.\nПоследние активности:\n{intake_lines}"


def _context_learning(conn: Any) -> str:
    topics = conn.execute("SELECT id, name, status FROM learn_topics ORDER BY created_at DESC LIMIT 20").fetchall()
    if not topics:
        return "Тем и курсов пока не создано."
    lines = ["Темы/курсы (используй topic_id для действия learning_entry):"]
    for t in topics:
        lines.append(f"- {t['name']} (topic_id={t['id']}, статус: {t['status']})")
    return "\n".join(lines)


def _context_household(conn: Any) -> str:
    chores = conn.execute(
        "SELECT name, next_due_at, recurrence_days FROM household_chores WHERE archived = 0 ORDER BY next_due_at ASC LIMIT 15"
    ).fetchall()
    shopping = conn.execute(
        "SELECT name, done FROM household_shopping_items ORDER BY created_at DESC LIMIT 15"
    ).fetchall()
    today = date.today().isoformat()
    chore_lines = []
    for c in chores:
        state = "просрочено" if (c["next_due_at"] or today) < today else ("сегодня" if c["next_due_at"] == today else "скоро")
        chore_lines.append(f"- {c['name']} — {state} (следующий срок {c['next_due_at']})")
    shop_lines = ", ".join(f"{s['name']}{' (куплено)' if s['done'] else ''}" for s in shopping) or "список пуст"
    return "Дела по дому:\n" + ("\n".join(chore_lines) or "дел пока нет") + f"\nСписок покупок: {shop_lines}"


def _context_finance(conn: Any) -> str:
    opening = finance._get_opening_balance(conn)
    income = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type='income'").fetchone()["s"]
    expense = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type='expense'").fetchone()["s"]
    balance = opening + income - expense
    bills = conn.execute("SELECT name, amount, category FROM fin_bills WHERE active = 1 ORDER BY created_at DESC LIMIT 10").fetchall()
    bills_lines = ", ".join(f"{b['name']} ({b['amount']}₽, {b['category']})" for b in bills) or "регулярных платежей нет"
    return f"Текущий баланс: {round(balance, 2)}₽.\nАктивные регулярные платежи: {bills_lines}."


def _context_reading(conn: Any) -> str:
    books = conn.execute("SELECT COUNT(*) as c FROM books").fetchone()["c"]
    return f"Книг в библиотеке: {books}."


CONTEXT_BUILDERS = {
    "reflection": _context_reflection,
    "biohacking": _context_biohacking,
    "learning": _context_learning,
    "household": _context_household,
    "finance": _context_finance,
}


def build_context(conn: Any, scope: str) -> str:
    if scope == "global":
        parts = [f"=== {SCOPE_LABELS[s]} ===\n{fn(conn)}" for s, fn in CONTEXT_BUILDERS.items()]
        parts.append(f"=== Читалка ===\n{_context_reading(conn)}")
        return "\n\n".join(parts)
    return CONTEXT_BUILDERS[scope](conn)


# ---------- Действия ----------

def _run_reflection_entry(a: Dict[str, Any]) -> str:
    payload = reflection.EntryPayload(
        category=a.get("category", "note"),
        title=a.get("title", ""),
        content=a.get("content", ""),
        status=a.get("status", ""),
    )
    reflection._validate_category(payload.category)
    out = reflection.create_entry(payload)
    return f"добавил запись «{out['title'] or out['content'][:40]}» в Рефлексию"


def _run_household_chore(a: Dict[str, Any]) -> str:
    payload = household.ChorePayload(
        name=a.get("name", "Новое дело"),
        category=a.get("category", "другое"),
        recurrence_days=int(a.get("recurrence_days", 7) or 7),
    )
    out = household.create_chore(payload)
    return f"добавил повторяющееся дело «{out['name']}» в Быт (раз в {out['recurrence_days']} дн.)"


def _run_household_shopping_item(a: Dict[str, Any]) -> str:
    payload = household.ShoppingPayload(
        name=a.get("name", "Новый товар"),
        category=a.get("category", "продукты"),
    )
    out = household.create_shopping_item(payload)
    return f"добавил «{out['name']}» в список покупок"


def _run_finance_transaction(a: Dict[str, Any]) -> str:
    tx_type = a.get("tx_type", "expense")
    payload = finance.TxPayload(
        type=tx_type,
        category=a.get("category", "другое"),
        amount=float(a.get("amount", 0) or 0),
        note=a.get("note", ""),
    )
    if payload.type not in finance.VALID_TX_TYPES:
        raise ValueError(f"недопустимый тип операции: {payload.type}")
    out = finance.create_transaction(payload)
    kind = "доход" if out["type"] == "income" else "расход"
    return f"записал {kind} {out['amount']}₽ ({out['category']}) в Финансы"


def _run_biohacking_intake(a: Dict[str, Any]) -> str:
    payload = biohacking.IntakePayload(
        substance_name=a.get("substance_name", ""),
        dose=a.get("dose"),
        unit=a.get("unit", ""),
        route=a.get("route", "перорально"),
        notes=a.get("notes", ""),
    )
    out = biohacking.create_intake(payload)
    return f"записал приём «{out['substance_name']}» в дневник Интересов"


def _run_learning_entry(a: Dict[str, Any]) -> str:
    topic_id = a.get("topic_id")
    if not topic_id:
        raise ValueError("не указан topic_id темы")
    entry_type = a.get("entry_type", "conspect")
    if entry_type not in learning.VALID_ENTRY_TYPES:
        entry_type = "conspect"
    payload = learning.EntryPayload(
        topic_id=topic_id,
        type=entry_type,
        title=a.get("title", ""),
        content=a.get("content", ""),
    )
    out = learning.create_entry(payload)
    return f"добавил запись «{out['title'] or out['content'][:40]}» в конспект темы"


ACTION_HANDLERS = {
    "reflection_entry": _run_reflection_entry,
    "household_chore": _run_household_chore,
    "household_shopping_item": _run_household_shopping_item,
    "finance_transaction": _run_finance_transaction,
    "biohacking_intake": _run_biohacking_intake,
    "learning_entry": _run_learning_entry,
}


def extract_and_run_action(reply_text: str) -> (str, Optional[str]):
    """Вырезает ```action{...}``` из ответа модели, выполняет его и возвращает
    (очищенный текст, короткое подтверждение или сообщение об ошибке или None)."""
    m = ACTION_BLOCK_RE.search(reply_text)
    if not m:
        return reply_text, None
    cleaned = (reply_text[: m.start()] + reply_text[m.end():]).strip()
    try:
        action = json.loads(m.group(1))
        handler = ACTION_HANDLERS.get(action.get("type"))
        if not handler:
            return cleaned, f"⚠️ Не знаю действие «{action.get('type')}»."
        note = handler(action)
        return cleaned, f"✅ Готово — {note}."
    except Exception as exc:
        return cleaned, f"⚠️ Не удалось выполнить действие: {exc}"


# ---------- Chat ----------

class AssistantChatPayload(BaseModel):
    message: str


ACTIONS_DOC = """
Доступные действия (используй только когда пользователь явно просит что-то создать/записать,
и у тебя есть достаточно данных). Чтобы выполнить действие, добавь В КОНЦЕ ответа ОТДЕЛЬНЫЙ
блок вида:
```action
{"type": "...", ...поля...}
```
Типы действий и поля:
- reflection_entry: {"type":"reflection_entry","category":"idea|plan|note|insight|totest","title":"...","content":"..."}
- household_chore: {"type":"household_chore","name":"...","category":"...","recurrence_days":7}
- household_shopping_item: {"type":"household_shopping_item","name":"...","category":"продукты"}
- finance_transaction: {"type":"finance_transaction","tx_type":"income|expense","category":"...","amount":1000,"note":"..."}
  (поле "type" здесь ВСЕГДА равно "finance_transaction" — тип самой операции income/expense указывается в отдельном поле "tx_type", по умолчанию "expense")
- biohacking_intake: {"type":"biohacking_intake","substance_name":"...","dose":400,"unit":"мг","notes":"..."}
- learning_entry: {"type":"learning_entry","topic_id":"<id из контекста>","entry_type":"conspect|note","title":"...","content":"..."}

Если не уверен или не хватает данных — просто спроси уточнение, не добавляй action-блок.
Если действие не требуется — просто ответь на вопрос, без action-блока.
"""


def _local_reply(scope: str, message: str, context_md: str) -> str:
    return (
        f"Я вижу текущие данные по разделу «{SCOPE_LABELS[scope]}»:\n\n{context_md}\n\n"
        f"Чтобы отвечать свободно на любые вопросы и выполнять действия "
        f"(добавлять записи, дела, операции по вашей просьбе), подключите "
        f"OpenAI-совместимый API-ключ через значок настроек в этом чате."
    )


@router.post("/chat")
async def chat(scope: str, payload: AssistantChatPayload) -> Dict[str, Any]:
    _validate_scope(scope)
    conn = get_conn()
    context_md = build_context(conn, scope)
    cfg = _get_settings(conn)

    now = now_iso()
    with conn:
        conn.execute(
            "INSERT INTO assistant_messages (scope, role, content, created_at) VALUES (?, 'user', ?, ?)",
            (scope, payload.message, now),
        )

    if cfg.get("api_key"):
        sys_prompt = (
            f"Ты — «Атлас», персональный ИИ-агент приложения life/os (личная операционная система).\n"
            f"Текущий контекст ({SCOPE_LABELS[scope]}):\n{context_md}\n\n"
            f"{ACTIONS_DOC}\n"
            f"Отвечай кратко, по-русски, по делу."
        )
        request_body: Dict[str, Any] = {
            "model": cfg["model"],
            "messages": [
                {"role": "system", "content": sys_prompt},
                {"role": "user", "content": payload.message},
            ],
            "temperature": 0.5,
        }
        # Модели семейства GLM (Zhipu/Z.AI) по умолчанию включают режим
        # рассуждений (chain-of-thought), который тратит токены на
        # "размышления" до собственно ответа и заметно замедляет чат.
        # Для разговорного агента отключаем его явно.
        if cfg["model"].lower().startswith("glm"):
            request_body["thinking"] = {"type": "disabled"}
        try:
            async with httpx.AsyncClient(timeout=40.0) as client:
                resp = await client.post(
                    f"{cfg['base_url']}/chat/completions",
                    headers={"Authorization": f"Bearer {cfg['api_key']}"},
                    json=request_body,
                )
                resp.raise_for_status()
                data = resp.json()
                raw_reply = data["choices"][0]["message"]["content"]
        except Exception as exc:
            raw_reply = f"*(Не удалось обратиться к внешнему API: {exc})*\n\n" + _local_reply(scope, payload.message, context_md)
    else:
        raw_reply = _local_reply(scope, payload.message, context_md)

    reply_text, action_note = extract_and_run_action(raw_reply)
    if action_note:
        reply_text = (reply_text + "\n\n" + action_note).strip()

    now2 = now_iso()
    with conn:
        conn.execute(
            "INSERT INTO assistant_messages (scope, role, content, created_at) VALUES (?, 'assistant', ?, ?)",
            (scope, reply_text, now2),
        )
    conn.close()
    return {"reply": reply_text}

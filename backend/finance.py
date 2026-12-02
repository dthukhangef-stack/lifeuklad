"""Финансы — учёт доходов/расходов и регулярных платежей (аренда, Сплит,
интернет, маме, связь, свет, лечение, лекарства, ...), расчёт «сколько нужно
накопить к дате X» и текущий баланс с остатком/нехваткой.

Самостоятельный раздел со своими таблицами (см. database.py):
  - fin_bills        — регулярные/разовые платежи
  - fin_transactions — журнал доходов/расходов
  - fin_settings     — начальный баланс (единственная строка-настройка)

Баланс считается как opening_balance + сумма(доходы) - сумма(расходы) по всем
операциям в журнале (без привязки к датам в будущем — только фактические
операции). Прогноз «сколько нужно к дате X» считается отдельно по активным
платежам (fin_bills), не трогая исторический журнал.

Все эндпоинты смонтированы в main.py под префиксом /api/finance.
"""

import calendar
import uuid
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from .database import get_conn

router = APIRouter(prefix="/api/finance", tags=["finance"])

VALID_TX_TYPES = {"income", "expense"}

DEFAULT_CATEGORIES = [
    {"id": "аренда", "label": "Аренда квартиры", "icon": "🏠"},
    {"id": "сплит", "label": "Сплит", "icon": "💳"},
    {"id": "интернет", "label": "Интернет", "icon": "🌐"},
    {"id": "маме", "label": "Маме", "icon": "❤️"},
    {"id": "связь", "label": "Моб. связь", "icon": "📱"},
    {"id": "свет", "label": "Свет", "icon": "💡"},
    {"id": "лечение", "label": "Лечение", "icon": "🏥"},
    {"id": "лекарства", "label": "Лекарства", "icon": "💊"},
]


def now_iso() -> str:
    return datetime.utcnow().isoformat()


def today_str() -> str:
    return date.today().isoformat()


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def current_period() -> str:
    t = date.today()
    return f"{t.year:04d}-{t.month:02d}"


def _clamp_day(year: int, month: int, day: int) -> int:
    last = calendar.monthrange(year, month)[1]
    return min(day, last)


def _next_occurrence(due_day: int, after: date) -> date:
    """Next calendar date (strictly after `after`'s previous day, i.e. today
    counts) on or after `after` matching due_day-of-month."""
    y, m = after.year, after.month
    candidate = date(y, m, _clamp_day(y, m, due_day))
    if candidate < after:
        m += 1
        if m > 12:
            m = 1
            y += 1
        candidate = date(y, m, _clamp_day(y, m, due_day))
    return candidate


def _bill_dict(row) -> Dict[str, Any]:
    d = dict(row)
    d["is_recurring"] = bool(d.get("is_recurring", 1))
    d["active"] = bool(d.get("active", 1))
    today = date.today()
    if d["is_recurring"]:
        nxt = _next_occurrence(int(d["due_day"]), today)
        period = f"{nxt.year:04d}-{nxt.month:02d}"
        if d.get("last_paid_period") == period:
            # Already paid this cycle — show the following one instead
            nxt = _next_occurrence(int(d["due_day"]), nxt + timedelta(days=1))
        d["next_due_date"] = nxt.isoformat()
        d["paid_current_period"] = d.get("last_paid_period") == current_period()
    else:
        d["next_due_date"] = d.get("one_off_date")
        d["paid_current_period"] = bool(d.get("last_paid_period"))
    try:
        d["days_until_due"] = (date.fromisoformat(d["next_due_date"]) - today).days if d["next_due_date"] else None
    except Exception:
        d["days_until_due"] = None
    return d


def _tx_dict(row) -> Dict[str, Any]:
    return dict(row)


def _get_opening_balance(conn) -> float:
    row = conn.execute("SELECT opening_balance FROM fin_settings WHERE id = 'singleton'").fetchone()
    return float(row["opening_balance"]) if row else 0.0


# ---------- Schemas ----------

class BillPayload(BaseModel):
    name: str
    category: str = "другое"
    amount: float = 0
    is_recurring: bool = True
    due_day: int = 1
    one_off_date: Optional[str] = None
    notes: str = ""


class BillPatch(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    amount: Optional[float] = None
    is_recurring: Optional[bool] = None
    due_day: Optional[int] = None
    one_off_date: Optional[str] = None
    active: Optional[bool] = None
    notes: Optional[str] = None


class TxPayload(BaseModel):
    type: str = "expense"
    category: str = "другое"
    amount: float
    date_str: Optional[str] = None
    note: str = ""
    linked_bill_id: Optional[str] = None


class TxPatch(BaseModel):
    type: Optional[str] = None
    category: Optional[str] = None
    amount: Optional[float] = None
    date_str: Optional[str] = None
    note: Optional[str] = None


class BalancePayload(BaseModel):
    opening_balance: float


# ---------- Категории ----------

@router.get("/meta")
def meta() -> Dict[str, Any]:
    return {"default_categories": DEFAULT_CATEGORIES}


# ---------- Регулярные/разовые платежи ----------

@router.get("/bills")
def list_bills(active_only: bool = True) -> Dict[str, Any]:
    conn = get_conn()
    sql = "SELECT * FROM fin_bills"
    if active_only:
        sql += " WHERE active = 1"
    rows = conn.execute(sql).fetchall()
    out = [_bill_dict(r) for r in rows]
    out.sort(key=lambda b: b["next_due_date"] or "9999-99-99")
    conn.close()
    return {"bills": out}


@router.post("/bills")
def create_bill(payload: BillPayload) -> Dict[str, Any]:
    if payload.is_recurring and not (1 <= payload.due_day <= 31):
        raise HTTPException(400, "День месяца должен быть от 1 до 31")
    if not payload.is_recurring and not payload.one_off_date:
        raise HTTPException(400, "Для разового платежа нужна дата")
    conn = get_conn()
    bid = new_id("bill")
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO fin_bills
               (id, name, category, amount, is_recurring, due_day, one_off_date, active, last_paid_period, notes, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,1,'',?,?,?)""",
            (bid, payload.name, payload.category, payload.amount, int(payload.is_recurring),
             payload.due_day, payload.one_off_date, payload.notes, ts, ts),
        )
    row = conn.execute("SELECT * FROM fin_bills WHERE id = ?", (bid,)).fetchone()
    conn.close()
    return _bill_dict(row)


@router.patch("/bills/{bill_id}")
def update_bill(bill_id: str, patch: BillPatch) -> Dict[str, Any]:
    conn = get_conn()
    row = conn.execute("SELECT id FROM fin_bills WHERE id = ?", (bill_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Платёж не найден")
    fields = patch.dict(exclude_unset=True)
    if "is_recurring" in fields:
        fields["is_recurring"] = int(fields["is_recurring"])
    if "active" in fields:
        fields["active"] = int(fields["active"])
    if fields:
        sets = ", ".join(f"{k} = ?" for k in fields)
        vals = list(fields.values())
        with conn:
            conn.execute(f"UPDATE fin_bills SET {sets}, updated_at = ? WHERE id = ?", (*vals, now_iso(), bill_id))
    row = conn.execute("SELECT * FROM fin_bills WHERE id = ?", (bill_id,)).fetchone()
    conn.close()
    return _bill_dict(row)


@router.delete("/bills/{bill_id}")
def delete_bill(bill_id: str) -> Dict[str, Any]:
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM fin_bills WHERE id = ?", (bill_id,))
    conn.close()
    return {"ok": True}


@router.post("/bills/{bill_id}/pay")
def pay_bill(bill_id: str) -> Dict[str, Any]:
    """Отмечает текущий цикл платежа оплаченным и создаёт операцию-расход."""
    conn = get_conn()
    row = conn.execute("SELECT * FROM fin_bills WHERE id = ?", (bill_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Платёж не найден")
    ts = now_iso()
    period = current_period() if row["is_recurring"] else "once"
    tx_id = new_id("tx")
    with conn:
        conn.execute(
            "INSERT INTO fin_transactions (id, type, category, amount, date_str, note, linked_bill_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (tx_id, "expense", row["category"], row["amount"], today_str(), f"Оплата: {row['name']}", bill_id, ts),
        )
        conn.execute("UPDATE fin_bills SET last_paid_period = ?, updated_at = ? WHERE id = ?", (period, ts, bill_id))
    row = conn.execute("SELECT * FROM fin_bills WHERE id = ?", (bill_id,)).fetchone()
    conn.close()
    return _bill_dict(row)


# ---------- Журнал операций ----------

@router.get("/transactions")
def list_transactions(
    type: Optional[str] = None,
    category: Optional[str] = None,
    date_from: Optional[str] = None,
    date_to: Optional[str] = None,
    limit: int = 200,
) -> Dict[str, Any]:
    conn = get_conn()
    sql = "SELECT * FROM fin_transactions WHERE 1=1"
    params: List[Any] = []
    if type:
        sql += " AND type = ?"
        params.append(type)
    if category:
        sql += " AND category = ?"
        params.append(category)
    if date_from:
        sql += " AND date_str >= ?"
        params.append(date_from)
    if date_to:
        sql += " AND date_str <= ?"
        params.append(date_to)
    sql += " ORDER BY date_str DESC, created_at DESC LIMIT ?"
    params.append(limit)
    rows = conn.execute(sql, params).fetchall()
    out = [_tx_dict(r) for r in rows]
    conn.close()
    return {"transactions": out}


@router.post("/transactions")
def create_transaction(payload: TxPayload) -> Dict[str, Any]:
    if payload.type not in VALID_TX_TYPES:
        raise HTTPException(400, f"Недопустимый тип операции: {payload.type}")
    conn = get_conn()
    tid = new_id("tx")
    ts = now_iso()
    d_str = payload.date_str or today_str()
    with conn:
        conn.execute(
            "INSERT INTO fin_transactions (id, type, category, amount, date_str, note, linked_bill_id, created_at) VALUES (?,?,?,?,?,?,?,?)",
            (tid, payload.type, payload.category, payload.amount, d_str, payload.note, payload.linked_bill_id, ts),
        )
    row = conn.execute("SELECT * FROM fin_transactions WHERE id = ?", (tid,)).fetchone()
    conn.close()
    return _tx_dict(row)


@router.patch("/transactions/{tx_id}")
def update_transaction(tx_id: str, patch: TxPatch) -> Dict[str, Any]:
    if patch.type is not None and patch.type not in VALID_TX_TYPES:
        raise HTTPException(400, f"Недопустимый тип операции: {patch.type}")
    conn = get_conn()
    row = conn.execute("SELECT id FROM fin_transactions WHERE id = ?", (tx_id,)).fetchone()
    if not row:
        conn.close()
        raise HTTPException(404, "Операция не найдена")
    fields = patch.dict(exclude_unset=True)
    if fields:
        sets = ", ".join(f"{k} = ?" for k in fields)
        vals = list(fields.values())
        with conn:
            conn.execute(f"UPDATE fin_transactions SET {sets} WHERE id = ?", (*vals, tx_id))
    row = conn.execute("SELECT * FROM fin_transactions WHERE id = ?", (tx_id,)).fetchone()
    conn.close()
    return _tx_dict(row)


@router.delete("/transactions/{tx_id}")
def delete_transaction(tx_id: str) -> Dict[str, Any]:
    conn = get_conn()
    with conn:
        conn.execute("DELETE FROM fin_transactions WHERE id = ?", (tx_id,))
    conn.close()
    return {"ok": True}


# ---------- Баланс ----------

@router.get("/balance")
def get_balance() -> Dict[str, Any]:
    conn = get_conn()
    opening = _get_opening_balance(conn)
    income = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'income'").fetchone()["s"]
    expense = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'expense'").fetchone()["s"]
    conn.close()
    return {"opening_balance": opening, "total_income": income, "total_expense": expense, "current_balance": opening + income - expense}


@router.put("/balance")
def set_balance(payload: BalancePayload) -> Dict[str, Any]:
    conn = get_conn()
    ts = now_iso()
    with conn:
        conn.execute(
            """INSERT INTO fin_settings (id, opening_balance, updated_at) VALUES ('singleton', ?, ?)
               ON CONFLICT(id) DO UPDATE SET opening_balance = excluded.opening_balance, updated_at = excluded.updated_at""",
            (payload.opening_balance, ts),
        )
    conn.close()
    return get_balance()


# ---------- Прогноз «сколько нужно к дате X» ----------

@router.get("/forecast")
def forecast(target_date: str, start_date: Optional[str] = None) -> Dict[str, Any]:
    try:
        target = date.fromisoformat(target_date)
    except Exception:
        raise HTTPException(400, "Некорректная дата окончания (ожидается YYYY-MM-DD)")
    today = date.today()

    if start_date:
        try:
            start = date.fromisoformat(start_date)
        except Exception:
            raise HTTPException(400, "Некорректная начальная дата (ожидается YYYY-MM-DD)")
        if start < today:
            raise HTTPException(400, "Начальная дата должна быть не раньше сегодняшней")
    else:
        start = today

    if target < start:
        raise HTTPException(400, "Дата окончания должна быть не раньше начальной")

    conn = get_conn()
    rows = conn.execute("SELECT * FROM fin_bills WHERE active = 1").fetchall()
    items: List[Dict[str, Any]] = []
    total_needed = 0.0
    for row in rows:
        b = _bill_dict(row)
        # Walk forward through every occurrence between start and target (handles
        # short-term periods within a single cycle as well as multi-month ones,
        # and periods that begin in the future, e.g. "with the next paycheck").
        if b["is_recurring"]:
            cursor = _next_occurrence(int(row["due_day"]), start)
            # Skip an occurrence already paid this period
            period = f"{cursor.year:04d}-{cursor.month:02d}"
            if row["last_paid_period"] == period:
                cursor = _next_occurrence(int(row["due_day"]), cursor + timedelta(days=1))
            while cursor <= target:
                items.append({
                    "bill_id": row["id"], "name": row["name"], "category": row["category"],
                    "amount": row["amount"], "due_date": cursor.isoformat(),
                })
                total_needed += row["amount"]
                nxt_month = cursor.month + 1
                nxt_year = cursor.year
                if nxt_month > 12:
                    nxt_month = 1
                    nxt_year += 1
                cursor = date(nxt_year, nxt_month, _clamp_day(nxt_year, nxt_month, row["due_day"]))
        else:
            if row["one_off_date"] and not row["last_paid_period"]:
                try:
                    d = date.fromisoformat(row["one_off_date"])
                except Exception:
                    continue
                if start <= d <= target:
                    items.append({
                        "bill_id": row["id"], "name": row["name"], "category": row["category"],
                        "amount": row["amount"], "due_date": d.isoformat(),
                    })
                    total_needed += row["amount"]

    opening = _get_opening_balance(conn)
    income = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'income'").fetchone()["s"]
    expense = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'expense'").fetchone()["s"]
    current_balance = opening + income - expense
    conn.close()

    items.sort(key=lambda i: i["due_date"])
    shortfall = max(0.0, total_needed - current_balance)
    return {
        "start_date": start.isoformat(),
        "target_date": target_date,
        "items": items,
        "total_needed": round(total_needed, 2),
        "current_balance": round(current_balance, 2),
        "shortfall": round(shortfall, 2),
        "surplus": round(max(0.0, current_balance - total_needed), 2),
    }


# ---------- Статистика ----------

@router.get("/stats")
def stats() -> Dict[str, Any]:
    conn = get_conn()
    opening = _get_opening_balance(conn)
    income = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'income'").fetchone()["s"]
    expense = conn.execute("SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'expense'").fetchone()["s"]

    month_start = today_str()[:7] + "-01"
    month_income = conn.execute(
        "SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'income' AND date_str >= ?", (month_start,)
    ).fetchone()["s"]
    month_expense = conn.execute(
        "SELECT COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'expense' AND date_str >= ?", (month_start,)
    ).fetchone()["s"]

    by_category = {}
    for r in conn.execute(
        "SELECT category, COALESCE(SUM(amount),0) as s FROM fin_transactions WHERE type = 'expense' AND date_str >= ? GROUP BY category",
        (month_start,),
    ).fetchall():
        by_category[r["category"]] = r["s"]

    active_bills = conn.execute("SELECT COUNT(*) as c FROM fin_bills WHERE active = 1").fetchone()["c"]
    conn.close()
    return {
        "current_balance": round(opening + income - expense, 2),
        "month_income": month_income,
        "month_expense": month_expense,
        "month_expense_by_category": by_category,
        "active_bills": active_bills,
    }

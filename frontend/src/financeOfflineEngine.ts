// Автономный (offline) движок для раздела «Финансы» — платежи, журнал
// операций, баланс и прогноз «сколько нужно накопить к дате X». Хранит
// данные в IndexedDB, с запасным вариантом в памяти сессии.

import { FinBalance, FinBill, FinForecast, FinForecastItem, FinStats, FinTransaction, FinTxType } from './financeTypes';

interface FinState {
  bills: FinBill[];
  transactions: FinTransaction[];
  openingBalance: number;
}

const DB_NAME = 'chitalka_finance_db';
const STORE_NAME = 'finance_state';
const STATE_KEY = 'v1';

let memState: FinState | null = null;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-4)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function periodOf(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function currentPeriod(): string {
  return periodOf(new Date());
}

function daysInMonth(year: number, month: number): number {
  return new Date(year, month + 1, 0).getDate();
}

function clampDay(year: number, month: number, day: number): number {
  return Math.min(day, daysInMonth(year, month));
}

function nextOccurrence(dueDay: number, after: Date): Date {
  let y = after.getFullYear();
  let m = after.getMonth();
  let candidate = new Date(y, m, clampDay(y, m, dueDay));
  if (candidate < stripTime(after)) {
    m += 1;
    if (m > 11) { m = 0; y += 1; }
    candidate = new Date(y, m, clampDay(y, m, dueDay));
  }
  return candidate;
}

function stripTime(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function toIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysBetween(a: Date, b: Date): number {
  return Math.round((stripTime(a).getTime() - stripTime(b).getTime()) / 86400000);
}

function createInitialState(): FinState {
  return { bills: [], transactions: [], openingBalance: 0 };
}

async function idbLoad(): Promise<FinState | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    return await new Promise((resolve) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
      };
      req.onsuccess = () => {
        try {
          const tx = req.result.transaction(STORE_NAME, 'readonly');
          const getReq = tx.objectStore(STORE_NAME).get(STATE_KEY);
          getReq.onsuccess = () => resolve(getReq.result || null);
          getReq.onerror = () => resolve(null);
        } catch {
          resolve(null);
        }
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

function idbSave(state: FinState): void {
  try {
    if (typeof indexedDB === 'undefined') return;
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    req.onsuccess = () => {
      try {
        const tx = req.result.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(state, STATE_KEY);
      } catch {}
    };
  } catch {}
}

async function getState(): Promise<FinState> {
  if (memState) return memState;
  const loaded = await idbLoad();
  memState = loaded || createInitialState();
  return memState;
}

function persist(): void {
  if (memState) idbSave(memState);
}

function decorateBill(b: FinBill): FinBill {
  const today = new Date();
  let nextDue: Date | null = null;
  let paidCurrent = false;
  if (b.is_recurring) {
    nextDue = nextOccurrence(b.due_day, today);
    const period = periodOf(nextDue);
    if (b.last_paid_period === period) {
      const after = new Date(nextDue);
      after.setDate(after.getDate() + 1);
      nextDue = nextOccurrence(b.due_day, after);
    }
    paidCurrent = b.last_paid_period === currentPeriod();
  } else {
    nextDue = b.one_off_date ? new Date(b.one_off_date + 'T00:00:00') : null;
    paidCurrent = !!b.last_paid_period;
  }
  const nextDueStr = nextDue ? toIso(nextDue) : null;
  return {
    ...b,
    next_due_date: nextDueStr,
    paid_current_period: paidCurrent,
    days_until_due: nextDue ? daysBetween(nextDue, today) : null,
  };
}

function totalsFromTx(transactions: FinTransaction[]) {
  let income = 0;
  let expense = 0;
  for (const t of transactions) {
    if (t.type === 'income') income += t.amount;
    else expense += t.amount;
  }
  return { income, expense };
}

export const financeOfflineApi = {
  async meta() {
    return {
      default_categories: [
        { id: 'аренда', label: 'Аренда квартиры', icon: '🏠' },
        { id: 'сплит', label: 'Сплит', icon: '💳' },
        { id: 'интернет', label: 'Интернет', icon: '🌐' },
        { id: 'маме', label: 'Маме', icon: '❤️' },
        { id: 'связь', label: 'Моб. связь', icon: '📱' },
        { id: 'свет', label: 'Свет', icon: '💡' },
        { id: 'лечение', label: 'Лечение', icon: '🏥' },
        { id: 'лекарства', label: 'Лекарства', icon: '💊' },
      ],
    };
  },

  // ---------- Платежи ----------
  async listBills(params: { active_only?: boolean } = {}) {
    const st = await getState();
    let rows = st.bills.slice();
    if (params.active_only !== false) rows = rows.filter((b) => b.active);
    rows = rows.map(decorateBill);
    rows.sort((a, b) => (a.next_due_date || '9999-99-99').localeCompare(b.next_due_date || '9999-99-99'));
    return { bills: rows };
  },

  async createBill(payload: Partial<FinBill>) {
    const st = await getState();
    const ts = nowIso();
    const bill: FinBill = {
      id: uid('bill'),
      name: payload.name || '',
      category: payload.category || 'другое',
      amount: payload.amount || 0,
      is_recurring: payload.is_recurring !== false,
      due_day: payload.due_day || 1,
      one_off_date: payload.one_off_date || null,
      active: true,
      last_paid_period: '',
      notes: payload.notes || '',
      created_at: ts,
      updated_at: ts,
      next_due_date: null,
      paid_current_period: false,
      days_until_due: null,
    };
    st.bills.unshift(decorateBill(bill));
    persist();
    return decorateBill(bill);
  },

  async updateBill(id: string, patch: Partial<FinBill>) {
    const st = await getState();
    const idx = st.bills.findIndex((b) => b.id === id);
    if (idx === -1) throw new Error('Платёж не найден');
    st.bills[idx] = decorateBill({ ...st.bills[idx], ...patch, updated_at: nowIso() });
    persist();
    return st.bills[idx];
  },

  async deleteBill(id: string) {
    const st = await getState();
    st.bills = st.bills.filter((b) => b.id !== id);
    persist();
    return { ok: true };
  },

  async payBill(id: string) {
    const st = await getState();
    const idx = st.bills.findIndex((b) => b.id === id);
    if (idx === -1) throw new Error('Платёж не найден');
    const bill = st.bills[idx];
    const period = bill.is_recurring ? currentPeriod() : 'once';
    const ts = nowIso();
    st.transactions.unshift({
      id: uid('tx'),
      type: 'expense',
      category: bill.category,
      amount: bill.amount,
      date_str: todayStr(),
      note: `Оплата: ${bill.name}`,
      linked_bill_id: id,
      created_at: ts,
    });
    st.bills[idx] = decorateBill({ ...bill, last_paid_period: period, updated_at: ts });
    persist();
    return st.bills[idx];
  },

  // ---------- Журнал операций ----------
  async listTransactions(params: { type?: FinTxType; category?: string; date_from?: string; date_to?: string; limit?: number } = {}) {
    const st = await getState();
    let rows = st.transactions.slice();
    if (params.type) rows = rows.filter((t) => t.type === params.type);
    if (params.category) rows = rows.filter((t) => t.category === params.category);
    if (params.date_from) rows = rows.filter((t) => t.date_str >= params.date_from!);
    if (params.date_to) rows = rows.filter((t) => t.date_str <= params.date_to!);
    rows.sort((a, b) => b.date_str.localeCompare(a.date_str) || b.created_at.localeCompare(a.created_at));
    if (params.limit) rows = rows.slice(0, params.limit);
    return { transactions: rows };
  },

  async createTransaction(payload: Partial<FinTransaction>) {
    const st = await getState();
    const tx: FinTransaction = {
      id: uid('tx'),
      type: (payload.type as FinTxType) || 'expense',
      category: payload.category || 'другое',
      amount: payload.amount || 0,
      date_str: payload.date_str || todayStr(),
      note: payload.note || '',
      linked_bill_id: payload.linked_bill_id || null,
      created_at: nowIso(),
    };
    st.transactions.unshift(tx);
    persist();
    return tx;
  },

  async updateTransaction(id: string, patch: Partial<FinTransaction>) {
    const st = await getState();
    const idx = st.transactions.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Операция не найдена');
    st.transactions[idx] = { ...st.transactions[idx], ...patch };
    persist();
    return st.transactions[idx];
  },

  async deleteTransaction(id: string) {
    const st = await getState();
    st.transactions = st.transactions.filter((t) => t.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Баланс ----------
  async getBalance(): Promise<FinBalance> {
    const st = await getState();
    const { income, expense } = totalsFromTx(st.transactions);
    return { opening_balance: st.openingBalance, total_income: income, total_expense: expense, current_balance: st.openingBalance + income - expense };
  },

  async setBalance(openingBalance: number): Promise<FinBalance> {
    const st = await getState();
    st.openingBalance = openingBalance;
    persist();
    return this.getBalance();
  },

  // ---------- Прогноз ----------
  async forecast(targetDateStr: string, startDateStr?: string): Promise<FinForecast> {
    const st = await getState();
    const target = new Date(targetDateStr + 'T00:00:00');
    const today = stripTime(new Date());

    let start: Date;
    if (startDateStr) {
      start = new Date(startDateStr + 'T00:00:00');
      if (start < today) throw new Error('Начальная дата должна быть не раньше сегодняшней');
    } else {
      start = today;
    }
    if (target < start) throw new Error('Дата окончания должна быть не раньше начальной');

    const items: FinForecastItem[] = [];
    let totalNeeded = 0;
    for (const b of st.bills.filter((x) => x.active)) {
      if (b.is_recurring) {
        let cursor = nextOccurrence(b.due_day, start);
        const period = periodOf(cursor);
        if (b.last_paid_period === period) {
          const after = new Date(cursor);
          after.setDate(after.getDate() + 1);
          cursor = nextOccurrence(b.due_day, after);
        }
        while (cursor <= target) {
          items.push({ bill_id: b.id, name: b.name, category: b.category, amount: b.amount, due_date: toIso(cursor) });
          totalNeeded += b.amount;
          let ny = cursor.getFullYear();
          let nm = cursor.getMonth() + 1;
          if (nm > 11) { nm = 0; ny += 1; }
          cursor = new Date(ny, nm, clampDay(ny, nm, b.due_day));
        }
      } else if (b.one_off_date && !b.last_paid_period) {
        const d = new Date(b.one_off_date + 'T00:00:00');
        if (d >= start && d <= target) {
          items.push({ bill_id: b.id, name: b.name, category: b.category, amount: b.amount, due_date: toIso(d) });
          totalNeeded += b.amount;
        }
      }
    }

    const { income, expense } = totalsFromTx(st.transactions);
    const currentBalance = st.openingBalance + income - expense;
    items.sort((a, b) => a.due_date.localeCompare(b.due_date));
    const shortfall = Math.max(0, totalNeeded - currentBalance);
    return {
      start_date: toIso(start),
      target_date: targetDateStr,
      items,
      total_needed: round2(totalNeeded),
      current_balance: round2(currentBalance),
      shortfall: round2(shortfall),
      surplus: round2(Math.max(0, currentBalance - totalNeeded)),
    };
  },

  // ---------- Статистика ----------
  async stats(): Promise<FinStats> {
    const st = await getState();
    const { income, expense } = totalsFromTx(st.transactions);
    const monthStart = todayStr().slice(0, 7) + '-01';
    const monthTx = st.transactions.filter((t) => t.date_str >= monthStart);
    const monthIncome = monthTx.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const monthExpense = monthTx.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const byCategory: Record<string, number> = {};
    for (const t of monthTx) {
      if (t.type !== 'expense') continue;
      byCategory[t.category] = (byCategory[t.category] || 0) + t.amount;
    }
    return {
      current_balance: round2(st.openingBalance + income - expense),
      month_income: monthIncome,
      month_expense: monthExpense,
      month_expense_by_category: byCategory,
      active_bills: st.bills.filter((b) => b.active).length,
    };
  },

  async exportAll() {
    const st = await getState();
    return { ...st, exported_at: nowIso() };
  },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

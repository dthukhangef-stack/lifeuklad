// Автономный (offline) движок для раздела «Быт» — повторяющиеся дела, доска
// идей/планов по комнате, список покупок. Хранит данные в IndexedDB, с
// запасным вариантом в памяти сессии (как в reflectionOfflineEngine.ts).

import {
  ChoreDueState, HouseholdChore, HouseholdChoreLogItem, HouseholdNote, HouseholdNoteStatus,
  HouseholdShoppingItem, HouseholdStats,
} from './householdTypes';

interface HouseholdState {
  chores: HouseholdChore[];
  choreLog: HouseholdChoreLogItem[];
  notes: HouseholdNote[];
  shopping: HouseholdShoppingItem[];
}

const DB_NAME = 'chitalka_household_db';
const STORE_NAME = 'household_state';
const STATE_KEY = 'v1';

let memState: HouseholdState | null = null;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-4)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function todayStr(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(dateStr + 'T00:00:00');
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(fromStr: string, toStr: string): number {
  const a = new Date(fromStr + 'T00:00:00').getTime();
  const b = new Date(toStr + 'T00:00:00').getTime();
  return Math.round((a - b) / 86400000);
}

function createInitialState(): HouseholdState {
  return { chores: [], choreLog: [], notes: [], shopping: [] };
}

async function idbLoad(): Promise<HouseholdState | null> {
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

function idbSave(state: HouseholdState): void {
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

async function getState(): Promise<HouseholdState> {
  if (memState) return memState;
  const loaded = await idbLoad();
  memState = loaded || createInitialState();
  return memState;
}

function persist(): void {
  if (memState) idbSave(memState);
}

function dueState(nextDueAt: string): ChoreDueState {
  const delta = daysBetween(nextDueAt, todayStr());
  if (delta < 0) return 'overdue';
  if (delta === 0) return 'today';
  return 'upcoming';
}

function decorateChore(c: HouseholdChore): HouseholdChore {
  const delta = daysBetween(c.next_due_at, todayStr());
  return { ...c, days_until_due: delta, due_state: dueState(c.next_due_at) };
}

export const householdOfflineApi = {
  // ---------- Дела ----------
  async listChores(params: { include_archived?: boolean } = {}) {
    const st = await getState();
    let rows = st.chores.slice();
    if (!params.include_archived) rows = rows.filter((c) => !c.archived);
    rows = rows.map(decorateChore);
    rows.sort((a, b) => a.next_due_at.localeCompare(b.next_due_at));
    return { chores: rows };
  },

  async createChore(payload: Partial<HouseholdChore>) {
    const st = await getState();
    const ts = nowIso();
    const recurrence = payload.recurrence_days || 7;
    const lastDone = payload.last_done_at || null;
    const nextDue = lastDone ? addDays(lastDone, recurrence) : todayStr();
    const chore: HouseholdChore = {
      id: uid('chore'),
      name: payload.name || '',
      category: payload.category || 'другое',
      icon: payload.icon || '🧹',
      color: payload.color || '#9ad1c9',
      recurrence_days: recurrence,
      last_done_at: lastDone,
      next_due_at: nextDue,
      notes: payload.notes || '',
      archived: false,
      created_at: ts,
      updated_at: ts,
      days_until_due: 0,
      due_state: 'today',
    };
    st.chores.unshift(decorateChore(chore));
    persist();
    return decorateChore(chore);
  },

  async updateChore(id: string, patch: Partial<HouseholdChore>) {
    const st = await getState();
    const idx = st.chores.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Дело не найдено');
    st.chores[idx] = decorateChore({ ...st.chores[idx], ...patch, updated_at: nowIso() });
    persist();
    return st.chores[idx];
  },

  async markChoreDone(id: string) {
    const st = await getState();
    const idx = st.chores.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Дело не найдено');
    const today = todayStr();
    const ts = nowIso();
    const next = addDays(today, st.chores[idx].recurrence_days);
    st.chores[idx] = decorateChore({ ...st.chores[idx], last_done_at: today, next_due_at: next, updated_at: ts });
    st.choreLog.unshift({ id: uid('chorelog'), chore_id: id, done_at: ts });
    persist();
    return st.chores[idx];
  },

  async deleteChore(id: string) {
    const st = await getState();
    st.chores = st.chores.filter((c) => c.id !== id);
    st.choreLog = st.choreLog.filter((l) => l.chore_id !== id);
    persist();
    return { ok: true };
  },

  async choreLog(id: string) {
    const st = await getState();
    const rows = st.choreLog.filter((l) => l.chore_id === id).sort((a, b) => b.done_at.localeCompare(a.done_at)).slice(0, 50);
    return { log: rows };
  },

  // ---------- Идеи/планы ----------
  async listNotes(params: { status?: string; category?: string; q?: string } = {}) {
    const st = await getState();
    let rows = st.notes.slice();
    if (params.status) rows = rows.filter((n) => n.status === params.status);
    if (params.category) rows = rows.filter((n) => n.category === params.category);
    if (params.q) {
      const needle = params.q.toLowerCase();
      rows = rows.filter((n) => n.title.toLowerCase().includes(needle) || n.content.toLowerCase().includes(needle));
    }
    rows.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || b.updated_at.localeCompare(a.updated_at));
    return { notes: rows };
  },

  async createNote(payload: Partial<HouseholdNote>) {
    const st = await getState();
    const ts = nowIso();
    const note: HouseholdNote = {
      id: uid('hnote'),
      title: payload.title || '',
      content: payload.content || '',
      category: payload.category || 'идея',
      status: (payload.status as HouseholdNoteStatus) || 'idea',
      tags: payload.tags || [],
      pinned: !!payload.pinned,
      created_at: ts,
      updated_at: ts,
    };
    st.notes.unshift(note);
    persist();
    return note;
  },

  async updateNote(id: string, patch: Partial<HouseholdNote>) {
    const st = await getState();
    const idx = st.notes.findIndex((n) => n.id === id);
    if (idx === -1) throw new Error('Заметка не найдена');
    st.notes[idx] = { ...st.notes[idx], ...patch, updated_at: nowIso() };
    persist();
    return st.notes[idx];
  },

  async deleteNote(id: string) {
    const st = await getState();
    st.notes = st.notes.filter((n) => n.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Список покупок ----------
  async listShopping(params: { done?: boolean } = {}) {
    const st = await getState();
    let rows = st.shopping.slice();
    if (params.done !== undefined) rows = rows.filter((s) => s.done === params.done);
    rows.sort((a, b) => Number(a.done) - Number(b.done) || b.created_at.localeCompare(a.created_at));
    return { items: rows };
  },

  async createShoppingItem(payload: Partial<HouseholdShoppingItem>) {
    const st = await getState();
    const item: HouseholdShoppingItem = {
      id: uid('shop'),
      name: payload.name || '',
      note: payload.note || '',
      category: payload.category || 'продукты',
      done: false,
      created_at: nowIso(),
    };
    st.shopping.unshift(item);
    persist();
    return item;
  },

  async updateShoppingItem(id: string, patch: Partial<HouseholdShoppingItem>) {
    const st = await getState();
    const idx = st.shopping.findIndex((s) => s.id === id);
    if (idx === -1) throw new Error('Покупка не найдена');
    st.shopping[idx] = { ...st.shopping[idx], ...patch };
    persist();
    return st.shopping[idx];
  },

  async deleteShoppingItem(id: string) {
    const st = await getState();
    st.shopping = st.shopping.filter((s) => s.id !== id);
    persist();
    return { ok: true };
  },

  async clearDoneShopping() {
    const st = await getState();
    st.shopping = st.shopping.filter((s) => !s.done);
    persist();
    return { ok: true };
  },

  // ---------- Статистика ----------
  async stats(): Promise<HouseholdStats> {
    const st = await getState();
    const chores = st.chores.filter((c) => !c.archived).map(decorateChore);
    const overdue = chores.filter((c) => c.due_state === 'overdue').length;
    const dueToday = chores.filter((c) => c.due_state === 'today').length;
    const notesByStatus: Partial<Record<HouseholdNoteStatus, number>> = {};
    for (const n of st.notes) notesByStatus[n.status] = (notesByStatus[n.status] || 0) + 1;
    const shoppingPending = st.shopping.filter((s) => !s.done).length;
    return {
      chores_total: chores.length,
      chores_overdue: overdue,
      chores_due_today: dueToday,
      notes_total: st.notes.length,
      notes_by_status: notesByStatus,
      shopping_pending: shoppingPending,
    };
  },

  async exportAll(): Promise<HouseholdState & { exported_at: string }> {
    const st = await getState();
    return { ...st, exported_at: nowIso() };
  },
};

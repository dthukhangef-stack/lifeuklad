// Автономный (offline) движок для раздела «Рефлексия», используется когда нет
// PC-сервера (например standalone Читалка.html на телефоне). Хранит записи в
// IndexedDB, с запасным вариантом — только в памяти сессии.

import { ReflEntry, ReflCategory } from './reflectionTypes';

interface ReflState {
  entries: ReflEntry[];
}

const DB_NAME = 'chitalka_reflection_db';
const STORE_NAME = 'reflection_state';
const STATE_KEY = 'v1';

let memState: ReflState | null = null;

function uid(): string {
  return `refl_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-4)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function createInitialState(): ReflState {
  return { entries: [] };
}

async function idbLoad(): Promise<ReflState | null> {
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

function idbSave(state: ReflState): void {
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

async function getState(): Promise<ReflState> {
  if (memState) return memState;
  const loaded = await idbLoad();
  memState = loaded || createInitialState();
  return memState;
}

function persist(): void {
  if (memState) idbSave(memState);
}

function textMatch(q: string, ...vals: (string | undefined | null)[]): boolean {
  const needle = q.toLowerCase();
  return vals.some((v) => (v || '').toLowerCase().includes(needle));
}

export const reflectionOfflineApi = {
  async listEntries(
    params: { category?: string; status?: string; q?: string; entity_id?: string; pinned?: boolean } = {}
  ) {
    const st = await getState();
    let rows = st.entries.slice();
    if (params.category) rows = rows.filter((e) => e.category === params.category);
    if (params.status !== undefined) rows = rows.filter((e) => e.status === params.status);
    if (params.entity_id) rows = rows.filter((e) => e.linked_entity_ids.includes(params.entity_id!));
    if (params.pinned !== undefined) rows = rows.filter((e) => e.pinned === params.pinned);
    if (params.q) rows = rows.filter((e) => textMatch(params.q!, e.title, e.content));
    rows.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || b.created_at.localeCompare(a.created_at));
    return { entries: rows };
  },

  async createEntry(payload: Partial<ReflEntry>) {
    const st = await getState();
    const ts = nowIso();
    const entry: ReflEntry = {
      id: uid(),
      category: (payload.category as ReflCategory) || 'note',
      title: payload.title || '',
      content: payload.content || '',
      status: payload.status || '',
      linked_entity_ids: payload.linked_entity_ids || [],
      audio_url: payload.audio_url || '',
      pinned: !!payload.pinned,
      created_at: ts,
      updated_at: ts,
    };
    st.entries.unshift(entry);
    persist();
    return entry;
  },

  async updateEntry(id: string, patch: Partial<ReflEntry>) {
    const st = await getState();
    const idx = st.entries.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Запись не найдена');
    st.entries[idx] = { ...st.entries[idx], ...patch, updated_at: nowIso() };
    persist();
    return st.entries[idx];
  },

  async deleteEntry(id: string) {
    const st = await getState();
    st.entries = st.entries.filter((e) => e.id !== id);
    persist();
    return { ok: true };
  },

  async stats() {
    const st = await getState();
    const by_category: Record<string, number> = {};
    const totest_by_status: Record<string, number> = {};
    const plan_by_status: Record<string, number> = {};
    for (const e of st.entries) {
      by_category[e.category] = (by_category[e.category] || 0) + 1;
      if (e.category === 'totest') {
        const s = e.status || 'not_started';
        totest_by_status[s] = (totest_by_status[s] || 0) + 1;
      }
      if (e.category === 'plan') {
        const s = e.status || 'not_started';
        plan_by_status[s] = (plan_by_status[s] || 0) + 1;
      }
    }
    return { total: st.entries.length, by_category, totest_by_status, plan_by_status };
  },

  async exportAll(): Promise<ReflState & { exported_at: string }> {
    const st = await getState();
    return { ...st, exported_at: nowIso() };
  },
};

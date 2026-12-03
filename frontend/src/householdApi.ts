import { householdOfflineApi } from './householdOfflineEngine';
import { authFetch } from './auth';
import { HouseholdChore, HouseholdChoreLogItem, HouseholdNote, HouseholdShoppingItem, HouseholdStats } from './householdTypes';

let modeResolved = false;
let serverAvailable = false;

async function checkMode(): Promise<boolean> {
  if (modeResolved) return serverAvailable;
  try {
    if (
      typeof window !== 'undefined' &&
      (window.location.protocol === 'file:' ||
        window.location.protocol === 'content:' ||
        window.location.origin === 'null' ||
        (window as any).__CHITALKA_STANDALONE__ === true)
    ) {
      modeResolved = true;
      serverAvailable = false;
      return false;
    }
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 1200);
    try {
      const response = await fetch('/api/auth/status', { signal: ctrl.signal });
      // Keep 4xx (for example an auth challenge) as a reachable server;
      // a 5xx response should leave the feature in offline mode.
      serverAvailable = response.status < 500;
    } finally {
      window.clearTimeout(t);
    }
  } catch {
    serverAvailable = false;
  }
  modeResolved = true;
  return serverAvailable;
}

async function jsonReq<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await authFetch(url, init);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
}

function qs(params: Record<string, any>): string {
  const u = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue;
    u.set(k, String(v));
  }
  const s = u.toString();
  return s ? `?${s}` : '';
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

export const householdApi = {
  isServerMode: () => serverAvailable,

  // ---------- Дела ----------
  listChores: async (params: { include_archived?: boolean } = {}): Promise<{ chores: HouseholdChore[] }> => {
    if (await checkMode()) return jsonReq(`/api/household/chores${qs(params)}`);
    return householdOfflineApi.listChores(params);
  },
  createChore: async (payload: Partial<HouseholdChore>): Promise<HouseholdChore> => {
    if (await checkMode()) return jsonReq('/api/household/chores', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return householdOfflineApi.createChore(payload);
  },
  updateChore: async (id: string, patch: Partial<HouseholdChore>): Promise<HouseholdChore> => {
    if (await checkMode()) return jsonReq(`/api/household/chores/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return householdOfflineApi.updateChore(id, patch);
  },
  markChoreDone: async (id: string): Promise<HouseholdChore> => {
    if (await checkMode()) return jsonReq(`/api/household/chores/${id}/done`, { method: 'POST' });
    return householdOfflineApi.markChoreDone(id);
  },
  deleteChore: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/household/chores/${id}`, { method: 'DELETE' });
    return householdOfflineApi.deleteChore(id);
  },
  choreLog: async (id: string): Promise<{ log: HouseholdChoreLogItem[] }> => {
    if (await checkMode()) return jsonReq(`/api/household/chores/${id}/log`);
    return householdOfflineApi.choreLog(id);
  },

  // ---------- Идеи/планы ----------
  listNotes: async (params: { status?: string; category?: string; q?: string } = {}): Promise<{ notes: HouseholdNote[] }> => {
    if (await checkMode()) return jsonReq(`/api/household/notes${qs(params)}`);
    return householdOfflineApi.listNotes(params);
  },
  createNote: async (payload: Partial<HouseholdNote>): Promise<HouseholdNote> => {
    if (await checkMode()) return jsonReq('/api/household/notes', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return householdOfflineApi.createNote(payload);
  },
  updateNote: async (id: string, patch: Partial<HouseholdNote>): Promise<HouseholdNote> => {
    if (await checkMode()) return jsonReq(`/api/household/notes/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return householdOfflineApi.updateNote(id, patch);
  },
  deleteNote: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/household/notes/${id}`, { method: 'DELETE' });
    return householdOfflineApi.deleteNote(id);
  },

  // ---------- Список покупок ----------
  listShopping: async (params: { done?: boolean } = {}): Promise<{ items: HouseholdShoppingItem[] }> => {
    if (await checkMode()) return jsonReq(`/api/household/shopping${qs(params)}`);
    return householdOfflineApi.listShopping(params);
  },
  createShoppingItem: async (payload: Partial<HouseholdShoppingItem>): Promise<HouseholdShoppingItem> => {
    if (await checkMode()) return jsonReq('/api/household/shopping', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return householdOfflineApi.createShoppingItem(payload);
  },
  updateShoppingItem: async (id: string, patch: Partial<HouseholdShoppingItem>): Promise<HouseholdShoppingItem> => {
    if (await checkMode()) return jsonReq(`/api/household/shopping/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return householdOfflineApi.updateShoppingItem(id, patch);
  },
  deleteShoppingItem: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/household/shopping/${id}`, { method: 'DELETE' });
    return householdOfflineApi.deleteShoppingItem(id);
  },
  clearDoneShopping: async (): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq('/api/household/shopping/clear-done', { method: 'DELETE' });
    return householdOfflineApi.clearDoneShopping();
  },

  // ---------- Статистика ----------
  getStats: async (): Promise<HouseholdStats> => {
    if (await checkMode()) return jsonReq('/api/household/stats');
    return householdOfflineApi.stats();
  },
};

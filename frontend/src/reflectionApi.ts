import { reflectionOfflineApi } from './reflectionOfflineEngine';
import { authFetch } from './auth';
import { ReflEntry, ReflMeta, ReflStats, REFL_CATEGORIES_FALLBACK, REFL_STATUSES_BY_CATEGORY_FALLBACK, REFL_STATUS_LABELS_FALLBACK } from './reflectionTypes';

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

export const reflectionApi = {
  isServerMode: () => serverAvailable,

  getMeta: async (): Promise<ReflMeta> => {
    if (await checkMode()) {
      try {
        return await jsonReq('/api/reflection/meta');
      } catch {
        /* fall through to fallback below */
      }
    }
    return {
      categories: REFL_CATEGORIES_FALLBACK,
      statuses_by_category: REFL_STATUSES_BY_CATEGORY_FALLBACK,
      status_labels: REFL_STATUS_LABELS_FALLBACK,
    };
  },

  listEntries: async (
    params: { category?: string; status?: string; q?: string; entity_id?: string; pinned?: boolean } = {}
  ): Promise<{ entries: ReflEntry[] }> => {
    if (await checkMode()) return jsonReq(`/api/reflection/entries${qs(params)}`);
    return reflectionOfflineApi.listEntries(params);
  },

  createEntry: async (payload: Partial<ReflEntry>): Promise<ReflEntry> => {
    if (await checkMode()) {
      return jsonReq('/api/reflection/entries', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    }
    return reflectionOfflineApi.createEntry(payload);
  },

  updateEntry: async (id: string, patch: Partial<ReflEntry>): Promise<ReflEntry> => {
    if (await checkMode()) {
      return jsonReq(`/api/reflection/entries/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    }
    return reflectionOfflineApi.updateEntry(id, patch);
  },

  deleteEntry: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/reflection/entries/${id}`, { method: 'DELETE' });
    return reflectionOfflineApi.deleteEntry(id);
  },

  getStats: async (): Promise<ReflStats> => {
    if (await checkMode()) return jsonReq('/api/reflection/stats');
    return reflectionOfflineApi.stats();
  },

  // Голосовая запись: в серверном режиме — загрузка аудио + расшифровка
  // faster-whisper на бэкенде. В офлайн-режиме вызывающий код сам получает
  // текст через Web Speech API браузера и передаёт его сюда как обычную запись.
  createVoiceEntry: async (opts: {
    audioBlob: Blob;
    filename: string;
    category: string;
    title?: string;
    linkedEntityIds?: string[];
  }): Promise<ReflEntry> => {
    if (await checkMode()) {
      const fd = new FormData();
      fd.append('audio', opts.audioBlob, opts.filename);
      fd.append('category', opts.category);
      fd.append('title', opts.title || '');
      fd.append('linked_entity_ids', JSON.stringify(opts.linkedEntityIds || []));
      const res = await authFetch('/api/reflection/voice', { method: 'POST', body: fd });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    }
    throw new Error('Голосовая расшифровка на сервере недоступна в офлайн-режиме');
  },
};

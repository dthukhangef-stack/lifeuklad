import { bioOfflineApi } from './bioOfflineEngine';
import { authFetch } from './auth';
import {
  BioEntity, BioEntry, BioFactCard, BioGraph, BioIntakeLog, BioMindmap,
  BioMindmapMeta, BioRelation, BioStats, MindmapData,
} from './bioTypes';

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

export const bioApi = {
  isServerMode: () => serverAvailable,

  // ---------- Entities ----------
  listEntities: async (params: { kind?: string; q?: string; archived?: boolean } = {}): Promise<{ entities: BioEntity[] }> => {
    if (await checkMode()) return jsonReq(`/api/bio/entities${qs(params)}`);
    return bioOfflineApi.listEntities(params);
  },
  createEntity: async (payload: Partial<BioEntity>): Promise<BioEntity> => {
    if (await checkMode()) return jsonReq('/api/bio/entities', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return bioOfflineApi.createEntity(payload);
  },
  updateEntity: async (id: string, patch: Partial<BioEntity>): Promise<BioEntity> => {
    if (await checkMode()) return jsonReq(`/api/bio/entities/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return bioOfflineApi.updateEntity(id, patch);
  },
  deleteEntity: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/bio/entities/${id}`, { method: 'DELETE' });
    return bioOfflineApi.deleteEntity(id);
  },

  // ---------- Entries ----------
  listEntries: async (params: { type?: string; entity_id?: string; q?: string; pinned?: boolean } = {}): Promise<{ entries: BioEntry[] }> => {
    if (await checkMode()) return jsonReq(`/api/bio/entries${qs(params)}`);
    return bioOfflineApi.listEntries(params);
  },
  getEntry: async (id: string): Promise<BioEntry> => {
    if (await checkMode()) return jsonReq(`/api/bio/entries/${encodeURIComponent(id)}`);
    return bioOfflineApi.getEntry(id);
  },
  createEntry: async (payload: Partial<BioEntry> & { entity_ids?: string[] }): Promise<BioEntry> => {
    if (await checkMode()) return jsonReq('/api/bio/entries', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return bioOfflineApi.createEntry(payload);
  },
  updateEntry: async (id: string, patch: Partial<BioEntry> & { entity_ids?: string[] }): Promise<BioEntry> => {
    if (await checkMode()) return jsonReq(`/api/bio/entries/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return bioOfflineApi.updateEntry(id, patch);
  },
  deleteEntry: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/bio/entries/${id}`, { method: 'DELETE' });
    return bioOfflineApi.deleteEntry(id);
  },

  // ---------- Relations / graph ----------
  listRelations: async (ref?: string): Promise<{ relations: BioRelation[] }> => {
    if (await checkMode()) return jsonReq(`/api/bio/relations${qs({ ref })}`);
    return bioOfflineApi.listRelations(ref);
  },
  createRelation: async (payload: { from_ref: string; to_ref: string; relation_type?: string; note?: string }): Promise<BioRelation> => {
    if (await checkMode()) return jsonReq('/api/bio/relations', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return bioOfflineApi.createRelation(payload);
  },
  deleteRelation: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/bio/relations/${id}`, { method: 'DELETE' });
    return bioOfflineApi.deleteRelation(id);
  },
  getGraph: async (): Promise<BioGraph> => {
    if (await checkMode()) return jsonReq('/api/bio/graph');
    return bioOfflineApi.getGraph();
  },

  // ---------- Intake diary ----------
  listIntake: async (params: { date_from?: string; date_to?: string; entity_id?: string } = {}): Promise<{ intake: BioIntakeLog[] }> => {
    if (await checkMode()) return jsonReq(`/api/bio/intake${qs(params)}`);
    return bioOfflineApi.listIntake(params);
  },
  getCalendar: async (month: string): Promise<{ month: string; days: Record<string, BioIntakeLog[]> }> => {
    if (await checkMode()) return jsonReq(`/api/bio/intake/calendar${qs({ month })}`);
    return bioOfflineApi.getCalendar(month);
  },
  createIntake: async (payload: Partial<BioIntakeLog>): Promise<BioIntakeLog> => {
    if (await checkMode()) return jsonReq('/api/bio/intake', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return bioOfflineApi.createIntake(payload);
  },
  updateIntake: async (id: string, patch: Partial<BioIntakeLog>): Promise<BioIntakeLog> => {
    if (await checkMode()) return jsonReq(`/api/bio/intake/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return bioOfflineApi.updateIntake(id, patch);
  },
  deleteIntake: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/bio/intake/${id}`, { method: 'DELETE' });
    return bioOfflineApi.deleteIntake(id);
  },

  // ---------- Fact cards ----------
  listCards: async (params: { entity_id?: string; entry_id?: string; q?: string } = {}): Promise<{ cards: BioFactCard[] }> => {
    if (await checkMode()) return jsonReq(`/api/bio/cards${qs(params)}`);
    return bioOfflineApi.listCards(params);
  },
  createCard: async (payload: Partial<BioFactCard>): Promise<BioFactCard> => {
    if (await checkMode()) return jsonReq('/api/bio/cards', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return bioOfflineApi.createCard(payload);
  },
  updateCard: async (id: string, patch: Partial<BioFactCard>): Promise<BioFactCard> => {
    if (await checkMode()) return jsonReq(`/api/bio/cards/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return bioOfflineApi.updateCard(id, patch);
  },
  deleteCard: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/bio/cards/${id}`, { method: 'DELETE' });
    return bioOfflineApi.deleteCard(id);
  },

  // ---------- Mindmaps ----------
  listMindmaps: async (): Promise<{ mindmaps: BioMindmapMeta[] }> => {
    if (await checkMode()) return jsonReq('/api/bio/mindmaps');
    return bioOfflineApi.listMindmaps();
  },
  createMindmap: async (payload: { title?: string; data_json?: MindmapData }): Promise<BioMindmap> => {
    if (await checkMode()) return jsonReq('/api/bio/mindmaps', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return bioOfflineApi.createMindmap(payload);
  },
  getMindmap: async (id: string): Promise<BioMindmap> => {
    if (await checkMode()) return jsonReq(`/api/bio/mindmaps/${id}`);
    return bioOfflineApi.getMindmap(id);
  },
  saveMindmap: async (id: string, patch: { title?: string; data_json?: MindmapData }): Promise<BioMindmap> => {
    if (await checkMode()) return jsonReq(`/api/bio/mindmaps/${id}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return bioOfflineApi.saveMindmap(id, patch);
  },
  deleteMindmap: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/bio/mindmaps/${id}`, { method: 'DELETE' });
    return bioOfflineApi.deleteMindmap(id);
  },

  // ---------- Search & stats ----------
  search: async (q: string): Promise<{ entities: BioEntity[]; entries: BioEntry[]; cards: BioFactCard[] }> => {
    if (await checkMode()) return jsonReq(`/api/bio/search${qs({ q })}`);
    return bioOfflineApi.search(q);
  },
  getStats: async (): Promise<BioStats> => {
    if (await checkMode()) return jsonReq('/api/bio/stats');
    return bioOfflineApi.getStats();
  },

  // ---------- Export / backup ----------
  /** Server mode: regenerates data/bio_vault/ Markdown backup on disk.
   * Offline mode: there's no server disk to write to, so this is a no-op
   * (use downloadJsonBackup() instead to get a file the user can save). */
  exportVaultMarkdown: async (): Promise<{ path: string; files: number } | null> => {
    if (await checkMode()) return jsonReq('/api/bio/export/vault', { method: 'POST' });
    return null;
  },

  /** Triggers a browser download of a full backup (zip with Markdown+JSON on
   * the server, or a plain JSON file of the IndexedDB state offline). */
  downloadBackup: async (): Promise<void> => {
    if (await checkMode()) {
      const res = await authFetch('/api/bio/export/zip');
      if (!res.ok) throw new Error('Не удалось выгрузить бэкап');
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = disposition.match(/filename="?([^"]+)"?/);
      triggerDownload(blob, match?.[1] || 'biohacking_export.zip');
      return;
    }
    const data = await bioOfflineApi.exportAll();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const stamp = new Date().toISOString().slice(0, 16).replace(/-/g, '').replace(/:/g, '').replace(/T/g, '').replace(/(\d{8})(\d{4})/, '$1_$2');
    triggerDownload(blob, `biohacking_export_${stamp}.json`);
  },
};

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

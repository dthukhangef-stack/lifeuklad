import { learningOfflineApi } from './learningOfflineEngine';
import { authFetch } from './auth';
import {
  LearnAudioNote, LearnConcept, LearnDiaryEntry, LearnEntry, LearnFactCard, LearnGraph,
  LearnMarginNote, LearnMindmap, LearnMindmapMeta, LearnRelation, LearnStats, LearnTopic,
} from './learningTypes';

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

export const learningApi = {
  isServerMode: () => serverAvailable,
  ensureServerMode: () => checkMode(),

  // ---------- Topics ----------
  listTopics: async (params: { status?: string; q?: string; archived?: boolean } = {}): Promise<{ topics: LearnTopic[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/topics${qs(params)}`);
    return learningOfflineApi.listTopics(params);
  },
  createTopic: async (payload: Partial<LearnTopic>): Promise<LearnTopic> => {
    if (await checkMode()) return jsonReq('/api/learning/topics', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return learningOfflineApi.createTopic(payload);
  },
  getTopic: async (id: string): Promise<LearnTopic> => {
    if (await checkMode()) return jsonReq(`/api/learning/topics/${id}`);
    return learningOfflineApi.getTopic(id);
  },
  updateTopic: async (id: string, patch: Partial<LearnTopic>): Promise<LearnTopic> => {
    if (await checkMode()) return jsonReq(`/api/learning/topics/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return learningOfflineApi.updateTopic(id, patch);
  },
  deleteTopic: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/topics/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteTopic(id);
  },

  // ---------- Concepts ----------
  listConcepts: async (params: { topic_id?: string; q?: string } = {}): Promise<{ concepts: LearnConcept[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/concepts${qs(params)}`);
    return learningOfflineApi.listConcepts(params);
  },
  createConcept: async (payload: Partial<LearnConcept> & { topic_id: string }): Promise<LearnConcept> => {
    if (await checkMode()) return jsonReq('/api/learning/concepts', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return learningOfflineApi.createConcept(payload);
  },
  updateConcept: async (id: string, patch: Partial<LearnConcept>): Promise<LearnConcept> => {
    if (await checkMode()) return jsonReq(`/api/learning/concepts/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return learningOfflineApi.updateConcept(id, patch);
  },
  deleteConcept: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/concepts/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteConcept(id);
  },

  // ---------- Entries ----------
  listEntries: async (params: { topic_id?: string; concept_id?: string; type?: string; q?: string } = {}): Promise<{ entries: LearnEntry[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/entries${qs(params)}`);
    return learningOfflineApi.listEntries(params);
  },
  createEntry: async (payload: Partial<LearnEntry> & { topic_id: string; concept_ids?: string[] }): Promise<LearnEntry> => {
    if (await checkMode()) return jsonReq('/api/learning/entries', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return learningOfflineApi.createEntry(payload);
  },
  getEntry: async (id: string): Promise<LearnEntry> => {
    if (await checkMode()) return jsonReq(`/api/learning/entries/${id}`);
    return learningOfflineApi.getEntry(id);
  },
  updateEntry: async (id: string, patch: Partial<LearnEntry> & { concept_ids?: string[] }): Promise<LearnEntry> => {
    if (await checkMode()) return jsonReq(`/api/learning/entries/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return learningOfflineApi.updateEntry(id, patch);
  },
  deleteEntry: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/entries/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteEntry(id);
  },

  // ---------- Margin notes ----------
  createMarginNote: async (payload: Partial<LearnMarginNote> & { entry_id: string }): Promise<LearnMarginNote> => {
    if (await checkMode()) return jsonReq('/api/learning/margin-notes', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return learningOfflineApi.createMarginNote(payload);
  },
  updateMarginNote: async (id: string, patch: { note?: string }): Promise<LearnMarginNote> => {
    if (await checkMode()) return jsonReq(`/api/learning/margin-notes/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return learningOfflineApi.updateMarginNote(id, patch);
  },
  deleteMarginNote: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/margin-notes/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteMarginNote(id);
  },

  // ---------- Audio (аудиомысли) ----------
  listAudio: async (params: { topic_id?: string; entry_id?: string } = {}): Promise<{ audio_notes: LearnAudioNote[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/audio${qs(params)}`);
    return learningOfflineApi.listAudio(params);
  },
  createAudioNote: async (opts: { audioBlob: Blob; filename: string; topicId: string; entryId?: string | null; title?: string; comment?: string }): Promise<LearnAudioNote> => {
    if (await checkMode()) {
      const fd = new FormData();
      fd.append('audio', opts.audioBlob, opts.filename);
      fd.append('topic_id', opts.topicId);
      fd.append('title', opts.title?.trim() || '');
      fd.append('comment', opts.comment?.trim() || '');
      if (opts.entryId) fd.append('entry_id', opts.entryId);
      const res = await authFetch('/api/learning/audio', { method: 'POST', body: fd });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    }
    throw new Error('offline-handled-by-caller');
  },
  createAudioTextNote: async (payload: { topic_id: string; entry_id?: string | null; title: string; transcript: string; comment: string }): Promise<LearnAudioNote> => {
    if (await checkMode()) {
      return jsonReq('/api/learning/audio/text', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    }
    return learningOfflineApi.createAudioNoteOffline(payload);
  },
  createAudioNoteOffline: (payload: { topic_id: string; entry_id?: string | null; title?: string; transcript: string; comment?: string; audioBlob?: Blob; duration_sec?: number }) =>
    learningOfflineApi.createAudioNoteOffline(payload),
  deleteAudio: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/audio/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteAudio(id);
  },

  // ---------- Relations / graph ----------
  listRelations: async (ref?: string): Promise<{ relations: LearnRelation[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/relations${qs({ ref })}`);
    return learningOfflineApi.listRelations(ref);
  },
  createRelation: async (payload: { from_ref: string; to_ref: string; relation_type?: string; note?: string }): Promise<LearnRelation> => {
    if (await checkMode()) return jsonReq('/api/learning/relations', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return learningOfflineApi.createRelation(payload);
  },
  deleteRelation: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/relations/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteRelation(id);
  },
  getGraph: async (topicId?: string): Promise<LearnGraph> => {
    if (await checkMode()) return jsonReq(`/api/learning/graph${qs({ topic_id: topicId })}`);
    return learningOfflineApi.getGraph(topicId);
  },

  // ---------- Fact cards / проверка знаний ----------
  listFactCards: async (params: { topic_id?: string; concept_id?: string; q?: string } = {}): Promise<{ cards: LearnFactCard[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/cards${qs(params)}`);
    return learningOfflineApi.listFactCards(params);
  },
  listDueCards: async (topicId?: string): Promise<{ cards: LearnFactCard[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/cards/due${qs({ topic_id: topicId })}`);
    return learningOfflineApi.listDueCards(topicId);
  },
  createFactCard: async (payload: Partial<LearnFactCard> & { topic_id: string }): Promise<LearnFactCard> => {
    if (await checkMode()) return jsonReq('/api/learning/cards', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return learningOfflineApi.createFactCard(payload);
  },
  updateFactCard: async (id: string, patch: Partial<LearnFactCard>): Promise<LearnFactCard> => {
    if (await checkMode()) return jsonReq(`/api/learning/cards/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return learningOfflineApi.updateFactCard(id, patch);
  },
  reviewFactCard: async (id: string, correct: boolean): Promise<LearnFactCard> => {
    if (await checkMode()) return jsonReq(`/api/learning/cards/${id}/review`, { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify({ correct }) });
    return learningOfflineApi.reviewFactCard(id, correct);
  },
  deleteFactCard: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/cards/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteFactCard(id);
  },

  // ---------- Mindmaps ----------
  listMindmaps: async (topicId?: string): Promise<{ mindmaps: LearnMindmapMeta[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/mindmaps${qs({ topic_id: topicId })}`);
    return learningOfflineApi.listMindmaps(topicId);
  },
  createMindmap: async (payload: { topic_id: string; title?: string; data_json?: any }): Promise<LearnMindmap> => {
    if (await checkMode()) return jsonReq('/api/learning/mindmaps', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return learningOfflineApi.createMindmap(payload);
  },
  getMindmap: async (id: string): Promise<LearnMindmap> => {
    if (await checkMode()) return jsonReq(`/api/learning/mindmaps/${id}`);
    return learningOfflineApi.getMindmap(id);
  },
  saveMindmap: async (id: string, patch: { title?: string; data_json?: any }): Promise<LearnMindmap> => {
    if (await checkMode()) return jsonReq(`/api/learning/mindmaps/${id}`, { method: 'PUT', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return learningOfflineApi.saveMindmap(id, patch);
  },
  deleteMindmap: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/mindmaps/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteMindmap(id);
  },

  // ---------- Diary ----------
  listDiary: async (params: { topic_id?: string; date_from?: string; date_to?: string } = {}): Promise<{ diary: LearnDiaryEntry[] }> => {
    if (await checkMode()) return jsonReq(`/api/learning/diary${qs(params)}`);
    return learningOfflineApi.listDiary(params);
  },
  createDiaryEntry: async (payload: Partial<LearnDiaryEntry> & { topic_id: string }): Promise<LearnDiaryEntry> => {
    if (await checkMode()) return jsonReq('/api/learning/diary', { method: 'POST', headers: JSON_HEADERS, body: JSON.stringify(payload) });
    return learningOfflineApi.createDiaryEntry(payload);
  },
  updateDiaryEntry: async (id: string, patch: Partial<LearnDiaryEntry>): Promise<LearnDiaryEntry> => {
    if (await checkMode()) return jsonReq(`/api/learning/diary/${id}`, { method: 'PATCH', headers: JSON_HEADERS, body: JSON.stringify(patch) });
    return learningOfflineApi.updateDiaryEntry(id, patch);
  },
  deleteDiaryEntry: async (id: string): Promise<{ ok: boolean }> => {
    if (await checkMode()) return jsonReq(`/api/learning/diary/${id}`, { method: 'DELETE' });
    return learningOfflineApi.deleteDiaryEntry(id);
  },

  // ---------- Stats ----------
  getStats: async (): Promise<LearnStats> => {
    if (await checkMode()) return jsonReq('/api/learning/stats');
    return learningOfflineApi.stats();
  },
};

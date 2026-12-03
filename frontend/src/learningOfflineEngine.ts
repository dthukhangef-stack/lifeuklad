// Автономный (offline) движок для раздела «Обучение», используется когда нет
// PC-сервера (например standalone Читалка.html на телефоне). Хранит данные в
// IndexedDB, с запасным вариантом — только в памяти сессии.

import {
  LearnAudioNote, LearnConcept, LearnDiaryEntry, LearnEntry, LearnFactCard,
  LearnMarginNote, LearnMindmap, LearnRelation, LearnTopic, LearnTopicStatus,
} from './learningTypes';

interface LearnState {
  topics: LearnTopic[];
  concepts: LearnConcept[];
  entries: LearnEntry[];
  entry_concepts: { entry_id: string; concept_id: string }[];
  margin_notes: LearnMarginNote[];
  audio_notes: LearnAudioNote[];
  relations: LearnRelation[];
  cards: LearnFactCard[];
  mindmaps: LearnMindmap[];
  diary: LearnDiaryEntry[];
}

const DB_NAME = 'chitalka_learning_db';
const STORE_NAME = 'learning_state';
const STATE_KEY = 'v1';

let memState: LearnState | null = null;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-4)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function createInitialState(): LearnState {
  return { topics: [], concepts: [], entries: [], entry_concepts: [], margin_notes: [], audio_notes: [], relations: [], cards: [], mindmaps: [], diary: [] };
}

async function idbLoad(): Promise<LearnState | null> {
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

function idbSave(state: LearnState): void {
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

async function getState(): Promise<LearnState> {
  if (memState) return memState;
  const loaded = await idbLoad();
  memState = loaded || createInitialState();
  return memState;
}

function persist(): void {
  if (memState) idbSave(memState);
}

const LEITNER_DAYS = [0, 1, 3, 7, 16, 30];
const MAX_BOX = LEITNER_DAYS.length - 1;

function topicWithCounts(st: LearnState, t: LearnTopic): LearnTopic {
  return {
    ...t,
    concepts_count: st.concepts.filter((c) => c.topic_id === t.id).length,
    entries_count: st.entries.filter((e) => e.topic_id === t.id).length,
    cards_count: st.cards.filter((c) => c.topic_id === t.id).length,
    total_minutes: st.diary.filter((d) => d.topic_id === t.id).reduce((s, d) => s + (d.duration_min || 0), 0),
  };
}

function entryWithLinks(st: LearnState, e: LearnEntry): LearnEntry {
  return { ...e, concept_ids: st.entry_concepts.filter((x) => x.entry_id === e.id).map((x) => x.concept_id) };
}

export const learningOfflineApi = {
  // ---------- Topics ----------
  async listTopics(params: { status?: string; q?: string; archived?: boolean } = {}) {
    const st = await getState();
    let rows = st.topics.slice();
    if (params.status) rows = rows.filter((t) => t.status === params.status);
    if (params.archived !== undefined) rows = rows.filter((t) => t.archived === params.archived);
    if (params.q) {
      const needle = params.q.toLowerCase();
      rows = rows.filter((t) => t.name.toLowerCase().includes(needle) || t.description.toLowerCase().includes(needle));
    }
    rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return { topics: rows.map((t) => topicWithCounts(st, t)) };
  },

  async createTopic(payload: Partial<LearnTopic>) {
    const st = await getState();
    const ts = nowIso();
    const topic: LearnTopic = {
      id: uid('topic'),
      name: payload.name || 'Новая тема',
      description: payload.description || '',
      color: payload.color || '#7691c9',
      icon: payload.icon || '🎓',
      status: (payload.status as LearnTopicStatus) || 'not_started',
      source_url: payload.source_url || '',
      source_name: payload.source_name || '',
      tags: payload.tags || [],
      archived: false,
      created_at: ts,
      updated_at: ts,
      concepts_count: 0,
      entries_count: 0,
      cards_count: 0,
      total_minutes: 0,
    };
    st.topics.push(topic);
    persist();
    return topic;
  },

  async getTopic(id: string) {
    const st = await getState();
    const t = st.topics.find((x) => x.id === id);
    if (!t) throw new Error('Тема не найдена');
    return topicWithCounts(st, t);
  },

  async updateTopic(id: string, patch: Partial<LearnTopic>) {
    const st = await getState();
    const idx = st.topics.findIndex((t) => t.id === id);
    if (idx === -1) throw new Error('Тема не найдена');
    st.topics[idx] = { ...st.topics[idx], ...patch, updated_at: nowIso() };
    persist();
    return topicWithCounts(st, st.topics[idx]);
  },

  async deleteTopic(id: string) {
    const st = await getState();
    st.topics = st.topics.filter((t) => t.id !== id);
    st.concepts = st.concepts.filter((c) => c.topic_id !== id);
    st.entries = st.entries.filter((e) => e.topic_id !== id);
    st.cards = st.cards.filter((c) => c.topic_id !== id);
    st.mindmaps = st.mindmaps.filter((m) => m.topic_id !== id);
    st.diary = st.diary.filter((d) => d.topic_id !== id);
    st.relations = st.relations.filter((r) => r.from_ref !== `topic:${id}` && r.to_ref !== `topic:${id}`);
    persist();
    return { ok: true };
  },

  // ---------- Concepts ----------
  async listConcepts(params: { topic_id?: string; q?: string } = {}) {
    const st = await getState();
    let rows = st.concepts.slice();
    if (params.topic_id) rows = rows.filter((c) => c.topic_id === params.topic_id);
    if (params.q) {
      const needle = params.q.toLowerCase();
      rows = rows.filter((c) => c.name.toLowerCase().includes(needle));
    }
    rows.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    return { concepts: rows };
  },

  async createConcept(payload: Partial<LearnConcept> & { topic_id: string }) {
    const st = await getState();
    const ts = nowIso();
    const c: LearnConcept = {
      id: uid('concept'),
      topic_id: payload.topic_id,
      name: payload.name || 'Новое понятие',
      description: payload.description || '',
      color: payload.color || '#9ab4e6',
      icon: payload.icon || '🔹',
      tags: payload.tags || [],
      created_at: ts,
      updated_at: ts,
    };
    st.concepts.push(c);
    persist();
    return c;
  },

  async updateConcept(id: string, patch: Partial<LearnConcept>) {
    const st = await getState();
    const idx = st.concepts.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Понятие не найдено');
    st.concepts[idx] = { ...st.concepts[idx], ...patch, updated_at: nowIso() };
    persist();
    return st.concepts[idx];
  },

  async deleteConcept(id: string) {
    const st = await getState();
    st.concepts = st.concepts.filter((c) => c.id !== id);
    st.entry_concepts = st.entry_concepts.filter((x) => x.concept_id !== id);
    st.relations = st.relations.filter((r) => r.from_ref !== `concept:${id}` && r.to_ref !== `concept:${id}`);
    persist();
    return { ok: true };
  },

  // ---------- Entries ----------
  async listEntries(params: { topic_id?: string; concept_id?: string; type?: string; q?: string } = {}) {
    const st = await getState();
    let rows = st.entries.slice();
    if (params.concept_id) {
      const ids = new Set(st.entry_concepts.filter((x) => x.concept_id === params.concept_id).map((x) => x.entry_id));
      rows = rows.filter((e) => ids.has(e.id));
    }
    if (params.topic_id) rows = rows.filter((e) => e.topic_id === params.topic_id);
    if (params.type) rows = rows.filter((e) => e.type === params.type);
    if (params.q) {
      const needle = params.q.toLowerCase();
      rows = rows.filter((e) => e.title.toLowerCase().includes(needle) || e.content.toLowerCase().includes(needle));
    }
    rows.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || b.updated_at.localeCompare(a.updated_at));
    return { entries: rows.map((e) => entryWithLinks(st, e)) };
  },

  async createEntry(payload: Partial<LearnEntry> & { topic_id: string; concept_ids?: string[] }) {
    const st = await getState();
    const ts = nowIso();
    const entry: LearnEntry = {
      id: uid('lentry'),
      topic_id: payload.topic_id,
      type: payload.type || 'conspect',
      title: payload.title || '',
      content: payload.content || '',
      content_html: payload.content_html || '',
      tags: payload.tags || [],
      pinned: !!payload.pinned,
      concept_ids: [],
      created_at: ts,
      updated_at: ts,
    };
    st.entries.push(entry);
    for (const cid of payload.concept_ids || []) st.entry_concepts.push({ entry_id: entry.id, concept_id: cid });
    persist();
    return entryWithLinks(st, entry);
  },

  async getEntry(id: string) {
    const st = await getState();
    const e = st.entries.find((x) => x.id === id);
    if (!e) throw new Error('Запись не найдена');
    return { ...entryWithLinks(st, e), margin_notes: st.margin_notes.filter((m) => m.entry_id === id) };
  },

  async updateEntry(id: string, patch: Partial<LearnEntry> & { concept_ids?: string[] }) {
    const st = await getState();
    const idx = st.entries.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Запись не найдена');
    const { concept_ids, ...rest } = patch;
    st.entries[idx] = { ...st.entries[idx], ...rest, updated_at: nowIso() };
    if (concept_ids) {
      st.entry_concepts = st.entry_concepts.filter((x) => x.entry_id !== id);
      for (const cid of concept_ids) st.entry_concepts.push({ entry_id: id, concept_id: cid });
    }
    persist();
    return entryWithLinks(st, st.entries[idx]);
  },

  async deleteEntry(id: string) {
    const st = await getState();
    st.entries = st.entries.filter((e) => e.id !== id);
    st.entry_concepts = st.entry_concepts.filter((x) => x.entry_id !== id);
    st.margin_notes = st.margin_notes.filter((m) => m.entry_id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Margin notes ----------
  async createMarginNote(payload: Partial<LearnMarginNote> & { entry_id: string }) {
    const st = await getState();
    const m: LearnMarginNote = {
      id: uid('margin'),
      entry_id: payload.entry_id,
      start_offset: payload.start_offset || 0,
      end_offset: payload.end_offset || 0,
      selected_text: payload.selected_text || '',
      note: payload.note || '',
      created_at: nowIso(),
    };
    st.margin_notes.push(m);
    persist();
    return m;
  },

  async updateMarginNote(id: string, patch: { note?: string }) {
    const st = await getState();
    const idx = st.margin_notes.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Заметка не найдена');
    st.margin_notes[idx] = { ...st.margin_notes[idx], ...patch };
    persist();
    return st.margin_notes[idx];
  },

  async deleteMarginNote(id: string) {
    const st = await getState();
    st.margin_notes = st.margin_notes.filter((m) => m.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Audio notes (офлайн: создаются уже с готовым транскриптом) ----------
  async listAudio(params: { topic_id?: string; entry_id?: string } = {}) {
    const st = await getState();
    let rows = st.audio_notes.slice();
    if (params.topic_id) rows = rows.filter((a) => a.topic_id === params.topic_id);
    if (params.entry_id) rows = rows.filter((a) => a.entry_id === params.entry_id);
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { audio_notes: rows.map((audio) => ({ ...audio, title: audio.title || '', comment: audio.comment || '' })) };
  },

  async createAudioNoteOffline(payload: { topic_id: string; entry_id?: string | null; title?: string; transcript: string; comment?: string; audioBlob?: Blob; duration_sec?: number }) {
    const st = await getState();
    const a: LearnAudioNote = {
      id: uid('laudio'),
      topic_id: payload.topic_id,
      entry_id: payload.entry_id || null,
      margin_note_id: null,
      audio_url: '',
      audio_blob: payload.audioBlob,
      duration_sec: Number.isFinite(payload.duration_sec) ? Math.max(0, Number(payload.duration_sec)) : 0,
      title: payload.title?.trim() || '',
      transcript: payload.transcript.trim(),
      comment: payload.comment?.trim() || '',
      created_at: nowIso(),
    };
    st.audio_notes.push(a);
    persist();
    return a;
  },

  async deleteAudio(id: string) {
    const st = await getState();
    st.audio_notes = st.audio_notes.filter((a) => a.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Relations / graph ----------
  async listRelations(ref?: string) {
    const st = await getState();
    let rows = st.relations.slice();
    if (ref) rows = rows.filter((r) => r.from_ref === ref || r.to_ref === ref);
    return { relations: rows };
  },

  async createRelation(payload: { from_ref: string; to_ref: string; relation_type?: string; note?: string }) {
    const st = await getState();
    const r: LearnRelation = {
      id: uid('lrel'),
      from_ref: payload.from_ref,
      to_ref: payload.to_ref,
      relation_type: payload.relation_type || 'связано',
      note: payload.note || '',
      created_at: nowIso(),
    };
    st.relations.push(r);
    persist();
    return r;
  },

  async deleteRelation(id: string) {
    const st = await getState();
    st.relations = st.relations.filter((r) => r.id !== id);
    persist();
    return { ok: true };
  },

  async getGraph(topicId?: string) {
    const st = await getState();
    const nodes = topicId
      ? st.concepts.filter((c) => c.topic_id === topicId).map((c) => ({
          ref: `concept:${c.id}`, id: c.id, label: c.name, node_kind: 'concept', color: c.color, icon: c.icon,
          weight: st.entry_concepts.filter((x) => x.concept_id === c.id).length,
        }))
      : st.topics.filter((t) => !t.archived).map((t) => ({
          ref: `topic:${t.id}`, id: t.id, label: t.name, node_kind: 'topic', color: t.color, icon: t.icon,
          weight: topicWithCounts(st, t).entries_count + topicWithCounts(st, t).cards_count,
        }));
    const nodeRefs = new Set(nodes.map((n) => n.ref));
    const edges = st.relations
      .filter((r) => nodeRefs.has(r.from_ref) && nodeRefs.has(r.to_ref))
      .map((r) => ({ id: r.id, source: r.from_ref, target: r.to_ref, relation_type: r.relation_type, note: r.note }));
    return { nodes, edges };
  },

  // ---------- Fact cards ----------
  async listFactCards(params: { topic_id?: string; concept_id?: string; q?: string } = {}) {
    const st = await getState();
    let rows = st.cards.slice();
    if (params.topic_id) rows = rows.filter((c) => c.topic_id === params.topic_id);
    if (params.concept_id) rows = rows.filter((c) => c.concept_id === params.concept_id);
    if (params.q) {
      const needle = params.q.toLowerCase();
      rows = rows.filter((c) => c.front.toLowerCase().includes(needle) || c.back.toLowerCase().includes(needle));
    }
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { cards: rows };
  },

  async listDueCards(topicId?: string) {
    const st = await getState();
    const now = nowIso();
    let rows = st.cards.filter((c) => !c.next_review_at || c.next_review_at <= now);
    if (topicId) rows = rows.filter((c) => c.topic_id === topicId);
    rows.sort((a, b) => (a.next_review_at || '').localeCompare(b.next_review_at || ''));
    return { cards: rows };
  },

  async createFactCard(payload: Partial<LearnFactCard> & { topic_id: string }) {
    const st = await getState();
    const ts = nowIso();
    const c: LearnFactCard = {
      id: uid('lcard'),
      topic_id: payload.topic_id,
      concept_id: payload.concept_id || null,
      entry_id: payload.entry_id || null,
      front: payload.front || '',
      back: payload.back || '',
      tags: payload.tags || [],
      box: 0,
      next_review_at: ts,
      created_at: ts,
    };
    st.cards.push(c);
    persist();
    return c;
  },

  async updateFactCard(id: string, patch: Partial<LearnFactCard>) {
    const st = await getState();
    const idx = st.cards.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Карточка не найдена');
    st.cards[idx] = { ...st.cards[idx], ...patch };
    persist();
    return st.cards[idx];
  },

  async reviewFactCard(id: string, correct: boolean) {
    const st = await getState();
    const idx = st.cards.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Карточка не найдена');
    let box = st.cards[idx].box || 0;
    box = correct ? Math.min(box + 1, MAX_BOX) : 0;
    const next = new Date(Date.now() + LEITNER_DAYS[box] * 86400000).toISOString();
    st.cards[idx] = { ...st.cards[idx], box, next_review_at: next };
    persist();
    return st.cards[idx];
  },

  async deleteFactCard(id: string) {
    const st = await getState();
    st.cards = st.cards.filter((c) => c.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Mindmaps ----------
  async listMindmaps(topicId?: string) {
    const st = await getState();
    let rows = st.mindmaps.slice();
    if (topicId) rows = rows.filter((m) => m.topic_id === topicId);
    rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return { mindmaps: rows.map(({ data_json, ...rest }) => rest) };
  },

  async createMindmap(payload: { topic_id: string; title?: string; data_json?: any }) {
    const st = await getState();
    const ts = nowIso();
    const m: LearnMindmap = {
      id: uid('lmap'),
      topic_id: payload.topic_id,
      title: payload.title || 'Новая карта',
      data_json: payload.data_json || { nodes: [], edges: [] },
      created_at: ts,
      updated_at: ts,
    };
    st.mindmaps.push(m);
    persist();
    return m;
  },

  async getMindmap(id: string) {
    const st = await getState();
    const m = st.mindmaps.find((x) => x.id === id);
    if (!m) throw new Error('Карта не найдена');
    return m;
  },

  async saveMindmap(id: string, patch: { title?: string; data_json?: any }) {
    const st = await getState();
    const idx = st.mindmaps.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Карта не найдена');
    st.mindmaps[idx] = { ...st.mindmaps[idx], ...patch, updated_at: nowIso() };
    persist();
    return st.mindmaps[idx];
  },

  async deleteMindmap(id: string) {
    const st = await getState();
    st.mindmaps = st.mindmaps.filter((m) => m.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Diary ----------
  async listDiary(params: { topic_id?: string; date_from?: string; date_to?: string } = {}) {
    const st = await getState();
    let rows = st.diary.slice();
    if (params.topic_id) rows = rows.filter((d) => d.topic_id === params.topic_id);
    if (params.date_from) rows = rows.filter((d) => d.date_str >= params.date_from!);
    if (params.date_to) rows = rows.filter((d) => d.date_str <= params.date_to!);
    rows.sort((a, b) => b.date_str.localeCompare(a.date_str));
    return { diary: rows };
  },

  async createDiaryEntry(payload: Partial<LearnDiaryEntry> & { topic_id: string }) {
    const st = await getState();
    const ts = nowIso();
    const d: LearnDiaryEntry = {
      id: uid('ldiary'),
      topic_id: payload.topic_id,
      date_str: payload.date_str || ts.slice(0, 10),
      duration_min: payload.duration_min || 0,
      covered: payload.covered || '',
      reflection: payload.reflection || '',
      mood: payload.mood ?? null,
      created_at: ts,
    };
    st.diary.push(d);
    persist();
    return d;
  },

  async updateDiaryEntry(id: string, patch: Partial<LearnDiaryEntry>) {
    const st = await getState();
    const idx = st.diary.findIndex((d) => d.id === id);
    if (idx === -1) throw new Error('Запись не найдена');
    st.diary[idx] = { ...st.diary[idx], ...patch };
    persist();
    return st.diary[idx];
  },

  async deleteDiaryEntry(id: string) {
    const st = await getState();
    st.diary = st.diary.filter((d) => d.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Stats ----------
  async stats() {
    const st = await getState();
    const now = nowIso();
    const topics_by_status: Record<string, number> = {};
    for (const t of st.topics.filter((x) => !x.archived)) {
      topics_by_status[t.status] = (topics_by_status[t.status] || 0) + 1;
    }
    return {
      topics: st.topics.filter((t) => !t.archived).length,
      concepts: st.concepts.length,
      entries: st.entries.length,
      cards: st.cards.length,
      mindmaps: st.mindmaps.length,
      topics_by_status,
      cards_due: st.cards.filter((c) => !c.next_review_at || c.next_review_at <= now).length,
      total_minutes: st.diary.reduce((s, d) => s + (d.duration_min || 0), 0),
      minutes_last_7d: st.diary
        .filter((d) => d.date_str >= new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10))
        .reduce((s, d) => s + (d.duration_min || 0), 0),
    };
  },

  async exportAll(): Promise<LearnState & { exported_at: string }> {
    const st = await getState();
    return { ...st, exported_at: nowIso() };
  },
};

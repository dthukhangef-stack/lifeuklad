// Автономный (offline) движок для раздела «Биохакинг», используется когда
// нет PC-сервера (например standalone Читалка.html на телефоне).
// Хранит данные в IndexedDB (с запасным вариантом — только в памяти сессии,
// если IndexedDB недоступна, напр. в песочнице предпросмотра).

import {
  BioEntity, BioEntityKind, BioEntry, BioEntryType, BioFactCard, BioGraph,
  BioIntakeLog, BioMindmap, BioMindmapMeta, BioRelation, BioStats, MindmapData,
} from './bioTypes';

interface BioState {
  entities: BioEntity[];
  entries: BioEntry[];
  entry_entities: { entry_id: string; entity_id: string }[];
  relations: BioRelation[];
  intake: BioIntakeLog[];
  cards: BioFactCard[];
  mindmaps: BioMindmap[];
}

const DB_NAME = 'chitalka_bio_db';
const STORE_NAME = 'bio_state';
const STATE_KEY = 'v1';

let memState: BioState | null = null;

function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(16).slice(2, 10)}${Date.now().toString(16).slice(-4)}`;
}

function nowIso(): string {
  return new Date().toISOString();
}

function createInitialState(): BioState {
  return { entities: [], entries: [], entry_entities: [], relations: [], intake: [], cards: [], mindmaps: [] };
}

async function idbLoad(): Promise<BioState | null> {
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

function idbSave(state: BioState): void {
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

async function getState(): Promise<BioState> {
  if (memState) return memState;
  const loaded = await idbLoad();
  memState = loaded || createInitialState();
  return memState;
}

function persist(): void {
  if (memState) idbSave(memState);
}

function entityWithCounts(st: BioState, e: BioEntity): BioEntity {
  return {
    ...e,
    entries_count: st.entry_entities.filter((x) => x.entity_id === e.id).length,
    intake_count: st.intake.filter((x) => x.entity_id === e.id).length,
  };
}

function entryWithLinks(st: BioState, e: BioEntry): BioEntry {
  return { ...e, entity_ids: st.entry_entities.filter((x) => x.entry_id === e.id).map((x) => x.entity_id) };
}

function textMatch(q: string, ...vals: (string | undefined | null)[]): boolean {
  const needle = q.toLowerCase();
  return vals.some((v) => (v || '').toLowerCase().includes(needle));
}

export const bioOfflineApi = {
  // ---------- Entities ----------
  async listEntities(params: { kind?: string; q?: string; archived?: boolean } = {}) {
    const st = await getState();
    let rows = st.entities.slice();
    if (params.kind) rows = rows.filter((e) => e.kind === params.kind);
    if (params.archived !== undefined) rows = rows.filter((e) => e.archived === params.archived);
    if (params.q) rows = rows.filter((e) => textMatch(params.q!, e.name, e.description, e.aliases.join(' ')));
    rows.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
    return { entities: rows.map((e) => entityWithCounts(st, e)) };
  },

  async createEntity(payload: Partial<BioEntity>) {
    const st = await getState();
    const ts = nowIso();
    const ent: BioEntity = {
      id: uid('ent'),
      kind: (payload.kind as BioEntityKind) || 'topic',
      name: payload.name || 'Без названия',
      aliases: payload.aliases || [],
      description: payload.description || '',
      color: payload.color || '#6fae8f',
      icon: payload.icon || '🧬',
      default_unit: payload.default_unit || 'мг',
      default_dose: payload.default_dose ?? null,
      tags: payload.tags || [],
      archived: false,
      created_at: ts,
      updated_at: ts,
      entries_count: 0,
      intake_count: 0,
    };
    st.entities.push(ent);
    persist();
    return ent;
  },

  async updateEntity(id: string, patch: Partial<BioEntity>) {
    const st = await getState();
    const idx = st.entities.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Сущность не найдена');
    st.entities[idx] = { ...st.entities[idx], ...patch, updated_at: nowIso() };
    persist();
    return entityWithCounts(st, st.entities[idx]);
  },

  async deleteEntity(id: string) {
    const st = await getState();
    st.entities = st.entities.filter((e) => e.id !== id);
    st.entry_entities = st.entry_entities.filter((x) => x.entity_id !== id);
    st.relations = st.relations.filter((r) => r.from_ref !== `entity:${id}` && r.to_ref !== `entity:${id}`);
    persist();
    return { ok: true };
  },

  // ---------- Entries ----------
  async listEntries(params: { type?: string; entity_id?: string; q?: string; pinned?: boolean } = {}) {
    const st = await getState();
    let rows = st.entries.slice();
    if (params.entity_id) {
      const ids = new Set(st.entry_entities.filter((x) => x.entity_id === params.entity_id).map((x) => x.entry_id));
      rows = rows.filter((e) => ids.has(e.id));
    }
    if (params.type) rows = rows.filter((e) => e.type === params.type);
    if (params.pinned !== undefined) rows = rows.filter((e) => e.pinned === params.pinned);
    if (params.q) rows = rows.filter((e) => textMatch(params.q!, e.title, e.content, e.tags.join(' '), e.source_name));
    rows.sort((a, b) => (Number(b.pinned) - Number(a.pinned)) || b.created_at.localeCompare(a.created_at));
    return { entries: rows.map((e) => entryWithLinks(st, e)) };
  },

  async getEntry(id: string) {
    const st = await getState();
    const entry = st.entries.find((item) => item.id === id);
    if (!entry) throw new Error('Запись не найдена');
    return entryWithLinks(st, entry);
  },

  async createEntry(payload: Partial<BioEntry> & { entity_ids?: string[] }) {
    const st = await getState();
    const ts = nowIso();
    const entry: BioEntry = {
      id: uid('entry'),
      type: (payload.type as BioEntryType) || 'note',
      title: payload.title || '',
      content: payload.content || '',
      source_url: payload.source_url || '',
      source_name: payload.source_name || '',
      rating: payload.rating || 0,
      tags: payload.tags || [],
      pinned: !!payload.pinned,
      entity_ids: [],
      created_at: ts,
      updated_at: ts,
    };
    st.entries.push(entry);
    for (const eid of payload.entity_ids || []) st.entry_entities.push({ entry_id: entry.id, entity_id: eid });
    persist();
    return entryWithLinks(st, entry);
  },

  async updateEntry(id: string, patch: Partial<BioEntry> & { entity_ids?: string[] }) {
    const st = await getState();
    const idx = st.entries.findIndex((e) => e.id === id);
    if (idx === -1) throw new Error('Запись не найдена');
    const { entity_ids, ...rest } = patch;
    st.entries[idx] = { ...st.entries[idx], ...rest, updated_at: nowIso() };
    if (entity_ids) {
      st.entry_entities = st.entry_entities.filter((x) => x.entry_id !== id);
      for (const eid of entity_ids) st.entry_entities.push({ entry_id: id, entity_id: eid });
    }
    persist();
    return entryWithLinks(st, st.entries[idx]);
  },

  async deleteEntry(id: string) {
    const st = await getState();
    st.entries = st.entries.filter((e) => e.id !== id);
    st.entry_entities = st.entry_entities.filter((x) => x.entry_id !== id);
    st.relations = st.relations.filter((r) => r.from_ref !== `entry:${id}` && r.to_ref !== `entry:${id}`);
    persist();
    return { ok: true };
  },

  // ---------- Relations ----------
  async listRelations(ref?: string) {
    const st = await getState();
    let rows = st.relations.slice();
    if (ref) rows = rows.filter((r) => r.from_ref === ref || r.to_ref === ref);
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { relations: rows };
  },

  async createRelation(payload: { from_ref: string; to_ref: string; relation_type?: string; note?: string }) {
    const st = await getState();
    const rel: BioRelation = {
      id: uid('rel'),
      from_ref: payload.from_ref,
      to_ref: payload.to_ref,
      relation_type: payload.relation_type || 'связано',
      note: payload.note || '',
      created_at: nowIso(),
    };
    st.relations.push(rel);
    persist();
    return rel;
  },

  async deleteRelation(id: string) {
    const st = await getState();
    st.relations = st.relations.filter((r) => r.id !== id);
    persist();
    return { ok: true };
  },

  async getGraph(): Promise<BioGraph> {
    const st = await getState();
    const nodes = st.entities
      .filter((e) => !e.archived)
      .map((e) => ({
        ref: `entity:${e.id}`,
        id: e.id,
        label: e.name,
        node_kind: e.kind,
        color: e.color,
        icon: e.icon,
        weight: entityWithCounts(st, e).entries_count + entityWithCounts(st, e).intake_count,
      }));
    const nodeRefs = new Set(nodes.map((n) => n.ref));
    const edges: BioGraph['edges'] = st.relations
      .filter((r) => nodeRefs.has(r.from_ref) && nodeRefs.has(r.to_ref))
      .map((r) => ({ id: r.id, source: r.from_ref, target: r.to_ref, relation_type: r.relation_type, note: r.note }));
    const explicitPairs = new Set(edges.map((e) => [e.source, e.target].sort().join('|')));
    const coocMap = new Map<string, string[]>();
    for (const entryId of new Set(st.entry_entities.map((x) => x.entry_id))) {
      const ents = st.entry_entities.filter((x) => x.entry_id === entryId).map((x) => x.entity_id).sort();
      for (let i = 0; i < ents.length; i++) {
        for (let j = i + 1; j < ents.length; j++) {
          const key = `entity:${ents[i]}|entity:${ents[j]}`;
          coocMap.set(key, [...(coocMap.get(key) || []), entryId]);
        }
      }
    }
    for (const [key, entryIds] of coocMap.entries()) {
      if (explicitPairs.has(key)) continue;
      const [a, b] = key.split('|');
      if (nodeRefs.has(a) && nodeRefs.has(b)) {
        edges.push({
          id: `cooc_${key}`,
          source: a,
          target: b,
          relation_type: 'общий материал',
          note: `Связаны через ${entryIds.length} общих записей`,
          implicit: true,
          weight: entryIds.length,
          entry_ids: entryIds,
        });
      }
    }
    return { nodes, edges };
  },

  // ---------- Intake diary ----------
  async listIntake(params: { date_from?: string; date_to?: string; entity_id?: string } = {}) {
    const st = await getState();
    let rows = st.intake.slice();
    if (params.date_from) rows = rows.filter((r) => r.taken_at >= params.date_from!);
    if (params.date_to) rows = rows.filter((r) => r.taken_at <= params.date_to!);
    if (params.entity_id) rows = rows.filter((r) => r.entity_id === params.entity_id);
    rows.sort((a, b) => b.taken_at.localeCompare(a.taken_at));
    rows = rows.map((r) => {
      if (!r.entity_id) return r;
      const ent = st.entities.find((e) => e.id === r.entity_id);
      return ent ? { ...r, entity_name: ent.name, entity_color: ent.color, entity_icon: ent.icon } : r;
    });
    return { intake: rows };
  },

  async getCalendar(month: string) {
    const st = await getState();
    const rows = st.intake.filter((r) => r.taken_at.startsWith(month));
    const byDay: Record<string, BioIntakeLog[]> = {};
    for (const r of rows) {
      const day = r.taken_at.slice(0, 10);
      const ent = r.entity_id ? st.entities.find((e) => e.id === r.entity_id) : undefined;
      const enriched = ent
        ? { ...r, display_name: ent.name, entity_color: ent.color, entity_icon: ent.icon }
        : { ...r, display_name: r.substance_name };
      byDay[day] = byDay[day] || [];
      byDay[day].push(enriched);
    }
    return { month, days: byDay };
  },

  async createIntake(payload: Partial<BioIntakeLog>) {
    const st = await getState();
    const ts = nowIso();
    const log: BioIntakeLog = {
      id: uid('intake'),
      entity_id: payload.entity_id || null,
      substance_name: payload.substance_name || '',
      dose: payload.dose ?? null,
      unit: payload.unit || '',
      taken_at: payload.taken_at || ts,
      route: payload.route || 'перорально',
      stack_id: payload.stack_id || '',
      mood_before: payload.mood_before ?? null,
      mood_after: payload.mood_after ?? null,
      effects: payload.effects || [],
      side_effects: payload.side_effects || '',
      notes: payload.notes || '',
      created_at: ts,
    };
    st.intake.push(log);
    persist();
    return log;
  },

  async updateIntake(id: string, patch: Partial<BioIntakeLog>) {
    const st = await getState();
    const idx = st.intake.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Запись дневника не найдена');
    st.intake[idx] = { ...st.intake[idx], ...patch };
    persist();
    return st.intake[idx];
  },

  async deleteIntake(id: string) {
    const st = await getState();
    st.intake = st.intake.filter((r) => r.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Fact cards ----------
  async listCards(params: { entity_id?: string; entry_id?: string; q?: string } = {}) {
    const st = await getState();
    let rows = st.cards.slice();
    if (params.entity_id) rows = rows.filter((c) => c.entity_id === params.entity_id);
    if (params.entry_id) rows = rows.filter((c) => c.entry_id === params.entry_id);
    if (params.q) rows = rows.filter((c) => textMatch(params.q!, c.front, c.back));
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    return { cards: rows };
  },

  async createCard(payload: Partial<BioFactCard>) {
    const st = await getState();
    const ts = nowIso();
    const card: BioFactCard = {
      id: uid('card'),
      entity_id: payload.entity_id || null,
      entry_id: payload.entry_id || null,
      front: payload.front || '',
      back: payload.back || '',
      tags: payload.tags || [],
      artwork_url: payload.artwork_url || null,
      box: 0,
      next_review_at: ts,
      created_at: ts,
    };
    st.cards.push(card);
    persist();
    return card;
  },

  async updateCard(id: string, patch: Partial<BioFactCard>) {
    const st = await getState();
    const idx = st.cards.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Карточка не найдена');
    st.cards[idx] = { ...st.cards[idx], ...patch };
    persist();
    return st.cards[idx];
  },

  async deleteCard(id: string) {
    const st = await getState();
    st.cards = st.cards.filter((c) => c.id !== id);
    persist();
    return { ok: true };
  },

  // ---------- Mindmaps ----------
  async listMindmaps(): Promise<{ mindmaps: BioMindmapMeta[] }> {
    const st = await getState();
    const metas = st.mindmaps
      .map((m) => ({ id: m.id, title: m.title, created_at: m.created_at, updated_at: m.updated_at }))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return { mindmaps: metas };
  },

  async createMindmap(payload: { title?: string; data_json?: MindmapData }) {
    const st = await getState();
    const ts = nowIso();
    const map: BioMindmap = {
      id: uid('map'),
      title: payload.title || 'Новая карта',
      data_json: payload.data_json || { nodes: [], edges: [] },
      created_at: ts,
      updated_at: ts,
    };
    st.mindmaps.push(map);
    persist();
    return map;
  },

  async getMindmap(id: string) {
    const st = await getState();
    const map = st.mindmaps.find((m) => m.id === id);
    if (!map) throw new Error('Карта не найдена');
    return map;
  },

  async saveMindmap(id: string, patch: { title?: string; data_json?: MindmapData }) {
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

  // ---------- Search & stats ----------
  async search(q: string) {
    const st = await getState();
    const entities = st.entities.filter((e) => textMatch(q, e.name, e.description, e.aliases.join(' '))).slice(0, 20).map((e) => entityWithCounts(st, e));
    const entries = st.entries.filter((e) => textMatch(q, e.title, e.content, e.tags.join(' '))).slice(0, 30).map((e) => entryWithLinks(st, e));
    const cards = st.cards.filter((c) => textMatch(q, c.front, c.back)).slice(0, 20);
    return { entities, entries, cards };
  },

  async exportAll(): Promise<BioState & { exported_at: string }> {
    const st = await getState();
    return { ...st, exported_at: nowIso() };
  },

  async getStats(): Promise<BioStats> {
    const st = await getState();
    const entriesByType: Record<string, number> = {};
    for (const e of st.entries) entriesByType[e.type] = (entriesByType[e.type] || 0) + 1;
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const todayStr = nowIso().slice(0, 10);
    const todayIntake = st.intake
      .filter((r) => r.taken_at.startsWith(todayStr))
      .map((r) => {
        const ent = r.entity_id ? st.entities.find((e) => e.id === r.entity_id) : undefined;
        return ent ? { ...r, entity_name: ent.name, entity_icon: ent.icon } : r;
      })
      .sort((a, b) => a.taken_at.localeCompare(b.taken_at));
    const recentEntries = st.entries
      .slice()
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 6)
      .map((e) => entryWithLinks(st, e));
    return {
      entities: st.entities.filter((e) => !e.archived).length,
      substances: st.entities.filter((e) => e.kind === 'substance' && !e.archived).length,
      entries: st.entries.length,
      cards: st.cards.length,
      mindmaps: st.mindmaps.length,
      relations: st.relations.length,
      entries_by_type: entriesByType,
      intake_last_7d: st.intake.filter((r) => r.taken_at >= weekAgo).length,
      today_intake: todayIntake,
      recent_entries: recentEntries,
    };
  },
};

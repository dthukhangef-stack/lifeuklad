import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Bot, CalendarPlus, House, Mic, Pin, Plus, Search, Trash2, Pencil, X, BookOpenText } from 'lucide-react';
import { bioApi } from '../../bioApi';
import { BioEntity } from '../../bioTypes';
import { reflectionApi } from '../../reflectionApi';
import { householdApi } from '../../householdApi';
import { addPlannerTask, localDayKey } from '../../plannerStore';
import { makeReflectionRef } from '../../crossLinks';
import {
  ReflCategory, ReflEntry, ReflMeta, ReflStats,
  REFL_CATEGORIES_FALLBACK, REFL_STATUS_LABELS_FALLBACK, REFL_STATUSES_BY_CATEGORY_FALLBACK,
} from '../../reflectionTypes';
import { EntityBadge, fmtDateTime, timeAgo } from '../biohacking/shared';
import { ReflEntryModal } from './ReflEntryModal';
import { VoiceCaptureModal } from './VoiceCaptureModal';
import { AssistantDrawer } from '../AssistantDrawer';

const DEFAULT_META: ReflMeta = {
  categories: REFL_CATEGORIES_FALLBACK,
  statuses_by_category: REFL_STATUSES_BY_CATEGORY_FALLBACK,
  status_labels: REFL_STATUS_LABELS_FALLBACK,
};

const STATUS_COLORS: Record<string, string> = {
  not_started: 'bg-white/10 text-[#9aa3b2] border-white/15',
  in_progress: 'bg-[#e0b65c]/15 text-[#e0b65c] border-[#e0b65c]/30',
  done: 'bg-[#6fae8f]/15 text-[#6fae8f] border-[#6fae8f]/30',
  trying: 'bg-[#e0b65c]/15 text-[#e0b65c] border-[#e0b65c]/30',
  worked: 'bg-[#6fae8f]/15 text-[#6fae8f] border-[#6fae8f]/30',
  failed: 'bg-[#d8706a]/15 text-[#d8706a] border-[#d8706a]/30',
};

export function ReflectionApp({ onExit, notify, requestedEntry, onEntryRequestConsumed }: {
  onExit: () => void;
  notify: (msg: string) => void;
  requestedEntry?: { entryId: string; seq: number } | null;
  onEntryRequestConsumed?: () => void;
}) {
  const [meta, setMeta] = useState<ReflMeta>(DEFAULT_META);
  const [entries, setEntries] = useState<ReflEntry[]>([]);
  const [stats, setStats] = useState<ReflStats | null>(null);
  const [bioEntities, setBioEntities] = useState<BioEntity[]>([]);
  const [activeCategory, setActiveCategory] = useState<ReflCategory | 'all'>('all');
  const [activeStatus, setActiveStatus] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [showEntryModal, setShowEntryModal] = useState(false);
  const [showVoiceModal, setShowVoiceModal] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ReflEntry | null>(null);
  const [selectedEntry, setSelectedEntry] = useState<ReflEntry | null>(null);

  const entityById = useMemo(() => {
    const m = new Map<string, BioEntity>();
    for (const e of bioEntities) m.set(e.id, e);
    return m;
  }, [bioEntities]);

  const loadMeta = useCallback(async () => {
    try {
      setMeta(await reflectionApi.getMeta());
    } catch {
      setMeta(DEFAULT_META);
    }
  }, []);

  const loadEntries = useCallback(async () => {
    setLoading(true);
    try {
      const params: any = {};
      if (activeCategory !== 'all') params.category = activeCategory;
      if (activeStatus !== null) params.status = activeStatus;
      if (query.trim()) params.q = query.trim();
      const res = await reflectionApi.listEntries(params);
      setEntries(res.entries);
    } catch (err: any) {
      notify(`Не удалось загрузить записи: ${err.message || err}`);
    } finally {
      setLoading(false);
    }
  }, [activeCategory, activeStatus, query, notify]);

  const loadStats = useCallback(async () => {
    try {
      setStats(await reflectionApi.getStats());
    } catch {}
  }, []);

  useEffect(() => {
    loadMeta();
    loadStats();
    bioApi.listEntities().then((r) => setBioEntities(r.entities)).catch(() => {});
  }, [loadMeta, loadStats]);

  useEffect(() => {
    loadEntries();
  }, [loadEntries]);

  useEffect(() => {
    if (!requestedEntry) return;
    let cancelled = false;
    setActiveCategory('all');
    setActiveStatus(null);
    setQuery('');
    reflectionApi.listEntries().then((result) => {
      if (cancelled) return;
      setEntries(result.entries);
      const entry = result.entries.find((item) => item.id === requestedEntry.entryId);
      if (entry) setSelectedEntry(entry);
      else notify('Запись больше не найдена в Рефлексии.');
      setLoading(false);
      onEntryRequestConsumed?.();
    }).catch((error) => {
      if (!cancelled) notify(`Не удалось открыть запись: ${error.message || error}`);
      onEntryRequestConsumed?.();
    });
    return () => { cancelled = true; };
  }, [requestedEntry?.seq]);

  useEffect(() => {
    setActiveStatus(null);
  }, [activeCategory]);

  const refreshAll = () => {
    loadEntries();
    loadStats();
  };

  const handleSave = async (payload: Partial<ReflEntry>) => {
    if (editingEntry) {
      await reflectionApi.updateEntry(editingEntry.id, payload);
      notify('Запись обновлена');
    } else {
      await reflectionApi.createEntry(payload);
      notify('Запись сохранена');
    }
    setEditingEntry(null);
    refreshAll();
  };

  const handleDelete = async (id: string) => {
    if (!window.confirm('Удалить запись без возможности восстановления?')) return;
    await reflectionApi.deleteEntry(id);
    notify('Запись удалена');
    setSelectedEntry(null);
    refreshAll();
  };

  const handleTogglePin = async (entry: ReflEntry) => {
    await reflectionApi.updateEntry(entry.id, { pinned: !entry.pinned });
    refreshAll();
  };

  const handleStatusChange = async (entry: ReflEntry, status: string) => {
    await reflectionApi.updateEntry(entry.id, { status: status as any });
    refreshAll();
  };

  const categoryOf = (id: ReflCategory) => meta.categories.find((c) => c.id === id);
  const statusOptionsFor = (cat: ReflCategory) => (meta.statuses_by_category[cat] || []).filter((s) => s !== '');
  const selectedEntryFresh = selectedEntry ? entries.find((entry) => entry.id === selectedEntry.id) || selectedEntry : null;
  const addEntryToPlanner = (entry: ReflEntry) => {
    addPlannerTask({
      title: entry.title || `Вернуться к записи: ${categoryOf(entry.category)?.label || 'Рефлексия'}`,
      notes: entry.content,
      dateKey: localDayKey(),
      time: '',
      area: 'life',
      minutes: null,
      durationUnknown: false,
      important: entry.category === 'plan',
      energy: 'light',
      sourceRef: makeReflectionRef(entry.id),
      sourceLabel: `Рефлексия · ${entry.title || categoryOf(entry.category)?.label || 'запись'}`,
    });
    setSelectedEntry(null);
    notify('Запись добавлена в Планер');
  };
  const addEntryToHousehold = async (entry: ReflEntry) => {
    try {
      await householdApi.createNote({
        title: entry.title || `Из Рефлексии · ${categoryOf(entry.category)?.label || 'идея'}`,
        content: entry.content,
        category: 'другое',
        status: 'planned',
        tags: ['рефлексия', ...entry.linked_entity_ids.slice(0, 4)],
        pinned: false,
      });
      setSelectedEntry(null);
      notify('Запись добавлена в бытовые идеи и планы');
    } catch (error: any) {
      notify(`Не удалось добавить в «Быт»: ${error.message || error}`);
    }
  };
  const editEntry = (entry: ReflEntry) => {
    setSelectedEntry(null);
    setEditingEntry(entry);
    setShowEntryModal(true);
  };

  return (
    <div className="h-screen w-screen flex flex-col overflow-hidden bg-[#0b0d12] text-[#e6e9ef]">
      <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
      <header className="flex items-center justify-between gap-3 px-5 py-3.5 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <button onClick={onExit} className="p-2 rounded-lg hover:bg-white/5 text-[#9aa3b2] hover:text-white shrink-0">
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0">
            <div className="text-sm font-bold text-white">Рефлексия</div>
            <div className="text-[11px] text-[#6c7687]">{stats ? `${stats.total} записей` : 'Разгрузка мыслей'}</div>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={() => setShowAssistant(true)}
            title="Атлас — ИИ-агент раздела"
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold text-[#07080b] hover:brightness-110 transition"
            style={{ background: 'var(--brand-grad)' }}
          >
            <Bot className="w-3.5 h-3.5" /> Атлас
          </button>
          <button
            onClick={() => setShowVoiceModal(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-white/10 text-[#9aa3b2] hover:text-white hover:bg-white/5"
          >
            <Mic className="w-3.5 h-3.5" /> Голосом
          </button>
          <button
            onClick={() => {
              setEditingEntry(null);
              setShowEntryModal(true);
            }}
            className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold bg-[#b58cda] text-[#140c1d] hover:brightness-110"
          >
            <Plus className="w-3.5 h-3.5" /> Новая запись
          </button>
        </div>
      </header>

      <div className="px-5 py-3 border-b border-white/5 flex flex-wrap items-center gap-2 shrink-0">
        <button
          onClick={() => setActiveCategory('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
            activeCategory === 'all' ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
          }`}
        >
          Все {stats ? `(${stats.total})` : ''}
        </button>
        {meta.categories.map((c) => (
          <button
            key={c.id}
            onClick={() => setActiveCategory(c.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 ${
              activeCategory === c.id ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
            }`}
          >
            <span>{c.icon}</span>
            {c.label}
            {stats?.by_category?.[c.id] ? <span className="text-[#6c7687]">({stats.by_category[c.id]})</span> : null}
          </button>
        ))}
        <div className="flex-1" />
        <div className="relative">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-[#5a6273]" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск…"
            className="pl-8 pr-3 py-1.5 rounded-lg bg-[#13161d] border border-white/10 text-xs text-[#e6e9ef] placeholder-[#5a6273] focus:outline-none focus:border-[#b58cda]/50 w-40 focus:w-56 transition-all"
          />
        </div>
      </div>

      {(activeCategory === 'totest' || activeCategory === 'plan') && (
        <div className="px-5 py-2 border-b border-white/5 flex flex-wrap items-center gap-1.5 shrink-0">
          <span className="text-[11px] text-[#6c7687] mr-1">Статус:</span>
          <button
            onClick={() => setActiveStatus(null)}
            className={`px-2.5 py-1 rounded-md text-[11px] border ${activeStatus === null ? 'bg-white/10 border-white/25 text-white' : 'border-white/10 text-[#8891a3]'}`}
          >
            Любой
          </button>
          {statusOptionsFor(activeCategory).map((s) => (
            <button
              key={s}
              onClick={() => setActiveStatus(s)}
              className={`px-2.5 py-1 rounded-md text-[11px] border ${activeStatus === s ? STATUS_COLORS[s] || 'border-white/25 text-white' : 'border-white/10 text-[#8891a3]'}`}
            >
              {meta.status_labels[s] || s}
            </button>
          ))}
        </div>
      )}

      <div className="flex-1 overflow-y-auto px-5 py-4">
        {loading && entries.length === 0 ? (
          <div className="text-sm text-[#6c7687] text-center py-16">Загрузка…</div>
        ) : entries.length === 0 ? (
          <div className="text-sm text-[#6c7687] text-center py-16 max-w-sm mx-auto">
            Пока пусто. Запишите первую мысль — идею, план, заметку, инсайт или задумку, которую стоит проверить.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-3 max-w-6xl mx-auto">
            {entries.map((entry) => {
              const cat = categoryOf(entry.category);
              const statusOpts = statusOptionsFor(entry.category);
              return (
                <div
                  key={entry.id}
                  className="p-4 rounded-2xl border border-white/10 bg-[#12151c] hover:border-white/20 transition flex flex-col gap-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-xs text-[#9aa3b2]">
                      <span>{cat?.icon}</span>
                      <span>{cat?.label}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => handleTogglePin(entry)}
                        className={`p-1 rounded-md hover:bg-white/10 ${entry.pinned ? 'text-[#e0b65c]' : 'text-[#5a6273]'}`}
                        title="Закрепить"
                      >
                        <Pin className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => editEntry(entry)}
                        className="p-1 rounded-md hover:bg-white/10 text-[#5a6273] hover:text-white"
                        title="Редактировать"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDelete(entry.id)}
                        className="p-1 rounded-md hover:bg-white/10 text-[#5a6273] hover:text-red-300"
                        title="Удалить"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedEntry(entry)}
                    aria-label={`Открыть запись: ${entry.title || cat?.label || 'Рефлексия'}`}
                    className="w-full text-left rounded-xl p-1 -m-1 hover:bg-white/[0.05] transition focus-visible:ring-2 focus-visible:ring-violet-300"
                  >
                    {entry.title && <span className="block text-sm font-semibold text-white">{entry.title}</span>}
                    {entry.content ? <span className="block text-sm text-[#c3cad8] whitespace-pre-wrap line-clamp-6 mt-0.5">{entry.content}</span> : <span className="block text-xs text-violet-700 font-semibold">Открыть запись →</span>}
                  </button>

                  {statusOpts.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      <button
                        onClick={() => handleStatusChange(entry, '')}
                        className={`px-2 py-0.5 rounded-md text-[10px] border ${!entry.status ? 'border-white/25 text-white bg-white/10' : 'border-white/10 text-[#6c7687]'}`}
                      >
                        Без статуса
                      </button>
                      {statusOpts.map((s) => (
                        <button
                          key={s}
                          onClick={() => handleStatusChange(entry, s)}
                          className={`px-2 py-0.5 rounded-md text-[10px] border ${entry.status === s ? STATUS_COLORS[s] : 'border-white/10 text-[#6c7687]'}`}
                        >
                          {meta.status_labels[s] || s}
                        </button>
                      ))}
                    </div>
                  )}

                  {entry.linked_entity_ids.length > 0 && (
                    <div className="flex flex-wrap gap-1 mt-1">
                      {entry.linked_entity_ids.map((eid) => {
                        const ent = entityById.get(eid);
                        return ent ? <EntityBadge key={eid} entity={ent} /> : null;
                      })}
                    </div>
                  )}

                  {entry.audio_url && (
                    <audio controls src={entry.audio_url} className="w-full h-8 mt-1" />
                  )}

                  <div className="text-[10px] text-[#5a6273] mt-auto pt-1" title={fmtDateTime(entry.created_at)}>
                    {timeAgo(entry.created_at)}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {showEntryModal && (
        <ReflEntryModal
          initial={editingEntry || undefined}
          defaultCategory={activeCategory !== 'all' ? activeCategory : undefined}
          meta={meta}
          entities={bioEntities}
          onClose={() => {
            setShowEntryModal(false);
            setEditingEntry(null);
          }}
          onSave={handleSave}
        />
      )}

      {showVoiceModal && (
        <VoiceCaptureModal
          meta={meta}
          defaultCategory={activeCategory !== 'all' ? activeCategory : undefined}
          onClose={() => setShowVoiceModal(false)}
          onCreated={() => refreshAll()}
          notify={notify}
        />
      )}
      {selectedEntryFresh && (
        <ReflectionDetailDialog
          entry={selectedEntryFresh}
          categoryLabel={categoryOf(selectedEntryFresh.category)?.label || 'Рефлексия'}
          categoryIcon={categoryOf(selectedEntryFresh.category)?.icon || '✦'}
          statusOptions={statusOptionsFor(selectedEntryFresh.category)}
          statusLabels={meta.status_labels}
          entities={selectedEntryFresh.linked_entity_ids.map((id) => entityById.get(id)).filter((entity): entity is BioEntity => !!entity)}
          onClose={() => setSelectedEntry(null)}
          onEdit={() => editEntry(selectedEntryFresh)}
          onDelete={() => void handleDelete(selectedEntryFresh.id)}
          onTogglePin={() => void handleTogglePin(selectedEntryFresh)}
          onStatusChange={(status) => void handleStatusChange(selectedEntryFresh, status)}
          onAddToPlanner={() => addEntryToPlanner(selectedEntryFresh)}
          onAddToHousehold={() => void addEntryToHousehold(selectedEntryFresh)}
        />
      )}
      {showAssistant && <AssistantDrawer scope="reflection" onClose={() => setShowAssistant(false)} />}
    </div>
  );
}

function ReflectionDetailDialog({ entry, categoryLabel, categoryIcon, statusOptions, statusLabels, entities, onClose, onEdit, onDelete, onTogglePin, onStatusChange, onAddToPlanner, onAddToHousehold }: {
  entry: ReflEntry;
  categoryLabel: string;
  categoryIcon: string;
  statusOptions: string[];
  statusLabels: Record<string, string>;
  entities: BioEntity[];
  onClose: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onTogglePin: () => void;
  onStatusChange: (status: string) => void;
  onAddToPlanner: () => void;
  onAddToHousehold: () => void;
}) {
  const canPlan = ['idea', 'plan', 'totest'].includes(entry.category);
  const canAddToHousehold = ['idea', 'plan'].includes(entry.category);
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="reflection-detail-title" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl border border-white/10 bg-[#11151b] p-5 text-[#e6e9ef] shadow-2xl sm:p-6">
        <div className="flex items-start gap-3">
          <span className="text-2xl" aria-hidden="true">{categoryIcon}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[.15em] text-violet-300">{categoryLabel}</div>
            <h2 id="reflection-detail-title" className="mt-1 text-xl font-bold leading-snug">{entry.title || categoryLabel}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть просмотр" className="rounded-xl p-2 text-[#9aa3b2] hover:bg-white/10"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {entry.status && <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${STATUS_COLORS[entry.status] || 'border-white/15 bg-white/5 text-[#c3cad8]'}`}>{statusLabels[entry.status] || entry.status}</span>}
          {entry.pinned && <span className="inline-flex items-center gap-1 text-[11px] text-amber-300"><Pin className="h-3 w-3" />Закреплена</span>}
          <span className="ml-auto text-[10px] text-[#7e8796]">{fmtDateTime(entry.updated_at)}</span>
        </div>
        {entry.content && <div className="mt-4 whitespace-pre-wrap rounded-2xl border border-white/10 bg-white/[0.035] p-4 text-sm leading-relaxed text-[#cfd6e2]">{entry.content}</div>}
        {entities.length > 0 && <div className="mt-4 flex flex-wrap items-center gap-1.5"><span className="mr-1 text-[10px] uppercase tracking-wide text-[#7e8796]">Связанные темы</span>{entities.map((entity) => <EntityBadge key={entity.id} entity={entity} />)}</div>}
        {entry.audio_url && <audio controls src={entry.audio_url} className="mt-4 w-full" />}
        {statusOptions.length > 0 && (
          <div className="mt-4">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-wide text-[#7e8796]">Статус</div>
            <div className="flex flex-wrap gap-1.5">
              <button type="button" onClick={() => onStatusChange('')} className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${!entry.status ? 'border-white/30 bg-white/10 text-white' : 'border-white/10 text-[#9aa3b2]'}`}>Без статуса</button>
              {statusOptions.map((status) => <button key={status} type="button" onClick={() => onStatusChange(status)} className={`rounded-lg border px-2.5 py-1.5 text-[11px] ${entry.status === status ? STATUS_COLORS[status] || 'border-white/30 bg-white/10 text-white' : 'border-white/10 text-[#9aa3b2]'}`}>{statusLabels[status] || status}</button>)}
            </div>
          </div>
        )}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          {canPlan && <button type="button" onClick={onAddToPlanner} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-600"><CalendarPlus className="h-3.5 w-3.5" /> Добавить в планер</button>}
          {canAddToHousehold && <button type="button" onClick={onAddToHousehold} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/[0.05] px-3.5 py-2 text-xs font-semibold text-[#cfd6e2] hover:bg-white/10"><House className="h-3.5 w-3.5" /> Добавить в бытовые дела</button>}
          <button type="button" onClick={onTogglePin} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-[#cfd6e2] hover:bg-white/10"><Pin className="h-3.5 w-3.5" />{entry.pinned ? 'Открепить' : 'Закрепить'}</button>
          <button type="button" onClick={onEdit} className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-[#cfd6e2] hover:bg-white/10"><Pencil className="h-3.5 w-3.5" /> Редактировать</button>
          <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" /> Удалить</button>
        </div>
      </section>
    </div>
  );
}

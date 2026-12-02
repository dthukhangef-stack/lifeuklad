import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, BookOpenText, CalendarPlus, ExternalLink, Pencil, Pin, Plus, Search, Trash2, Zap } from 'lucide-react';
import { bioApi } from '../../bioApi';
import { makeBioEntryRef, parseReaderRef } from '../../crossLinks';
import { addPlannerTask, localDayKey } from '../../plannerStore';
import { BioEntity, BioEntry, BioEntryType, ENTRY_TYPE_ICONS, ENTRY_TYPE_LABELS } from '../../bioTypes';
import { EntryModal } from './EntryModal';
import { EntityBadge, TagPill, timeAgo } from './shared';

const TYPE_FILTERS: { id: BioEntryType | 'all'; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'ai_answer', label: 'Ответы ИИ' },
  { id: 'material', label: 'Материалы' },
  { id: 'link', label: 'Ссылки' },
  { id: 'video', label: 'Видео' },
  { id: 'report', label: 'Отчёты' },
  { id: 'note', label: 'Заметки' },
];

export function KnowledgeBaseView({
  entities,
  notify,
  onRefreshEntities,
  filterEntityId,
  onClearEntityFilter,
  onOpenEntity,
  onOpenReader,
  onMakeCard,
  requestedEntry,
  onRequestConsumed,
}: {
  entities: BioEntity[];
  notify: (m: string) => void;
  onRefreshEntities: () => void;
  filterEntityId?: string | null;
  onClearEntityFilter: () => void;
  onOpenEntity: (id: string) => void;
  onOpenReader: (bookId: string, paraIndex: number, highlightId?: string) => void;
  onMakeCard: (entry: BioEntry) => void;
  requestedEntry?: { entry: BioEntry; seq: number } | null;
  onRequestConsumed: () => void;
}) {
  const [entries, setEntries] = useState<BioEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState<BioEntryType | 'all'>('all');
  const [q, setQ] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<BioEntry | null>(null);
  const [viewing, setViewing] = useState<BioEntry | null>(null);

  const load = () => {
    setLoading(true);
    bioApi
      .listEntries({ type: typeFilter === 'all' ? undefined : typeFilter, entity_id: filterEntityId || undefined, q: q.trim() || undefined })
      .then((r) => setEntries(r.entries))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typeFilter, filterEntityId]);

  useEffect(() => {
    const t = setTimeout(load, 280);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  useEffect(() => {
    if (!requestedEntry) return;
    setViewing(requestedEntry.entry);
    setShowModal(false);
    onRequestConsumed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedEntry?.seq]);

  const filterEntity = filterEntityId ? entities.find((e) => e.id === filterEntityId) : null;

  const createNew = () => {
    setEditing(null);
    setShowModal(true);
  };

  const save = async (payload: Partial<BioEntry> & { entity_ids: string[] }) => {
    if (editing?.id) {
      const updated = await bioApi.updateEntry(editing.id, payload);
      setViewing(updated);
      notify('Запись обновлена');
    } else {
      await bioApi.createEntry(payload);
      notify('Добавлено в базу знаний');
    }
    load();
    onRefreshEntities();
  };

  const openSource = (entry: BioEntry) => {
    const location = parseReaderRef(entry.source_url);
    if (location) {
      setViewing(null);
      onOpenReader(location.bookId, location.paraIndex, location.highlightId);
    } else if (/^https?:\/\//i.test(entry.source_url)) {
      window.open(entry.source_url, '_blank', 'noopener,noreferrer');
    }
  };

  const addEntryToPlan = (entry: BioEntry) => {
    const title = entry.title || entry.content.slice(0, 62) || 'Заметка из базы знаний';
    const dueAt = new Date(Date.now() + 30 * 60_000);
    addPlannerTask({
      title: `Вернуться к заметке: ${title.slice(0, 64)}${title.length > 64 ? '…' : ''}`,
      notes: entry.content.slice(0, 700),
      dateKey: localDayKey(dueAt),
      time: `${String(dueAt.getHours()).padStart(2, '0')}:${String(dueAt.getMinutes()).padStart(2, '0')}`,
      area: 'learning',
      minutes: 15,
      energy: 'light',
      sourceRef: makeBioEntryRef(entry.id),
      sourceLabel: `База знаний · ${title}`,
    });
    setViewing(null);
    notify('Заметка добавлена в план с сохранённой ссылкой');
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить запись из базы знаний?')) return;
    await bioApi.deleteEntry(id);
    notify('Удалено');
    load();
    onRefreshEntities();
  };

  const togglePin = async (e: BioEntry) => {
    await bioApi.updateEntry(e.id, { pinned: !e.pinned });
    load();
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-wrap items-center gap-2.5 mb-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7383]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Поиск по тексту, тегам, источнику…"
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-[#e6e9ef] placeholder-[#6b7383] focus:outline-none focus:border-[#6fae8f]/50"
          />
        </div>
        <button onClick={createNew} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110">
          <Plus className="w-4 h-4" /> Новая запись
        </button>
      </div>
      {filterEntity && (
        <div className="flex items-center gap-2 mb-3 text-xs">
          <span className="text-[#767f91]">Фильтр по сущности:</span>
          <EntityBadge entity={filterEntity} />
          <button onClick={onClearEntityFilter} className="text-[#9ad1c9] hover:underline">
            сбросить
          </button>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5 mb-4">
        {TYPE_FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setTypeFilter(f.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
              typeFilter === f.id ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
        {!loading && entries.length === 0 && (
          <div className="text-center py-16 text-[#6b7383] text-sm">
            Пока нет записей. Сохраняй сюда ответы ИИ, ссылки, видео и отчёты — всё будет доступно по темам и в поиске.
          </div>
        )}
        {entries.map((entry) => (
          <div key={entry.id} className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.045] transition">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2 text-[11px] text-[#767f91] mb-1.5">
                <span>{ENTRY_TYPE_ICONS[entry.type]}</span>
                <span className="font-medium text-[#9aa3b2]">{ENTRY_TYPE_LABELS[entry.type]}</span>
                <span>·</span>
                <span>{timeAgo(entry.created_at)}</span>
                {entry.source_name && (
                  <>
                    <span>·</span>
                    <span>{entry.source_name}</span>
                  </>
                )}
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <button onClick={() => togglePin(entry)} className={`p-1.5 rounded-lg hover:bg-white/10 ${entry.pinned ? 'text-[#e0c067]' : 'text-[#6b7383]'}`} title="Закрепить">
                  <Pin className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => onMakeCard(entry)} className="p-1.5 rounded-lg hover:bg-white/10 text-[#6b7383]" title="Сделать факт-карту">
                  <Zap className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => {
                    setEditing(entry);
                    setShowModal(true);
                  }}
                  className="p-1.5 rounded-lg hover:bg-white/10 text-[#6b7383]"
                  title="Редактировать"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button onClick={() => remove(entry.id)} className="p-1.5 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400" title="Удалить">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setViewing(entry)}
              aria-label={`Открыть запись: ${entry.title || ENTRY_TYPE_LABELS[entry.type]}`}
              className="w-full text-left rounded-xl p-1 -m-1 hover:bg-white/[0.05] focus-visible:ring-2 focus-visible:ring-sky-300 transition"
            >
              {entry.title && <span className="block font-semibold text-sm text-white mb-1">{entry.title}</span>}
              {entry.content ? <span className="block text-sm text-[#c3cad8] whitespace-pre-wrap leading-relaxed line-clamp-6">{entry.content}</span> : <span className="block text-xs text-sky-700 font-semibold">Открыть запись →</span>}
            </button>
            {entry.source_url && (parseReaderRef(entry.source_url) ? (
              <button type="button" onClick={() => openSource(entry)} className="inline-flex items-center gap-1 mt-2 text-xs text-[#9ad1c9] hover:underline">
                <BookOpenText className="w-3 h-3" /> Открыть место в книге
              </button>
            ) : /^https?:\/\//i.test(entry.source_url) ? (
              <a href={entry.source_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 mt-2 text-xs text-[#9ad1c9] hover:underline">
                <ExternalLink className="w-3 h-3" /> Открыть источник
              </a>
            ) : null)}
            <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
              {entry.entity_ids.map((eid) => {
                const ent = entities.find((e) => e.id === eid);
                return ent ? <EntityBadge key={eid} entity={ent} onClick={() => onOpenEntity(eid)} /> : null;
              })}
              {entry.tags.map((t) => (
                <TagPill key={t}>#{t}</TagPill>
              ))}
            </div>
          </div>
        ))}
      </div>
      {viewing && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="bio-entry-detail-title" onMouseDown={(event) => { if (event.target === event.currentTarget) setViewing(null); }}>
          <section className="lifeos-entry-detail max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-3xl border p-5 shadow-2xl sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="lifeos-detail-muted flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide"><span>{ENTRY_TYPE_ICONS[viewing.type]}</span><span>{ENTRY_TYPE_LABELS[viewing.type]}</span><span>·</span><span>{timeAgo(viewing.created_at)}</span></div>
                <h2 id="bio-entry-detail-title" className="mt-2 text-xl font-bold leading-snug sm:text-2xl">{viewing.title || 'Запись без заголовка'}</h2>
                {viewing.source_name && <p className="lifeos-detail-muted mt-1 text-xs">Источник · {viewing.source_name}</p>}
              </div>
              <button type="button" onClick={() => setViewing(null)} aria-label="Закрыть просмотр записи" className="rounded-xl p-2 text-slate-500 hover:bg-black/5"><span className="text-lg leading-none">×</span></button>
            </div>
            <div className="lifeos-entry-detail-content mt-5 whitespace-pre-wrap text-sm leading-7">{viewing.content || 'В этой записи пока нет текста.'}</div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {viewing.entity_ids.map((eid) => {
                const ent = entities.find((item) => item.id === eid);
                return ent ? <EntityBadge key={eid} entity={ent} onClick={() => { setViewing(null); onOpenEntity(eid); }} /> : null;
              })}
              {viewing.tags.map((tag) => <TagPill key={tag}>#{tag}</TagPill>)}
            </div>
            {viewing.source_url && (
              <div className="mt-5 border-t border-slate-200 pt-4">
                {parseReaderRef(viewing.source_url) ? (
                  <button type="button" onClick={() => openSource(viewing)} className="lifeos-accent-action inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold"><BookOpenText className="h-4 w-4" /> Открыть цитату в книге <ArrowRight className="h-4 w-4" /></button>
                ) : /^https?:\/\//i.test(viewing.source_url) ? (
                  <a href={viewing.source_url} target="_blank" rel="noreferrer" className="lifeos-accent-action inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-sm font-semibold"><ExternalLink className="h-4 w-4" /> Открыть внешний источник</a>
                ) : null}
              </div>
            )}
            <div className="mt-6 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
              <button type="button" onClick={() => addEntryToPlan(viewing)} className="lifeos-accent-action inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold"><CalendarPlus className="h-4 w-4" /> Добавить возвращение в план</button>
              <button type="button" onClick={() => { const entry = viewing; setViewing(null); setEditing(entry); setShowModal(true); }} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" /> Редактировать</button>
              <button type="button" onClick={() => onMakeCard(viewing)} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Zap className="h-3.5 w-3.5" /> Сделать карточку</button>
            </div>
          </section>
        </div>
      )}
      {showModal && (
        <EntryModal
          initial={editing || undefined}
          entities={entities}
          defaultEntityIds={filterEntityId ? [filterEntityId] : undefined}
          onClose={() => setShowModal(false)}
          onSave={save}
        />
      )}
    </div>
  );
}

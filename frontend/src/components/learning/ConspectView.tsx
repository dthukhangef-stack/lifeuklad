import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, MessageSquarePlus, Pencil, Pin, Plus, Trash2, X } from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnConcept, LearnEntry, LearnMarginNote } from '../../learningTypes';
import { makeLearningEntryRef } from '../../crossLinks';
import { addPlannerTask, localDayKey } from '../../plannerStore';
import { sanitizeLearningHtml } from '../../learningRichContent';
import { fmtDateTime } from '../biohacking/shared';
import { ConceptBadge } from './shared';
import { EntryModal } from './EntryModal';

export function ConspectView({
  topicId,
  concepts,
  notify,
  focusConceptId,
  requestedEntryId,
  onEntryRequestConsumed,
}: {
  topicId: string;
  concepts: LearnConcept[];
  notify: (m: string) => void;
  focusConceptId?: string | null;
  requestedEntryId?: string | null;
  onEntryRequestConsumed?: () => void;
}) {
  const [entries, setEntries] = useState<LearnEntry[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<LearnEntry | null>(null);
  const [filterConcept, setFilterConcept] = useState<string | null>(focusConceptId || null);

  const load = () => {
    learningApi.listEntries({ topic_id: topicId, concept_id: filterConcept || undefined }).then((r) => setEntries(r.entries));
  };
  useEffect(() => { load(); }, [topicId, filterConcept]);

  useEffect(() => {
    if (!requestedEntryId) return;
    let cancelled = false;
    learningApi.getEntry(requestedEntryId).then((entry) => {
      if (cancelled) return;
      setEntries((current) => current.some((item) => item.id === entry.id) ? current.map((item) => item.id === entry.id ? entry : item) : [entry, ...current]);
      setActiveId(entry.id);
      onEntryRequestConsumed?.();
    }).catch((error) => {
      if (!cancelled) notify(`Не удалось открыть конспект: ${error.message || error}`);
      onEntryRequestConsumed?.();
    });
    return () => { cancelled = true; };
  }, [requestedEntryId]);

  useEffect(() => {
    if (focusConceptId) setFilterConcept(focusConceptId);
  }, [focusConceptId]);

  const sorted = useMemo(() => {
    return [...entries].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime();
    });
  }, [entries]);

  const active = entries.find((e) => e.id === activeId) || null;

  const save = async (payload: Partial<LearnEntry> & { topic_id: string; concept_ids?: string[] }) => {
    if (editing?.id) {
      await learningApi.updateEntry(editing.id, payload);
      notify('Запись обновлена');
    } else {
      const created = await learningApi.createEntry(payload);
      notify('Запись добавлена в конспект');
      setActiveId(created.id);
    }
    load();
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить запись конспекта вместе с заметками на полях?')) return;
    await learningApi.deleteEntry(id);
    notify('Удалено');
    if (activeId === id) setActiveId(null);
    load();
  };

  if (active) {
    return (
      <EntryReader
        topicId={topicId}
        entry={active}
        concepts={concepts}
        onBack={() => {
          setActiveId(null);
          load();
        }}
        onEdit={() => {
          setEditing(active);
          setShowModal(true);
        }}
        onDelete={() => remove(active.id)}
        notify={notify}
        reload={() => {
          learningApi.getEntry(active.id).then((e) => {
            setEntries((prev) => prev.map((p) => (p.id === e.id ? e : p)));
          });
        }}
      />
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between gap-2 mb-4 flex-wrap">
        <div className="flex flex-wrap gap-1.5">
          <button
            onClick={() => setFilterConcept(null)}
            className={`px-2.5 py-1 rounded-full text-xs border ${!filterConcept ? 'bg-white/10 border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:bg-white/5'}`}
          >
            Все записи
          </button>
          {concepts.map((c) => (
            <button key={c.id} onClick={() => setFilterConcept(c.id === filterConcept ? null : c.id)}>
              <ConceptBadge concept={c} />
            </button>
          ))}
        </div>
        <button
          onClick={() => {
            setEditing(null);
            setShowModal(true);
          }}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#9ad1c9] text-[#06110c] hover:brightness-110 shrink-0"
        >
          <Plus className="w-4 h-4" /> Новая запись
        </button>
      </div>

      {sorted.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">
          Конспект пуст. Переноси сюда заметки, выводы, важные цитаты из курса — по одной записи за раз.
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 content-start">
          {sorted.map((e) => (
            <div
              key={e.id}
              className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition group relative cursor-pointer"
              onClick={() => setActiveId(e.id)}
            >
              <div className="flex items-center gap-1.5 mb-1.5">
                {e.pinned && <Pin className="w-3 h-3 text-[#e0b65c]" />}
                <span className="text-[10px] uppercase tracking-wide text-[#767f91]">{e.type === 'conspect' ? 'Конспект' : 'Заметка'}</span>
              </div>
              <div className="font-semibold text-sm text-white mb-1 line-clamp-1">{e.title || e.content.slice(0, 40)}</div>
              <div className="text-xs text-[#9aa3b2] line-clamp-3 whitespace-pre-wrap">{e.content}</div>
              <div className="flex flex-wrap gap-1 mt-2">
                {(e.concept_ids || []).map((cid) => {
                  const c = concepts.find((x) => x.id === cid);
                  return c ? <ConceptBadge key={cid} concept={c} /> : null;
                })}
              </div>
              {e.margin_notes && e.margin_notes.length > 0 && (
                <div className="text-[10.5px] text-[#9ad1c9] mt-2 flex items-center gap-1">
                  <MessageSquarePlus className="w-3 h-3" /> {e.margin_notes.length} заметок на полях
                </div>
              )}
              <div className="text-[10px] text-[#5e6678] mt-2">{fmtDateTime(e.updated_at)}</div>
              <button
                onClick={(ev) => {
                  ev.stopPropagation();
                  remove(e.id);
                }}
                className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 opacity-0 group-hover:opacity-100 transition"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <EntryModal
          initial={editing}
          topicId={topicId}
          concepts={concepts}
          onClose={() => setShowModal(false)}
          onSave={save}
        />
      )}
    </div>
  );
}

function EntryReader({
  topicId,
  entry,
  concepts,
  onBack,
  onEdit,
  onDelete,
  notify,
  reload,
}: {
  topicId: string;
  entry: LearnEntry;
  concepts: LearnConcept[];
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  notify: (m: string) => void;
  reload: () => void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const [selRange, setSelRange] = useState<{ start: number; end: number; text: string; x: number; y: number } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const notes = entry.margin_notes || [];

  const onMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || sel.rangeCount === 0) {
      return;
    }
    const range = sel.getRangeAt(0);
    const container = contentRef.current;
    if (!container || !container.contains(range.commonAncestorContainer)) return;
    const text = sel.toString();
    if (!text.trim()) return;

    // Compute offsets relative to the full text content of the container
    const preRange = document.createRange();
    preRange.selectNodeContents(container);
    preRange.setEnd(range.startContainer, range.startOffset);
    const start = preRange.toString().length;
    const end = start + text.length;

    const rect = range.getBoundingClientRect();
    const parentRect = container.getBoundingClientRect();
    setSelRange({ start, end, text, x: rect.left - parentRect.left + rect.width / 2, y: rect.top - parentRect.top });
  };

  const submitNote = async () => {
    if (!selRange || !noteDraft.trim()) return;
    await learningApi.createMarginNote({
      entry_id: entry.id,
      start_offset: selRange.start,
      end_offset: selRange.end,
      selected_text: selRange.text,
      note: noteDraft.trim(),
    });
    notify('Заметка на полях добавлена');
    setSelRange(null);
    setNoteDraft('');
    setAddingNote(false);
    window.getSelection()?.removeAllRanges();
    reload();
  };

  const removeNote = async (id: string) => {
    if (!confirm('Удалить заметку на полях?')) return;
    await learningApi.deleteMarginNote(id);
    notify('Удалено');
    reload();
  };

  // Build segments of content split by margin note ranges (non-overlapping, sorted)
  const segments = useMemo(() => {
    const text = entry.content;
    const sortedNotes = [...notes].sort((a, b) => a.start_offset - b.start_offset);
    const out: { text: string; note?: LearnMarginNote }[] = [];
    let cursor = 0;
    for (const n of sortedNotes) {
      if (n.start_offset < cursor || n.start_offset >= n.end_offset || n.end_offset > text.length) continue;
      if (n.start_offset > cursor) out.push({ text: text.slice(cursor, n.start_offset) });
      out.push({ text: text.slice(n.start_offset, n.end_offset), note: n });
      cursor = n.end_offset;
    }
    if (cursor < text.length) out.push({ text: text.slice(cursor) });
    return out;
  }, [entry.content, notes]);
  const richHtml = useMemo(() => entry.content_html ? sanitizeLearningHtml(entry.content_html) : '', [entry.content_html]);
  const addToPlanner = () => {
    addPlannerTask({
      title: entry.title || 'Продолжить конспект',
      notes: entry.content,
      dateKey: localDayKey(),
      time: '',
      area: 'learning',
      minutes: null,
      durationUnknown: false,
      important: false,
      energy: 'light',
      sourceRef: makeLearningEntryRef(topicId, entry.id),
      sourceLabel: `Конспект · ${entry.title || 'запись'}`,
    });
    notify('Конспект добавлен в Планер');
  };

  return (
    <div className="h-full flex flex-col lg:flex-row gap-5 overflow-hidden">
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <div className="flex items-center gap-2 mb-3">
          <button onClick={onBack} className="text-xs text-[#9aa3b2] hover:text-white">← Назад к записям</button>
          <div className="ml-auto flex items-center gap-2">
            <button type="button" onClick={addToPlanner} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/10"><CalendarPlus className="h-3.5 w-3.5" /> В планер</button>
            <button onClick={onEdit} className="flex items-center gap-1 text-xs text-[#9ad1c9] hover:underline"><Pencil className="w-3 h-3" /> изм.</button>
            <button onClick={onDelete} className="flex items-center gap-1 text-xs text-red-400 hover:underline"><Trash2 className="w-3 h-3" /> удалить</button>
          </div>
        </div>
        {entry.title && <h3 className="text-lg font-semibold text-white mb-1">{entry.title}</h3>}
        <div className="flex flex-wrap gap-1 mb-3">
          {(entry.concept_ids || []).map((cid) => {
            const c = concepts.find((x) => x.id === cid);
            return c ? <ConceptBadge key={cid} concept={c} /> : null;
          })}
        </div>
        <div className="text-[11px] text-[#767f91] mb-2">Выдели текст мышью, чтобы оставить заметку на полях.</div>
        <div className="flex-1 overflow-y-auto relative rounded-2xl border border-white/10 bg-[#0b0d12] p-5">
          <div ref={contentRef} onMouseUp={onMouseUp} className="learning-rich-content select-text text-sm leading-relaxed text-[#dfe4ee]">
            {richHtml ? (
              <div dangerouslySetInnerHTML={{ __html: richHtml }} />
            ) : segments.map((s, i) =>
              s.note ? (
                <mark key={i} className="bg-[#e0b65c]/25 text-[#f4dfa8] rounded px-0.5 cursor-pointer" title={s.note.note}>{s.text}</mark>
              ) : (
                <React.Fragment key={i}>{s.text}</React.Fragment>
              )
            )}
          </div>
          {selRange && (
            <div
              className="absolute z-20 -translate-x-1/2 -translate-y-full bg-[#1c212c] border border-white/15 rounded-xl shadow-2xl p-2 w-64"
              style={{ left: selRange.x, top: Math.max(0, selRange.y - 8) }}
            >
              {!addingNote ? (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setAddingNote(true)}
                    className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#9ad1c9] text-[#06110c] text-xs font-semibold"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" /> Заметка на полях
                  </button>
                  <button onClick={() => setSelRange(null)} className="p-1.5 text-[#9aa3b2] hover:text-white">
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <textarea
                    autoFocus
                    rows={3}
                    value={noteDraft}
                    onChange={(e) => setNoteDraft(e.target.value)}
                    placeholder="Твоя мысль по этому фрагменту…"
                    className="w-full bg-[#0e1116] border border-white/10 rounded-lg p-2 text-xs text-white placeholder-[#5a6273] focus:outline-none"
                  />
                  <div className="flex justify-end gap-1.5">
                    <button onClick={() => { setSelRange(null); setAddingNote(false); setNoteDraft(''); }} className="px-2.5 py-1 rounded-lg bg-white/5 text-[11px] text-[#cfd6e2]">Отмена</button>
                    <button onClick={submitNote} disabled={!noteDraft.trim()} className="px-2.5 py-1 rounded-lg bg-[#9ad1c9] disabled:opacity-40 text-[#06110c] text-[11px] font-semibold">Сохранить</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="lg:w-72 shrink-0 flex flex-col min-h-0">
        <div className="text-xs font-semibold text-[#9aa3b2] mb-2 uppercase tracking-wide">Заметки на полях ({notes.length})</div>
        <div className="flex-1 overflow-y-auto space-y-2">
          {notes.length === 0 && <div className="text-xs text-[#6b7383]">Пока нет заметок. Выдели фрагмент текста слева.</div>}
          {[...notes].sort((a, b) => a.start_offset - b.start_offset).map((n) => (
            <div key={n.id} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 group relative">
              <div className="text-[10.5px] text-[#e0b65c] mb-1 line-clamp-2 italic">«{n.selected_text}»</div>
              <div className="text-xs text-[#c3cad8]">{n.note}</div>
              <button
                onClick={() => removeNote(n.id)}
                className="absolute top-1.5 right-1.5 p-1 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 opacity-0 group-hover:opacity-100 transition"
              >
                <Trash2 className="w-3 h-3" />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

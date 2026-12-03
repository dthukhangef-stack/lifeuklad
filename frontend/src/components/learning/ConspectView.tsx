import React, { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, MessageSquarePlus, Pin, Plus, Save, Trash2, X } from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnConcept, LearnEntry } from '../../learningTypes';
import { makeLearningEntryRef } from '../../crossLinks';
import { addPlannerTask, localDayKey } from '../../plannerStore';
import { plainTextAsLearningHtml, plainTextFromLearningHtml, sanitizeLearningHtml } from '../../learningRichContent';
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
  const [filterConcept, setFilterConcept] = useState<string | null>(focusConceptId || null);

  const load = () => {
    learningApi.listEntries({ topic_id: topicId, concept_id: filterConcept || undefined }).then((result) => setEntries(result.entries));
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

  const active = entries.find((entry) => entry.id === activeId) || null;

  const save = async (payload: Partial<LearnEntry> & { topic_id: string; concept_ids?: string[] }) => {
    const created = await learningApi.createEntry(payload);
    notify('Запись добавлена в конспект');
    setEntries((current) => [created, ...current.filter((entry) => entry.id !== created.id)]);
    setActiveId(created.id);
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить запись конспекта вместе с заметками на полях?')) return;
    await learningApi.deleteEntry(id);
    notify('Запись удалена');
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
        onDelete={() => remove(active.id)}
        notify={notify}
        reload={async () => {
          const updated = await learningApi.getEntry(active.id);
          setEntries((current) => current.map((item) => item.id === updated.id ? updated : item));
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
          {concepts.map((concept) => (
            <button key={concept.id} onClick={() => setFilterConcept(concept.id === filterConcept ? null : concept.id)}>
              <ConceptBadge concept={concept} />
            </button>
          ))}
        </div>
        <button
          onClick={() => setShowModal(true)}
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
          {sorted.map((entry) => (
            <div
              key={entry.id}
              className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition group relative cursor-pointer"
              onClick={() => setActiveId(entry.id)}
            >
              <div className="flex items-center gap-1.5 mb-1.5">
                {entry.pinned && <Pin className="w-3 h-3 text-[#e0b65c]" />}
                <span className="text-[10px] uppercase tracking-wide text-[#767f91]">{entry.type === 'conspect' ? 'Конспект' : 'Заметка'}</span>
              </div>
              <div className="font-semibold text-sm text-white mb-1 line-clamp-1">{entry.title || entry.content.slice(0, 40)}</div>
              <div className="text-xs text-[#9aa3b2] line-clamp-3 whitespace-pre-wrap">{entry.content}</div>
              <div className="flex flex-wrap gap-1 mt-2">
                {(entry.concept_ids || []).map((conceptId) => {
                  const concept = concepts.find((item) => item.id === conceptId);
                  return concept ? <ConceptBadge key={conceptId} concept={concept} /> : null;
                })}
              </div>
              {entry.margin_notes && entry.margin_notes.length > 0 && (
                <div className="text-[10.5px] text-[#9ad1c9] mt-2 flex items-center gap-1">
                  <MessageSquarePlus className="w-3 h-3" /> {entry.margin_notes.length} заметок на полях
                </div>
              )}
              <div className="text-[10px] text-[#5e6678] mt-2">{fmtDateTime(entry.updated_at)}</div>
              <button
                onClick={(event) => {
                  event.stopPropagation();
                  void remove(entry.id);
                }}
                aria-label={`Удалить запись: ${entry.title || 'без названия'}`}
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
  onDelete,
  notify,
  reload,
}: {
  topicId: string;
  entry: LearnEntry;
  concepts: LearnConcept[];
  onBack: () => void;
  onDelete: () => void;
  notify: (m: string) => void;
  reload: () => Promise<void> | void;
}) {
  const contentRef = useRef<HTMLDivElement>(null);
  const titleDraftRef = useRef(entry.title || '');
  const contentDraftRef = useRef('');
  const revisionRef = useRef(0);
  const savingRef = useRef(false);
  const savingRevisionRef = useRef(0);
  const pendingSaveRef = useRef(false);
  const mountedRef = useRef(true);
  const saveStateRef = useRef<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const inFlightRef = useRef<Promise<unknown> | null>(null);
  const saveDraftRef = useRef<() => Promise<void>>(async () => {});
  const [titleDraft, setTitleDraft] = useState(entry.title || '');
  const [saveState, setSaveState] = useState<'saved' | 'dirty' | 'saving' | 'error'>('saved');
  const [draftRevision, setDraftRevision] = useState(0);
  const [selRange, setSelRange] = useState<{ start: number; end: number; text: string; x: number; y: number } | null>(null);
  const [noteDraft, setNoteDraft] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  const notes = entry.margin_notes || [];

  const setStatus = (next: 'saved' | 'dirty' | 'saving' | 'error') => {
    saveStateRef.current = next;
    if (mountedRef.current) setSaveState(next);
  };

  useEffect(() => {
    mountedRef.current = true;
    const initialHtml = entry.content_html?.trim()
      ? sanitizeLearningHtml(entry.content_html)
      : plainTextAsLearningHtml(entry.content || '');
    contentDraftRef.current = initialHtml;
    if (contentRef.current) contentRef.current.innerHTML = contentDraftRef.current;
    titleDraftRef.current = entry.title || '';
    setTitleDraft(entry.title || '');
    revisionRef.current = 0;
    saveStateRef.current = 'saved';
    setSaveState('saved');
    return () => {
      mountedRef.current = false;
      if (saveStateRef.current === 'dirty') void saveDraftRef.current();
    };
  }, [entry.id]);

  const saveDraft = async () => {
    if (savingRef.current) {
      if (revisionRef.current !== savingRevisionRef.current) pendingSaveRef.current = true;
      return inFlightRef.current ? void (await inFlightRef.current) : undefined;
    }
    if (saveStateRef.current !== 'dirty') return;

    const revision = revisionRef.current;
    savingRevisionRef.current = revision;
    const contentHtml = sanitizeLearningHtml(contentDraftRef.current);
    const content = plainTextFromLearningHtml(contentHtml);
    const nextTitle = titleDraftRef.current.trim();
    savingRef.current = true;
    setStatus('saving');
    const request = learningApi.updateEntry(entry.id, { title: nextTitle, content, content_html: contentHtml });
    inFlightRef.current = request;
    try {
      await request;
      if (mountedRef.current) await reload();
      if (revision === revisionRef.current) setStatus('saved');
      else {
        setStatus('dirty');
        pendingSaveRef.current = true;
      }
    } catch (error: any) {
      setStatus('error');
      if (mountedRef.current) notify(`Не удалось сохранить конспект: ${error.message || error}`);
    } finally {
      savingRef.current = false;
      inFlightRef.current = null;
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        setStatus('dirty');
        await saveDraftRef.current();
      }
    }
  };
  saveDraftRef.current = saveDraft;

  useEffect(() => {
    if (saveState !== 'dirty') return;
    const timer = window.setTimeout(() => { void saveDraftRef.current(); }, 750);
    return () => window.clearTimeout(timer);
  }, [draftRevision, saveState]);

  const markChanged = () => {
    revisionRef.current += 1;
    setDraftRevision((revision) => revision + 1);
    setStatus('dirty');
    if (savingRef.current) pendingSaveRef.current = true;
  };

  const onEditorInput = () => {
    contentDraftRef.current = sanitizeLearningHtml(contentRef.current?.innerHTML || '');
    markChanged();
  };

  const onMouseUp = () => {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    const container = contentRef.current;
    if (!container || !container.contains(range.commonAncestorContainer)) return;
    const text = selection.toString();
    if (!text.trim()) return;

    const prefixRange = document.createRange();
    prefixRange.selectNodeContents(container);
    prefixRange.setEnd(range.startContainer, range.startOffset);
    const start = prefixRange.toString().length;
    const rect = range.getBoundingClientRect();
    const parentRect = container.getBoundingClientRect();
    setSelRange({ start, end: start + text.length, text, x: rect.left - parentRect.left + rect.width / 2, y: rect.top - parentRect.top });
  };

  const submitNote = async () => {
    if (!selRange || !noteDraft.trim()) return;
    if (saveStateRef.current === 'dirty') await saveDraftRef.current();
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
    await reload();
  };

  const removeNote = async (id: string) => {
    if (!confirm('Удалить заметку на полях?')) return;
    await learningApi.deleteMarginNote(id);
    notify('Заметка на полях удалена');
    await reload();
  };

  const addToPlanner = () => {
    const latestTitle = titleDraftRef.current.trim() || 'Продолжить конспект';
    const latestContent = plainTextFromLearningHtml(sanitizeLearningHtml(contentDraftRef.current));
    addPlannerTask({
      title: latestTitle,
      notes: latestContent,
      dateKey: localDayKey(),
      time: '',
      area: 'learning',
      minutes: null,
      durationUnknown: false,
      important: false,
      energy: 'light',
      sourceRef: makeLearningEntryRef(topicId, entry.id),
      sourceLabel: `Конспект · ${latestTitle}`,
    });
    notify('Конспект добавлен в Планер — уточните шаг и напоминание');
  };

  const goBack = async () => {
    if (saveStateRef.current === 'dirty') await saveDraftRef.current();
    else if (saveStateRef.current === 'saving' && inFlightRef.current) await inFlightRef.current;
    if (saveStateRef.current === 'error') {
      notify('Сохранение не удалось. Повторите его кнопкой «Повторить», прежде чем закрывать запись.');
      return;
    }
    onBack();
  };

  const statusLabel = saveState === 'saving'
    ? 'Сохраняю…'
    : saveState === 'dirty'
      ? 'Есть несохранённые изменения · сохраню автоматически'
      : saveState === 'error'
        ? 'Не удалось сохранить · попробуйте ещё раз'
        : 'Все изменения сохранены';

  return (
    <div className="h-full flex flex-col lg:flex-row gap-5 overflow-hidden">
      <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
        <div className="flex flex-wrap items-center gap-2 mb-3">
          <button type="button" onClick={() => void goBack()} className="text-xs text-[#9aa3b2] hover:text-white">← Назад к записям</button>
          <span className={`ml-auto text-[10px] ${saveState === 'error' ? 'text-rose-300' : saveState === 'dirty' ? 'text-amber-300' : 'text-[#7e8796]'}`} role="status" aria-live="polite">{statusLabel}</span>
          <button type="button" onClick={() => { if (saveStateRef.current === 'error') setStatus('dirty'); void saveDraftRef.current(); }} disabled={saveState === 'saved' || saveState === 'saving'} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/10 disabled:opacity-50">
            <Save className="h-3.5 w-3.5" />{saveState === 'saving' ? 'Сохраняю…' : saveState === 'error' ? 'Повторить' : 'Сохранить'}
          </button>
          <button type="button" onClick={addToPlanner} className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/25 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-700 hover:bg-emerald-500/10"><CalendarPlus className="h-3.5 w-3.5" /> В планер</button>
          <button type="button" onClick={onDelete} className="inline-flex items-center gap-1 text-xs text-red-400 hover:underline"><Trash2 className="h-3 w-3" /> удалить</button>
        </div>
        <input
          aria-label="Название конспекта"
          value={titleDraft}
          onChange={(event) => {
            const value = event.target.value;
            titleDraftRef.current = value;
            setTitleDraft(value);
            markChanged();
          }}
          onBlur={() => { if (saveStateRef.current === 'dirty') void saveDraftRef.current(); }}
          maxLength={180}
          placeholder="Название конспекта"
          className="mb-3 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-lg font-semibold text-white placeholder-[#6b7383] focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
        />
        <div className="flex flex-wrap gap-1 mb-3">
          {(entry.concept_ids || []).map((conceptId) => {
            const concept = concepts.find((item) => item.id === conceptId);
            return concept ? <ConceptBadge key={conceptId} concept={concept} /> : null;
          })}
        </div>
        <div className="text-[11px] text-[#767f91] mb-2">Пишите прямо в конспекте. Выделите фрагмент, чтобы добавить заметку на полях.</div>
        <div className="flex-1 min-h-0 overflow-y-auto relative rounded-2xl border border-white/10 bg-[#0b0d12] p-5">
          <div
            ref={contentRef}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-label="Текст конспекта — редактирование включено"
            aria-multiline="true"
            data-placeholder="Начните писать конспект… Изменения сохраняются автоматически."
            onInput={onEditorInput}
            onMouseUp={onMouseUp}
            onBlur={() => { if (saveStateRef.current === 'dirty') void saveDraftRef.current(); }}
            className="learning-rich-editor learning-rich-content min-h-full select-text text-sm leading-relaxed text-[#dfe4ee] focus:outline-none"
          />
          {selRange && (
            <div className="absolute z-20 -translate-x-1/2 -translate-y-full bg-[#1c212c] border border-white/15 rounded-xl shadow-2xl p-2 w-64" style={{ left: selRange.x, top: Math.max(0, selRange.y - 8) }}>
              {!addingNote ? (
                <div className="flex items-center gap-2">
                  <button type="button" onClick={() => setAddingNote(true)} className="flex-1 flex items-center justify-center gap-1.5 px-2 py-1.5 rounded-lg bg-[#9ad1c9] text-[#06110c] text-xs font-semibold"><MessageSquarePlus className="w-3.5 h-3.5" /> Заметка на полях</button>
                  <button type="button" onClick={() => setSelRange(null)} aria-label="Закрыть заметку" className="p-1.5 text-[#9aa3b2] hover:text-white"><X className="w-3.5 h-3.5" /></button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <textarea autoFocus rows={3} value={noteDraft} onChange={(event) => setNoteDraft(event.target.value)} placeholder="Твоя мысль по этому фрагменту…" className="w-full bg-[#0e1116] border border-white/10 rounded-lg p-2 text-xs text-white placeholder-[#5a6273] focus:outline-none" />
                  <div className="flex justify-end gap-1.5">
                    <button type="button" onClick={() => { setSelRange(null); setAddingNote(false); setNoteDraft(''); }} className="px-2.5 py-1 rounded-lg bg-white/5 text-[11px] text-[#cfd6e2]">Отмена</button>
                    <button type="button" onClick={() => void submitNote()} disabled={!noteDraft.trim()} className="px-2.5 py-1 rounded-lg bg-[#9ad1c9] disabled:opacity-40 text-[#06110c] text-[11px] font-semibold">Сохранить</button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      <aside className="lg:w-72 shrink-0 flex flex-col min-h-0">
        <div className="text-xs font-semibold text-[#9aa3b2] mb-2 uppercase tracking-wide">Заметки на полях ({notes.length})</div>
        <div className="flex-1 overflow-y-auto space-y-2">
          {notes.length === 0 && <div className="text-xs text-[#6b7383]">Пока нет заметок. Выделите фрагмент текста слева.</div>}
          {[...notes].sort((a, b) => a.start_offset - b.start_offset).map((note) => (
            <div key={note.id} className="p-2.5 rounded-xl bg-white/[0.03] border border-white/10 group relative">
              <div className="text-[10.5px] text-[#e0b65c] mb-1 line-clamp-2 italic">«{note.selected_text}»</div>
              <div className="text-xs text-[#c3cad8]">{note.note}</div>
              <button type="button" onClick={() => void removeNote(note.id)} aria-label="Удалить заметку на полях" className="absolute top-1.5 right-1.5 p-1 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 opacity-0 group-hover:opacity-100 transition"><Trash2 className="w-3 h-3" /></button>
            </div>
          ))}
        </div>
      </aside>
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { CalendarPlus, Pencil, Pin, Plus, Tag, Trash2, X } from 'lucide-react';
import { householdApi } from '../../householdApi';
import { HouseholdNote, HouseholdNoteStatus, NOTE_STATUS_COLORS, NOTE_STATUS_LABELS } from '../../householdTypes';
import { NoteModal } from './NoteModal';
import { addPlannerTask, localDayKey } from '../../plannerStore';
import { makeHouseholdNoteRef } from '../../crossLinks';

export function RoomNotesView({ notify, requestedNote, onRequestConsumed }: {
  notify: (m: string) => void;
  requestedNote?: { noteId: string; seq: number } | null;
  onRequestConsumed?: () => void;
}) {
  const [notes, setNotes] = useState<HouseholdNote[]>([]);
  const [statusFilter, setStatusFilter] = useState<HouseholdNoteStatus | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<HouseholdNote | null>(null);
  const [selected, setSelected] = useState<HouseholdNote | null>(null);

  const load = async (filter = statusFilter) => {
    const result = await householdApi.listNotes({ status: filter || undefined });
    setNotes(result.notes);
    return result.notes;
  };
  useEffect(() => { void load(); }, [statusFilter]);

  useEffect(() => {
    if (!requestedNote) return;
    let cancelled = false;
    householdApi.listNotes().then((result) => {
      if (cancelled) return;
      setStatusFilter(null);
      setNotes(result.notes);
      const note = result.notes.find((item) => item.id === requestedNote.noteId);
      if (note) setSelected(note);
      else notify('Запись больше не найдена в разделе «Быт».');
      onRequestConsumed?.();
    }).catch((error) => {
      if (!cancelled) notify(`Не удалось открыть запись: ${error.message || error}`);
      onRequestConsumed?.();
    });
    return () => { cancelled = true; };
  }, [requestedNote?.seq]);

  const save = async (payload: Partial<HouseholdNote>) => {
    if (editing?.id) {
      await householdApi.updateNote(editing.id, payload);
      notify('Идея обновлена');
    } else {
      await householdApi.createNote(payload);
      notify('Идея добавлена');
    }
    setEditing(null);
    await load();
  };

  const cycleStatus = async (note: HouseholdNote) => {
    const order: HouseholdNoteStatus[] = ['idea', 'planned', 'done'];
    const next = order[(order.indexOf(note.status) + 1) % order.length];
    await householdApi.updateNote(note.id, { status: next });
    if (selected?.id === note.id) setSelected({ ...selected, status: next });
    await load();
  };

  const remove = async (note: HouseholdNote) => {
    if (!confirm('Удалить идею/план?')) return;
    await householdApi.deleteNote(note.id);
    notify('Удалено');
    setSelected(null);
    await load();
  };

  const addToPlanner = (note: HouseholdNote) => {
    addPlannerTask({
      title: note.title || note.content.trim().slice(0, 72) || 'Идея по дому',
      notes: note.content,
      dateKey: localDayKey(),
      time: '',
      area: 'home',
      minutes: null,
      durationUnknown: false,
      important: note.status === 'planned',
      energy: 'light',
      sourceRef: makeHouseholdNoteRef(note.id),
      sourceLabel: `Быт · ${note.title || note.category}`,
    });
    setSelected(null);
    notify('Идея добавлена в Планер');
  };

  const edit = (note: HouseholdNote) => {
    setSelected(null);
    setEditing(note);
    setShowModal(true);
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex flex-wrap gap-1.5">
          <button onClick={() => setStatusFilter(null)} className={`px-2.5 py-1 rounded-full text-xs border ${!statusFilter ? 'bg-white/10 border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:bg-white/5'}`}>Все</button>
          {(Object.keys(NOTE_STATUS_LABELS) as HouseholdNoteStatus[]).map((status) => (
            <button key={status} type="button" data-household-status={status} onClick={() => setStatusFilter(status === statusFilter ? null : status)} className="px-2.5 py-1 rounded-full text-xs font-semibold border transition" aria-pressed={statusFilter === status} style={{ borderColor: statusFilter === status ? NOTE_STATUS_COLORS[status] : 'rgba(255,255,255,0.1)', background: statusFilter === status ? `${NOTE_STATUS_COLORS[status]}22` : 'transparent', color: statusFilter === status ? NOTE_STATUS_COLORS[status] : '#9aa3b2' }}>
              {NOTE_STATUS_LABELS[status]}
            </button>
          ))}
        </div>
          <button type="button" onClick={() => { setEditing(null); setShowModal(true); }} className="lifeos-theme-action flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold">
          <Plus className="w-4 h-4" /> Новая идея
        </button>
      </div>

      {notes.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">Пока нет идей по обустройству. Запиши первую мысль — хоть про перестановку, хоть про уют.</div>
      ) : (
        <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 content-start">
          {notes.map((note) => (
            <article key={note.id} className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] group transition hover:bg-white/[0.05]">
              <div className="flex items-start gap-2">
                <button type="button" onClick={() => setSelected(note)} className="min-w-0 flex-1 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-violet-300" aria-label={`Открыть запись: ${note.title || note.category}`}>
                  <div className="flex items-center gap-1.5 mb-2 text-[10px] uppercase tracking-wide text-[#8a93a2]">
                    {note.pinned && <Pin className="w-3 h-3 text-[#e0b65c]" />}
                    <span>{note.category}</span>
                  </div>
                  <h3 className="font-semibold text-sm text-white mb-1 leading-snug">{note.title || note.content.slice(0, 52)}</h3>
                  <p className="text-xs text-[#9aa3b2] whitespace-pre-wrap line-clamp-4">{note.content || 'Открыть детали записи'}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {note.tags.slice(0, 3).map((tag) => <span key={tag} className="rounded-full bg-white/[0.06] px-2 py-0.5 text-[10px] text-[#9aa3b2]">#{tag}</span>)}
                  </div>
                  <span className="mt-2 block text-[10px] font-semibold text-emerald-300 opacity-80 group-hover:opacity-100">Открыть запись →</span>
                </button>
                <div className="flex shrink-0 flex-col gap-1">
                  <button type="button" onClick={() => edit(note)} title="Редактировать" aria-label={`Редактировать: ${note.title || 'запись'}`} className="rounded-lg border border-white/10 bg-black/20 p-2 text-[#c3cad8] hover:bg-black/35 hover:text-white"><Pencil className="w-3.5 h-3.5" /></button>
                  <button type="button" onClick={() => void remove(note)} title="Удалить" aria-label="Удалить запись" className="rounded-lg border border-white/10 bg-black/20 p-2 text-[#9aa3b2] hover:bg-red-500/20 hover:text-red-300"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                <button type="button" data-household-status={note.status} onClick={() => void cycleStatus(note)} className="text-[10.5px] px-2.5 py-1 rounded-full font-semibold border" style={{ color: NOTE_STATUS_COLORS[note.status], borderColor: `${NOTE_STATUS_COLORS[note.status]}55`, background: `${NOTE_STATUS_COLORS[note.status]}1a` }} title="Переключить статус">
                  {NOTE_STATUS_LABELS[note.status]}
                </button>
                <button type="button" onClick={() => addToPlanner(note)} className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-semibold text-[#c3cad8] hover:bg-white/[0.09]"><CalendarPlus className="w-3.5 h-3.5" /> В планер</button>
              </div>
            </article>
          ))}
        </div>
      )}

      {showModal && <NoteModal initial={editing} onClose={() => { setShowModal(false); setEditing(null); }} onSave={save} />}
      {selected && <HouseholdNoteDetail note={selected} onClose={() => setSelected(null)} onEdit={() => edit(selected)} onAddToPlanner={() => addToPlanner(selected)} onCycleStatus={() => void cycleStatus(selected)} onDelete={() => void remove(selected)} />}
    </div>
  );
}

function HouseholdNoteDetail({ note, onClose, onEdit, onAddToPlanner, onCycleStatus, onDelete }: {
  note: HouseholdNote;
  onClose: () => void;
  onEdit: () => void;
  onAddToPlanner: () => void;
  onCycleStatus: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="household-note-title" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="w-full max-w-lg rounded-3xl border border-white/10 bg-[#11151b] p-5 text-[#e6e9ef] shadow-2xl sm:p-6">
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.15em] text-emerald-300"><Tag className="h-3.5 w-3.5" />{note.category}</div>
            <h2 id="household-note-title" className="mt-2 text-xl font-bold">{note.title || 'Идея и план'}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть просмотр" className="rounded-xl p-2 text-[#9aa3b2] hover:bg-white/10"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span data-household-status={note.status} className="rounded-full border px-2.5 py-1 text-[11px] font-semibold" style={{ color: NOTE_STATUS_COLORS[note.status], borderColor: `${NOTE_STATUS_COLORS[note.status]}66`, background: `${NOTE_STATUS_COLORS[note.status]}1a` }}>{NOTE_STATUS_LABELS[note.status]}</span>
          {note.pinned && <span className="inline-flex items-center gap-1 text-[11px] text-amber-300"><Pin className="h-3 w-3" />Закреплено</span>}
        </div>
        {note.content && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-[#c3cad8]">{note.content}</p>}
        {note.tags.length > 0 && <div className="mt-4 flex flex-wrap gap-1.5">{note.tags.map((tag) => <span key={tag} className="rounded-full bg-white/[0.06] px-2.5 py-1 text-[10px] text-[#9aa3b2]">#{tag}</span>)}</div>}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          <button type="button" onClick={onAddToPlanner} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-600"><CalendarPlus className="h-3.5 w-3.5" /> Добавить в планер</button>
          <button type="button" onClick={onCycleStatus} className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-[#c3cad8] hover:bg-white/10">Изменить статус</button>
          <button type="button" onClick={onEdit} className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-[#c3cad8] hover:bg-white/10"><Pencil className="h-3.5 w-3.5" /> Редактировать</button>
          <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" /> Удалить</button>
        </div>
      </section>
    </div>
  );
}

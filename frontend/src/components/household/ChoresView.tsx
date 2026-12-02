import React, { useEffect, useState } from 'react';
import { CalendarPlus, Check, Clock3, Pencil, Plus, Repeat2, Trash2, X } from 'lucide-react';
import { householdApi } from '../../householdApi';
import { CHORE_DUE_COLORS, CHORE_DUE_LABELS, HouseholdChore } from '../../householdTypes';
import { ChoreModal } from './ChoreModal';
import { makeHouseholdChoreRef } from '../../crossLinks';
import { addPlannerTask, localDayKey } from '../../plannerStore';

export function ChoresView({ notify, requestedChore, onRequestConsumed }: {
  notify: (m: string) => void;
  requestedChore?: { choreId: string; seq: number } | null;
  onRequestConsumed?: () => void;
}) {
  const [chores, setChores] = useState<HouseholdChore[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<HouseholdChore | null>(null);
  const [selected, setSelected] = useState<HouseholdChore | null>(null);

  const load = async () => {
    const result = await householdApi.listChores();
    setChores(result.chores);
    return result.chores;
  };
  useEffect(() => { void load(); }, []);

  useEffect(() => {
    if (!requestedChore) return;
    let cancelled = false;
    householdApi.listChores().then((result) => {
      if (cancelled) return;
      setChores(result.chores);
      const chore = result.chores.find((item) => item.id === requestedChore.choreId);
      if (chore) setSelected(chore);
      else notify('Дело больше не найдено в разделе «Быт».');
      onRequestConsumed?.();
    }).catch((error) => {
      if (!cancelled) notify(`Не удалось открыть дело: ${error.message || error}`);
      onRequestConsumed?.();
    });
    return () => { cancelled = true; };
  }, [requestedChore?.seq]);

  const markDone = async (chore: HouseholdChore) => {
    await householdApi.markChoreDone(chore.id);
    notify(`«${chore.name}» отмечено выполненным`);
    setSelected(null);
    await load();
  };

  const save = async (payload: Partial<HouseholdChore>) => {
    if (editing?.id) {
      await householdApi.updateChore(editing.id, payload);
      notify('Дело обновлено');
    } else {
      await householdApi.createChore(payload);
      notify('Дело добавлено');
    }
    setEditing(null);
    await load();
  };

  const remove = async (chore: HouseholdChore) => {
    if (!confirm('Удалить это повторяющееся дело?')) return;
    await householdApi.deleteChore(chore.id);
    notify('Удалено');
    setSelected(null);
    await load();
  };

  const addToPlanner = (chore: HouseholdChore) => {
    addPlannerTask({
      title: chore.name,
      notes: [chore.notes, `Повторяется каждые ${chore.recurrence_days} дн.`, `Срок: ${CHORE_DUE_LABELS[chore.due_state].toLowerCase()}.`].filter(Boolean).join('\n'),
      dateKey: localDayKey(),
      time: '',
      area: 'home',
      minutes: null,
      durationUnknown: false,
      important: chore.due_state === 'overdue',
      energy: 'light',
      sourceRef: makeHouseholdChoreRef(chore.id),
      sourceLabel: `Быт · ${chore.name}`,
    });
    setSelected(null);
    notify(`«${chore.name}» добавлено в Планер`);
  };

  const fmtDue = (chore: HouseholdChore) => {
    if (chore.due_state === 'overdue') return `Просрочено на ${Math.abs(chore.days_until_due)} дн.`;
    if (chore.due_state === 'today') return 'Сегодня';
    return `Через ${chore.days_until_due} дн.`;
  };

  const edit = (chore: HouseholdChore) => {
    setSelected(null);
    setEditing(chore);
    setShowModal(true);
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="text-sm text-[#9aa3b2]">Стирка, уборка, готовка — заведи дело один раз, система напомнит, когда пора снова.</div>
        <button type="button" onClick={() => { setEditing(null); setShowModal(true); }} className="lifeos-theme-action flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold shrink-0">
          <Plus className="w-4 h-4" /> Новое дело
        </button>
      </div>

      {chores.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">Пока нет повторяющихся дел. Добавь первое — например, «Стирка» раз в 7 дней.</div>
      ) : (
        <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 content-start">
          {chores.map((chore) => (
            <article key={chore.id} className="lifeos-household-card p-4 rounded-2xl border bg-white/[0.03] group transition hover:bg-white/[0.05]" style={{ borderColor: chore.due_state !== 'upcoming' ? `${CHORE_DUE_COLORS[chore.due_state]}55` : 'rgba(255,255,255,0.1)' }}>
              <div className="flex items-start gap-2">
                <button type="button" onClick={() => setSelected(chore)} className="min-w-0 flex-1 rounded-xl text-left focus-visible:ring-2 focus-visible:ring-emerald-300" aria-label={`Открыть дело: ${chore.name}`}>
                  <div className="mb-2 flex items-start justify-between gap-2">
                    <span className="text-2xl leading-none">{chore.icon}</span>
                    <span data-household-due={chore.due_state} className="text-[10px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap" style={{ color: CHORE_DUE_COLORS[chore.due_state], borderColor: `${CHORE_DUE_COLORS[chore.due_state]}55`, background: `${CHORE_DUE_COLORS[chore.due_state]}1a` }}>
                      {CHORE_DUE_LABELS[chore.due_state]}
                    </span>
                  </div>
                  <h3 className="font-semibold text-sm text-white mb-1 leading-snug">{chore.name}</h3>
                  <div className="text-xs text-[#9aa3b2] mb-2">{fmtDue(chore)} · каждые {chore.recurrence_days} дн.</div>
                  {chore.notes && <div className="text-[11px] text-[#767f91] line-clamp-2">{chore.notes}</div>}
                  <span className="mt-2 block text-[11px] font-semibold text-emerald-300">Открыть детали →</span>
                </button>
                <div className="flex shrink-0 flex-col gap-1">
                  <button type="button" onClick={() => edit(chore)} title="Редактировать дело" aria-label={`Редактировать дело: ${chore.name}`} className="rounded-lg border border-white/10 bg-black/20 p-2 text-[#c3cad8] transition hover:bg-black/35 hover:text-white">
                    <Pencil className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => void remove(chore)} title="Удалить дело" aria-label={`Удалить дело: ${chore.name}`} className="rounded-lg border border-white/10 bg-black/20 p-2 text-[#9aa3b2] transition hover:bg-red-500/20 hover:text-red-300">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/[0.07] pt-3">
                <button type="button" onClick={() => void markDone(chore)} className="lifeos-household-done flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold">
                  <Check className="w-3.5 h-3.5" /> Сделано
                </button>
                <button type="button" onClick={() => addToPlanner(chore)} className="lifeos-household-secondary flex items-center justify-center gap-1.5 rounded-xl border px-2 py-2 text-xs font-semibold">
                  <CalendarPlus className="w-3.5 h-3.5" /> В планер
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {showModal && <ChoreModal initial={editing} onClose={() => { setShowModal(false); setEditing(null); }} onSave={save} />}
      {selected && <ChoreDetailDialog chore={selected} dueLabel={fmtDue(selected)} onClose={() => setSelected(null)} onEdit={() => edit(selected)} onMarkDone={() => void markDone(selected)} onAddToPlanner={() => addToPlanner(selected)} onDelete={() => void remove(selected)} />}
    </div>
  );
}

function ChoreDetailDialog({ chore, dueLabel, onClose, onEdit, onMarkDone, onAddToPlanner, onDelete }: {
  chore: HouseholdChore;
  dueLabel: string;
  onClose: () => void;
  onEdit: () => void;
  onMarkDone: () => void;
  onAddToPlanner: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[75] flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="household-chore-title" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="lifeos-household-dialog w-full max-w-lg rounded-3xl border p-5 shadow-2xl sm:p-6">
        <div className="flex items-start gap-3">
          <span className="text-3xl">{chore.icon}</span>
          <div className="min-w-0 flex-1">
            <div className="text-[10px] font-bold uppercase tracking-[.15em] text-emerald-300">Повторяющееся дело</div>
            <h2 id="household-chore-title" className="mt-1 text-xl font-bold">{chore.name}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть просмотр" className="rounded-xl p-2 text-[#9aa3b2] hover:bg-white/10"><X className="h-4 w-4" /></button>
        </div>
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <DetailTile icon={<Clock3 className="h-4 w-4" />} label="Срок" value={dueLabel} />
          <DetailTile icon={<Repeat2 className="h-4 w-4" />} label="Повтор" value={`Каждые ${chore.recurrence_days} дней`} />
          <DetailTile label="Категория" value={chore.category} />
          <DetailTile label="Следующая дата" value={new Date(chore.next_due_at).toLocaleDateString('ru-RU')} />
        </div>
        {chore.notes && <p className="mt-4 whitespace-pre-wrap rounded-2xl border border-white/10 bg-white/[0.04] p-3 text-sm leading-relaxed text-[#c3cad8]">{chore.notes}</p>}
        <div className="mt-5 flex flex-wrap gap-2 border-t border-white/10 pt-4">
          <button type="button" onClick={onMarkDone} className="lifeos-theme-action inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"><Check className="h-4 w-4" /> Отметить сделанным</button>
          <button type="button" onClick={onAddToPlanner} className="lifeos-household-secondary inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"><CalendarPlus className="h-3.5 w-3.5" /> Добавить в планер</button>
          <button type="button" onClick={onEdit} className="ml-auto inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3.5 py-2 text-xs font-semibold text-[#c3cad8] hover:bg-white/10"><Pencil className="h-3.5 w-3.5" /> Редактировать</button>
          <button type="button" onClick={onDelete} className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/10"><Trash2 className="h-3.5 w-3.5" /> Удалить</button>
        </div>
      </section>
    </div>
  );
}

function DetailTile({ icon, label, value }: { icon?: React.ReactNode; label: string; value: string }) {
  return <div className="rounded-xl border border-white/10 bg-white/[0.04] p-3"><div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-[#8a93a2]">{icon}{label}</div><div className="mt-1.5 text-sm font-semibold text-[#e6e9ef]">{value}</div></div>;
}

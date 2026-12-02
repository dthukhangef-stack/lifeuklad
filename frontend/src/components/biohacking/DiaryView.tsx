import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react';
import { bioApi } from '../../bioApi';
import { BioEntity, BioIntakeLog } from '../../bioTypes';
import { IntakeModal } from './IntakeModal';
import { fmtDateTime } from './shared';

const WEEKDAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
const MONTH_NAMES = [
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь',
];

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function daysInMonthGrid(year: number, month: number): (Date | null)[] {
  const first = new Date(year, month, 1);
  const startOffset = (first.getDay() + 6) % 7; // Monday = 0
  const daysCount = new Date(year, month + 1, 0).getDate();
  const cells: (Date | null)[] = [];
  for (let i = 0; i < startOffset; i++) cells.push(null);
  for (let d = 1; d <= daysCount; d++) cells.push(new Date(year, month, d));
  return cells;
}

export function DiaryView({ entities, notify }: { entities: BioEntity[]; notify: (m: string) => void }) {
  const [cursor, setCursor] = useState(new Date());
  const [days, setDays] = useState<Record<string, BioIntakeLog[]>>({});
  const [selectedDay, setSelectedDay] = useState<string>(new Date().toISOString().slice(0, 10));
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<BioIntakeLog | null>(null);

  const mKey = monthKey(cursor);

  const load = () => {
    bioApi.getCalendar(mKey).then((r) => setDays(r.days));
  };

  useEffect(load, [mKey]);

  const cells = useMemo(() => daysInMonthGrid(cursor.getFullYear(), cursor.getMonth()), [cursor]);
  const todayStr = new Date().toISOString().slice(0, 10);
  const selectedList = days[selectedDay] || [];

  const save = async (payload: Partial<BioIntakeLog>) => {
    if (editing?.id) {
      await bioApi.updateIntake(editing.id, payload);
      notify('Активность обновлена');
    } else {
      await bioApi.createIntake(payload);
      notify('Активность записана в дневник');
    }
    load();
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить запись активности?')) return;
    await bioApi.deleteIntake(id);
    notify('Удалено');
    load();
  };

  return (
    <div className="h-full flex flex-col lg:flex-row gap-5 overflow-hidden">
      <div className="lg:w-[60%] flex flex-col">
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-1.5">
            <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))} className="p-1.5 rounded-lg hover:bg-white/10 text-[#9aa3b2]">
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="font-semibold text-white min-w-[160px] text-center">
              {MONTH_NAMES[cursor.getMonth()]} {cursor.getFullYear()}
            </div>
            <button onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))} className="p-1.5 rounded-lg hover:bg-white/10 text-[#9aa3b2]">
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <button
            onClick={() => {
              setEditing(null);
              setShowModal(true);
            }}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110"
          >
            <Plus className="w-4 h-4" /> Записать активность
          </button>
        </div>
        <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-[#767f91] mb-1">
          {WEEKDAYS.map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1 flex-1 auto-rows-fr">
          {cells.map((d, idx) => {
            if (!d) return <div key={idx} />;
            const key = d.toISOString().slice(0, 10);
            const items = days[key] || [];
            const isToday = key === todayStr;
            const isSelected = key === selectedDay;
            return (
              <button
                key={idx}
                onClick={() => setSelectedDay(key)}
                className={`rounded-xl p-1.5 text-left border transition min-h-[64px] flex flex-col ${
                  isSelected ? 'border-[#6fae8f]/60 bg-[#6fae8f]/10' : 'border-white/10 bg-white/[0.02] hover:bg-white/[0.05]'
                }`}
              >
                <span className={`text-[11px] ${isToday ? 'font-bold text-[#9ad1c9]' : 'text-[#9aa3b2]'}`}>{d.getDate()}</span>
                <div className="flex flex-wrap gap-0.5 mt-1">
                  {items.slice(0, 4).map((it) => (
                    <span key={it.id} title={it.display_name} className="text-[12px] leading-none">
                      {it.entity_icon || '💊'}
                    </span>
                  ))}
                  {items.length > 4 && <span className="text-[9px] text-[#767f91]">+{items.length - 4}</span>}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="lg:w-[40%] flex flex-col min-h-0">
        <div className="font-semibold text-white mb-3">
          {new Date(selectedDay).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' })}
        </div>
        <div className="flex-1 overflow-y-auto space-y-2">
          {selectedList.length === 0 && <div className="text-sm text-[#6b7383]">В этот день активностей не зафиксировано.</div>}
          {selectedList.map((item) => (
            <div key={item.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-sm text-white flex items-center gap-1.5">
                    <span>{item.entity_icon || '💊'}</span>
                    {item.display_name || item.substance_name || 'Увлечение'}
                  </div>
                  <div className="text-xs text-[#9aa3b2] mt-0.5">
                    {item.dose ?? '—'} {item.unit} · {item.route} · {fmtDateTime(item.taken_at)}
                  </div>
                  {(item.mood_before || item.mood_after) && (
                    <div className="text-[11px] text-[#767f91] mt-1">
                      Самочувствие: {item.mood_before ?? '?'} → {item.mood_after ?? '?'}
                    </div>
                  )}
                  {item.effects.length > 0 && <div className="text-[11px] text-[#9ad1c9] mt-1">{item.effects.join(', ')}</div>}
                  {item.notes && <div className="text-xs text-[#c3cad8] mt-1.5">{item.notes}</div>}
                </div>
                <div className="flex gap-1 shrink-0">
                  <button
                    onClick={() => {
                      setEditing(item);
                      setShowModal(true);
                    }}
                    className="text-[11px] text-[#9ad1c9] hover:underline"
                  >
                    изм.
                  </button>
                  <button onClick={() => remove(item.id)} className="p-1 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {showModal && (
        <IntakeModal
          initial={editing || undefined}
          entities={entities}
          defaultDate={!editing ? `${selectedDay}T09:00:00` : undefined}
          onClose={() => setShowModal(false)}
          onSave={save}
        />
      )}
    </div>
  );
}

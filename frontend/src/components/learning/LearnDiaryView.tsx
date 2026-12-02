import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnDiaryEntry } from '../../learningTypes';
import { Field, inputCls, Modal } from '../biohacking/shared';

const MOODS = [
  { v: 1, e: '😩' }, { v: 2, e: '😕' }, { v: 3, e: '😐' }, { v: 4, e: '🙂' }, { v: 5, e: '😄' },
];

function todayStr() {
  return new Date().toISOString().slice(0, 10);
}

export function LearnDiaryView({ topicId, notify }: { topicId: string; notify: (m: string) => void }) {
  const [diary, setDiary] = useState<LearnDiaryEntry[]>([]);
  const [showModal, setShowModal] = useState(false);

  const load = () => {
    learningApi.listDiary({ topic_id: topicId }).then((r) => setDiary(r.diary));
  };
  useEffect(load, [topicId]);

  const totalMinutes = diary.reduce((s, d) => s + d.duration_min, 0);

  const remove = async (id: string) => {
    if (!confirm('Удалить запись дневника?')) return;
    await learningApi.deleteDiaryEntry(id);
    notify('Удалено');
    load();
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="text-sm text-[#9aa3b2]">
          Всего времени на эту тему: <b className="text-white">{Math.floor(totalMinutes / 60)} ч {totalMinutes % 60} мин</b> за {diary.length} занятий
        </div>
        <button
          onClick={() => setShowModal(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#9ad1c9] text-[#06110c] hover:brightness-110"
        >
          <Plus className="w-4 h-4" /> Запись в дневник
        </button>
      </div>

      {diary.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">
          Фиксируй каждое занятие: сколько времени потратил, что прошёл, какие мысли появились.
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-2">
          {diary.map((d) => (
            <div key={d.id} className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 group relative">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-sm text-white flex items-center gap-2">
                    {new Date(d.date_str).toLocaleDateString('ru-RU', { day: '2-digit', month: 'long', year: 'numeric' })}
                    {d.mood != null && <span>{MOODS.find((m) => m.v === d.mood)?.e}</span>}
                    <span className="text-xs text-[#9ad1c9]">· {d.duration_min} мин</span>
                  </div>
                  {d.covered && <div className="text-xs text-[#c3cad8] mt-1"><b className="text-[#9aa3b2]">Пройдено:</b> {d.covered}</div>}
                  {d.reflection && <div className="text-xs text-[#c3cad8] mt-1 whitespace-pre-wrap">{d.reflection}</div>}
                </div>
                <button onClick={() => remove(d.id)} className="p-1 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 opacity-0 group-hover:opacity-100 transition shrink-0">
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && (
        <DiaryModal
          onClose={() => setShowModal(false)}
          onSave={async (payload) => {
            await learningApi.createDiaryEntry({ topic_id: topicId, ...payload });
            notify('Занятие записано в дневник');
            load();
          }}
        />
      )}
    </div>
  );
}

function DiaryModal({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (payload: Partial<LearnDiaryEntry>) => Promise<void>;
}) {
  const [dateStr, setDateStr] = useState(todayStr());
  const [duration, setDuration] = useState(30);
  const [covered, setCovered] = useState('');
  const [reflection, setReflection] = useState('');
  const [mood, setMood] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setSaving(true);
    try {
      await onSave({ date_str: dateStr, duration_min: duration, covered, reflection, mood });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Запись в дневник обучения" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Дата">
          <input type="date" className={inputCls} value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
        </Field>
        <Field label="Время (минут)">
          <input type="number" min={1} className={inputCls} value={duration} onChange={(e) => setDuration(Math.max(1, Number(e.target.value) || 0))} />
        </Field>
      </div>
      <Field label="Что пройдено">
        <input className={inputCls} value={covered} onChange={(e) => setCovered(e.target.value)} placeholder="Урок 3: обратное распространение ошибки" />
      </Field>
      <Field label="Рефлексия / мысли">
        <textarea rows={3} className={inputCls} value={reflection} onChange={(e) => setReflection(e.target.value)} placeholder="Что было сложно, что понял, что повторить…" />
      </Field>
      <Field label="Настроение">
        <div className="flex gap-1.5">
          {MOODS.map((m) => (
            <button key={m.v} type="button" onClick={() => setMood(m.v === mood ? null : m.v)} className={`w-9 h-9 rounded-xl text-lg flex items-center justify-center border ${mood === m.v ? 'border-white/60 bg-white/10' : 'border-white/10 hover:bg-white/5'}`}>
              {m.e}
            </button>
          ))}
        </div>
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]">Отмена</button>
        <button disabled={saving} onClick={submit} className="px-5 py-2 rounded-xl bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] font-semibold text-sm">
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}

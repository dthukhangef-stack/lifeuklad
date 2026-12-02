import React, { useState } from 'react';
import { CHORE_CATEGORY_PRESETS, HouseholdChore } from '../../householdTypes';
import { Field, Modal, inputCls } from '../biohacking/shared';

const ICONS = ['🧹', '🧺', '🍳', '🪴', '🧽', '🛏️', '🗑️', '🧴'];
const COLORS = ['#9ad1c9', '#7691c9', '#c99a7e', '#c97e9a', '#a8c97e', '#8f7ec9', '#e0b65c'];

export function ChoreModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: HouseholdChore | null;
  onClose: () => void;
  onSave: (payload: Partial<HouseholdChore>) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [category, setCategory] = useState(initial?.category || CHORE_CATEGORY_PRESETS[0].id);
  const [icon, setIcon] = useState(initial?.icon || '🧹');
  const [color, setColor] = useState(initial?.color || COLORS[0]);
  const [recurrenceDays, setRecurrenceDays] = useState(initial?.recurrence_days || 7);
  const [notes, setNotes] = useState(initial?.notes || '');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({ name: name.trim(), category, icon, color, recurrence_days: recurrenceDays, notes });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial ? 'Редактировать дело' : 'Новое повторяющееся дело'} onClose={onClose}>
      <Field label="Название">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: Постирать бельё" autoFocus />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Категория">
          <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
            {CHORE_CATEGORY_PRESETS.map((c) => (
              <option key={c.id} value={c.id}>{c.icon} {c.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Повторять раз в (дней)">
          <input type="number" min={1} className={inputCls} value={recurrenceDays} onChange={(e) => setRecurrenceDays(Math.max(1, Number(e.target.value) || 1))} />
        </Field>
      </div>
      <Field label="Иконка">
        <div className="flex flex-wrap gap-1.5">
          {ICONS.map((ic) => (
            <button key={ic} type="button" onClick={() => setIcon(ic)} className={`w-8 h-8 rounded-lg flex items-center justify-center text-base border ${icon === ic ? 'border-white/60 bg-white/10' : 'border-white/10 hover:bg-white/5'}`}>
              {ic}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Цвет">
        <div className="flex flex-wrap gap-1.5">
          {COLORS.map((c) => (
            <button key={c} type="button" onClick={() => setColor(c)} className="w-7 h-7 rounded-full border-2" style={{ background: c, borderColor: color === c ? '#fff' : 'transparent' }} />
          ))}
        </div>
      </Field>
      <Field label="Заметка (необязательно)">
        <textarea rows={2} className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Например: тёмное бельё отдельно" />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]">Отмена</button>
        <button disabled={saving || !name.trim()} onClick={submit} className="px-5 py-2 rounded-xl bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] font-semibold text-sm">
          {saving ? 'Сохранение…' : initial ? 'Сохранить' : 'Создать'}
        </button>
      </div>
    </Modal>
  );
}

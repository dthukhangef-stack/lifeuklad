import React, { useEffect, useState } from 'react';
import { FinBill } from '../../financeTypes';
import { financeApi } from '../../financeApi';
import { Field, Modal, inputCls } from '../biohacking/shared';

export function BillModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: FinBill | null;
  onClose: () => void;
  onSave: (payload: Partial<FinBill>) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [category, setCategory] = useState(initial?.category || '');
  const [amount, setAmount] = useState(initial?.amount || 0);
  const [isRecurring, setIsRecurring] = useState(initial?.is_recurring !== false);
  const [dueDay, setDueDay] = useState(initial?.due_day || 1);
  const [oneOffDate, setOneOffDate] = useState(initial?.one_off_date || new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState(initial?.notes || '');
  const [categories, setCategories] = useState<{ id: string; label: string; icon: string }[]>([]);
  const [customCategory, setCustomCategory] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    financeApi.getMeta().then((r) => {
      setCategories(r.default_categories);
      if (!category) setCategory(r.default_categories[0]?.id || 'другое');
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = async () => {
    if (!name.trim() || amount <= 0) return;
    setSaving(true);
    try {
      await onSave({
        name: name.trim(),
        category,
        amount,
        is_recurring: isRecurring,
        due_day: dueDay,
        one_off_date: isRecurring ? null : oneOffDate,
        notes,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial ? 'Редактировать платёж' : 'Новый платёж'} onClose={onClose}>
      <Field label="Название">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: Аренда квартиры" autoFocus />
      </Field>
      <Field label="Категория">
        {!customCategory ? (
          <select
            className={inputCls}
            value={category}
            onChange={(e) => {
              if (e.target.value === '__custom__') { setCustomCategory(true); setCategory(''); }
              else setCategory(e.target.value);
            }}
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>{c.icon} {c.label}</option>
            ))}
            <option value="__custom__">+ своя категория…</option>
          </select>
        ) : (
          <input className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Название категории" autoFocus />
        )}
      </Field>
      <Field label="Сумма, ₽">
        <input type="number" min={0} className={inputCls} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} />
      </Field>
      <Field label="Тип">
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setIsRecurring(true)} className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${isRecurring ? 'bg-white/10 border-white/30 text-white' : 'border-white/10 text-[#9aa3b2]'}`}>Регулярный (ежемесячно)</button>
          <button type="button" onClick={() => setIsRecurring(false)} className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${!isRecurring ? 'bg-white/10 border-white/30 text-white' : 'border-white/10 text-[#9aa3b2]'}`}>Разовый</button>
        </div>
      </Field>
      {isRecurring ? (
        <Field label="День месяца">
          <input type="number" min={1} max={31} className={inputCls} value={dueDay} onChange={(e) => setDueDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))} />
        </Field>
      ) : (
        <Field label="Дата платежа">
          <input type="date" className={inputCls} value={oneOffDate} onChange={(e) => setOneOffDate(e.target.value)} />
        </Field>
      )}
      <Field label="Заметка (необязательно)">
        <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]">Отмена</button>
        <button disabled={saving || !name.trim() || amount <= 0} onClick={submit} className="px-5 py-2 rounded-xl bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] font-semibold text-sm">
          {saving ? 'Сохранение…' : initial ? 'Сохранить' : 'Создать'}
        </button>
      </div>
    </Modal>
  );
}

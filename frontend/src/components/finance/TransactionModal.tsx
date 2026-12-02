import React, { useEffect, useState } from 'react';
import { FinTransaction, FinTxType } from '../../financeTypes';
import { financeApi } from '../../financeApi';
import { Field, Modal, inputCls } from '../biohacking/shared';

export function TransactionModal({
  defaultType,
  onClose,
  onSave,
}: {
  defaultType?: FinTxType;
  onClose: () => void;
  onSave: (payload: Partial<FinTransaction>) => Promise<void>;
}) {
  const [type, setType] = useState<FinTxType>(defaultType || 'expense');
  const [category, setCategory] = useState('');
  const [amount, setAmount] = useState(0);
  const [dateStr, setDateStr] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [categories, setCategories] = useState<{ id: string; label: string; icon: string }[]>([]);
  const [customCategory, setCustomCategory] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    financeApi.getMeta().then((r) => {
      setCategories(r.default_categories);
    });
  }, []);

  useEffect(() => {
    if (type === 'income' && !category) setCategory('зарплата');
    if (type === 'expense' && !category) setCategory(categories[0]?.id || 'другое');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [type, categories]);

  const submit = async () => {
    if (amount <= 0) return;
    setSaving(true);
    try {
      await onSave({ type, category: category || 'другое', amount, date_str: dateStr, note });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title="Новая операция" onClose={onClose}>
      <Field label="Тип">
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setType('income')} className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${type === 'income' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'border-white/10 text-[#9aa3b2]'}`}>Доход</button>
          <button type="button" onClick={() => setType('expense')} className={`flex-1 py-2 rounded-xl text-xs font-semibold border ${type === 'expense' ? 'bg-red-500/20 border-red-500/40 text-red-300' : 'border-white/10 text-[#9aa3b2]'}`}>Расход</button>
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Сумма, ₽">
          <input type="number" min={0} className={inputCls} value={amount} onChange={(e) => setAmount(Math.max(0, Number(e.target.value) || 0))} autoFocus />
        </Field>
        <Field label="Дата">
          <input type="date" className={inputCls} value={dateStr} onChange={(e) => setDateStr(e.target.value)} />
        </Field>
      </div>
      <Field label="Категория">
        {type === 'expense' && !customCategory ? (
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
          <input className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)} placeholder={type === 'income' ? 'Например: зарплата' : 'Своя категория'} />
        )}
      </Field>
      <Field label="Заметка">
        <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Необязательно" />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]">Отмена</button>
        <button disabled={saving || amount <= 0} onClick={submit} className="px-5 py-2 rounded-xl bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] font-semibold text-sm">
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}

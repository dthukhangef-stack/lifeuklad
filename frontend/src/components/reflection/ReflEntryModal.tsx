import React, { useState } from 'react';
import { BioEntity } from '../../bioTypes';
import { ReflCategory, ReflEntry, ReflMeta, ReflStatus } from '../../reflectionTypes';
import { Modal, Field, inputCls, EntityMultiPicker } from '../biohacking/shared';

export function ReflEntryModal({
  initial,
  defaultCategory,
  meta,
  entities,
  onClose,
  onSave,
}: {
  initial?: Partial<ReflEntry>;
  defaultCategory?: ReflCategory;
  meta: ReflMeta;
  entities: BioEntity[];
  onClose: () => void;
  onSave: (payload: Partial<ReflEntry>) => Promise<void>;
}) {
  const [category, setCategory] = useState<ReflCategory>(initial?.category || defaultCategory || 'note');
  const [title, setTitle] = useState(initial?.title || '');
  const [content, setContent] = useState(initial?.content || '');
  const [status, setStatus] = useState<ReflStatus>(initial?.status || '');
  const [entityIds, setEntityIds] = useState<string[]>(initial?.linked_entity_ids || []);
  const [pinned, setPinned] = useState(!!initial?.pinned);
  const [saving, setSaving] = useState(false);

  const statusOptions = (meta.statuses_by_category[category] || ['']).filter((s) => s !== '');

  const changeCategory = (c: ReflCategory) => {
    setCategory(c);
    const allowed = meta.statuses_by_category[c] || [''];
    if (!allowed.includes(status)) setStatus('');
  };

  const submit = async () => {
    if (!content.trim() && !title.trim()) return;
    setSaving(true);
    try {
      await onSave({ category, title, content, status, linked_entity_ids: entityIds, pinned });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial?.id ? 'Редактировать запись' : 'Новая запись'} onClose={onClose} wide>
      <Field label="Категория">
        <div className="flex flex-wrap gap-1.5">
          {meta.categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => changeCategory(c.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 ${
                category === c.id ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
              }`}
            >
              <span>{c.icon}</span>
              {c.label}
            </button>
          ))}
        </div>
      </Field>

      <Field label="Заголовок (необязательно)">
        <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Короткое название" autoFocus />
      </Field>

      <Field label="Текст">
        <textarea
          className={`${inputCls} min-h-[140px]`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={
            category === 'totest'
              ? 'Что именно хочешь проверить и как поймёшь, что сработало…'
              : category === 'plan'
              ? 'Что нужно сделать…'
              : 'Текст мысли, идеи, заметки или инсайта…'
          }
        />
      </Field>

      {statusOptions.length > 0 && (
        <Field label="Статус">
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => setStatus('')}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                status === '' ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
              }`}
            >
              Без статуса
            </button>
            {statusOptions.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatus(s)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                  status === s ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
                }`}
              >
                {meta.status_labels[s] || s}
              </button>
            ))}
          </div>
        </Field>
      )}

      <Field label="Привязать к теме / увлечению из Интересов (необязательно)">
        <EntityMultiPicker entities={entities} selected={entityIds} onChange={setEntityIds} />
      </Field>

      <label className="flex items-center gap-2 text-sm text-[#c3cad8] mb-2 cursor-pointer select-none">
        <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="accent-[#b58cda]" />
        Закрепить вверху
      </label>

      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-[#9aa3b2] hover:text-white">
          Отмена
        </button>
        <button
          onClick={submit}
          disabled={saving}
          className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#b58cda] text-[#140c1d] hover:brightness-110 disabled:opacity-50"
        >
          {saving ? 'Сохраняю…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}

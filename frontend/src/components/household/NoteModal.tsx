import React, { useState } from 'react';
import { HouseholdNote, HouseholdNoteStatus, NOTE_CATEGORY_PRESETS, NOTE_STATUS_LABELS } from '../../householdTypes';
import { Field, Modal, TagInput, inputCls } from '../biohacking/shared';

export function NoteModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: HouseholdNote | null;
  onClose: () => void;
  onSave: (payload: Partial<HouseholdNote>) => Promise<void>;
}) {
  const [title, setTitle] = useState(initial?.title || '');
  const [content, setContent] = useState(initial?.content || '');
  const [category, setCategory] = useState(initial?.category || NOTE_CATEGORY_PRESETS[0].id);
  const [status, setStatus] = useState<HouseholdNoteStatus>(initial?.status || 'idea');
  const [tags, setTags] = useState<string[]>(initial?.tags || []);
  const [pinned, setPinned] = useState(initial?.pinned || false);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!content.trim() && !title.trim()) return;
    setSaving(true);
    try {
      await onSave({ title, content, category, status, tags, pinned });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial ? 'Редактировать идею' : 'Новая идея/план по комнате'} onClose={onClose}>
      <Field label="Заголовок">
        <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Например: Купить гирлянду" autoFocus />
      </Field>
      <Field label="Описание">
        <textarea rows={4} className={inputCls} value={content} onChange={(e) => setContent(e.target.value)} placeholder="Мысль, план, ссылка на вдохновение…" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Категория">
          <select className={inputCls} value={category} onChange={(e) => setCategory(e.target.value)}>
            {NOTE_CATEGORY_PRESETS.map((c) => (
              <option key={c.id} value={c.id}>{c.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Статус">
          <select className={inputCls} value={status} onChange={(e) => setStatus(e.target.value as HouseholdNoteStatus)}>
            {Object.entries(NOTE_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Теги">
        <TagInput value={tags} onChange={setTags} />
      </Field>
      <label className="flex items-center gap-2 text-xs text-[#c3cad8] mb-3.5 cursor-pointer select-none">
        <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} />
        Закрепить наверху
      </label>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]">Отмена</button>
        <button disabled={saving} onClick={submit} className="px-5 py-2 rounded-xl bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] font-semibold text-sm">
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}

import React, { useState } from 'react';
import { LearnConcept } from '../../learningTypes';
import { Field, Modal, TagInput, inputCls } from '../biohacking/shared';

const ICONS = ['🔹', '🧩', '🔑', '💡', '⚡', '🧠', '📎', '🌱'];
const COLORS = ['#9ad1c9', '#7691c9', '#c99a7e', '#c97e9a', '#a8c97e', '#8f7ec9', '#e0b65c', '#d8706a'];

export function ConceptModal({
  initial,
  topicId,
  onClose,
  onSave,
}: {
  initial?: LearnConcept | null;
  topicId: string;
  onClose: () => void;
  onSave: (payload: Partial<LearnConcept> & { topic_id: string }) => Promise<void>;
}) {
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [color, setColor] = useState(initial?.color || COLORS[Math.floor(Math.random() * COLORS.length)]);
  const [icon, setIcon] = useState(initial?.icon || ICONS[Math.floor(Math.random() * ICONS.length)]);
  const [tags, setTags] = useState<string[]>(initial?.tags || []);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({ topic_id: topicId, name: name.trim(), description, color, icon, tags });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial ? 'Редактировать понятие' : 'Новое понятие'} onClose={onClose}>
      <Field label="Название">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Например: Градиентный спуск" autoFocus />
      </Field>
      <Field label="Описание">
        <textarea rows={2} className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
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
      </div>
      <Field label="Теги">
        <TagInput value={tags} onChange={setTags} />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]">Отмена</button>
        <button disabled={saving || !name.trim()} onClick={submit} className="px-5 py-2 rounded-xl bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] font-semibold text-sm">
          {saving ? 'Сохранение…' : initial ? 'Сохранить' : 'Создать понятие'}
        </button>
      </div>
    </Modal>
  );
}

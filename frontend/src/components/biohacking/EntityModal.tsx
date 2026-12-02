import React, { useState } from 'react';
import { BioEntity, BioEntityKind, ENTITY_KIND_LABELS } from '../../bioTypes';
import { Field, Modal, TagInput, inputCls } from './shared';

const KIND_OPTIONS: BioEntityKind[] = ['substance', 'topic', 'protocol', 'symptom', 'goal'];
const ICON_PRESETS = ['🎨', '📷', '♟️', '🌱', '🎸', '📚', '🏕️', '🍳', '✈️', '🧩', '🎯', '📈', '🛠️', '⭐'];
const COLOR_PRESETS = ['#9ad1c9', '#7691c9', '#c99a7e', '#c97e9a', '#a8c97e', '#c9b87e', '#8f7ec9', '#6fae8f'];

export function EntityModal({
  initial,
  onClose,
  onSave,
}: {
  initial?: Partial<BioEntity>;
  onClose: () => void;
  onSave: (payload: Partial<BioEntity>) => Promise<void>;
}) {
  const [kind, setKind] = useState<BioEntityKind>(initial?.kind || 'substance');
  const [name, setName] = useState(initial?.name || '');
  const [description, setDescription] = useState(initial?.description || '');
  const [icon, setIcon] = useState(initial?.icon || '🎨');
  const [color, setColor] = useState(initial?.color || '#9ad1c9');
  const [defaultUnit, setDefaultUnit] = useState(initial?.default_unit || 'мг');
  const [defaultDose, setDefaultDose] = useState<string>(initial?.default_dose?.toString() || '');
  const [aliases, setAliases] = useState<string[]>(initial?.aliases || []);
  const [tags, setTags] = useState<string[]>(initial?.tags || []);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!name.trim()) return;
    setSaving(true);
    try {
      await onSave({
        kind,
        name: name.trim(),
        description,
        icon,
        color,
        default_unit: defaultUnit,
        default_dose: defaultDose ? parseFloat(defaultDose) : null,
        aliases,
        tags,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial?.id ? 'Редактировать сущность' : 'Новая тема / увлечение'} onClose={onClose}>
      <Field label="Тип">
        <div className="flex flex-wrap gap-1.5">
          {KIND_OPTIONS.map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => setKind(k)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
                kind === k ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
              }`}
            >
              {ENTITY_KIND_LABELS[k]}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Название">
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Напр. Фотография, Шахматы, Садоводство…" autoFocus />
      </Field>
      <Field label="Описание">
        <textarea className={`${inputCls} min-h-[80px]`} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Короткая суть: что это, зачем, на что влияет…" />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Иконка">
          <div className="flex flex-wrap gap-1">
            {ICON_PRESETS.map((i) => (
              <button
                key={i}
                type="button"
                onClick={() => setIcon(i)}
                className={`w-8 h-8 rounded-lg text-base flex items-center justify-center border ${icon === i ? 'border-white/40 bg-white/10' : 'border-white/10 hover:bg-white/5'}`}
              >
                {i}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Цвет">
          <div className="flex flex-wrap gap-1.5">
            {COLOR_PRESETS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setColor(c)}
                className="w-7 h-7 rounded-full border-2"
                style={{ background: c, borderColor: color === c ? '#fff' : 'transparent' }}
              />
            ))}
          </div>
        </Field>
      </div>
      {kind === 'substance' && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Единица измерения">
            <input className={inputCls} value={defaultUnit} onChange={(e) => setDefaultUnit(e.target.value)} placeholder="мин / часы / страницы" />
          </Field>
          <Field label="Значение по умолчанию">
            <input className={inputCls} type="number" value={defaultDose} onChange={(e) => setDefaultDose(e.target.value)} placeholder="60" />
          </Field>
        </div>
      )}
      <Field label="Синонимы / альтернативные названия">
        <TagInput value={aliases} onChange={setAliases} placeholder="Напр. фотодело, съёмка…" />
      </Field>
      <Field label="Теги">
        <TagInput value={tags} onChange={setTags} placeholder="творчество, спорт, саморазвитие…" />
      </Field>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-[#9aa3b2] hover:text-white">
          Отмена
        </button>
        <button
          onClick={submit}
          disabled={saving || !name.trim()}
          className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110 disabled:opacity-50"
        >
          {saving ? 'Сохраняю…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}

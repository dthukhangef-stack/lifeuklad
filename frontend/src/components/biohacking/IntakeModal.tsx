import React, { useState } from 'react';
import { BioEntity, BioIntakeLog } from '../../bioTypes';
import { Field, Modal, TagInput, inputCls } from './shared';

const ROUTES = ['практика', 'чтение/просмотр', 'мероприятие', 'общение', 'другое'];

function toLocalInputValue(iso?: string | null): string {
  const d = iso ? new Date(iso) : new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function IntakeModal({
  initial,
  entities,
  defaultDate,
  onClose,
  onSave,
}: {
  initial?: Partial<BioIntakeLog>;
  entities: BioEntity[];
  defaultDate?: string;
  onClose: () => void;
  onSave: (payload: Partial<BioIntakeLog>) => Promise<void>;
}) {
  const substances = entities.filter((e) => e.kind === 'substance');
  const [entityId, setEntityId] = useState<string>(initial?.entity_id || '');
  const [substanceName, setSubstanceName] = useState(initial?.substance_name || '');
  const [dose, setDose] = useState(initial?.dose?.toString() || '');
  const [unit, setUnit] = useState(initial?.unit || '');
  const [takenAt, setTakenAt] = useState(toLocalInputValue(initial?.taken_at || defaultDate));
  const [route, setRoute] = useState(initial?.route || 'практика');
  const [moodBefore, setMoodBefore] = useState<string>(initial?.mood_before?.toString() || '');
  const [moodAfter, setMoodAfter] = useState<string>(initial?.mood_after?.toString() || '');
  const [effects, setEffects] = useState<string[]>(initial?.effects || []);
  const [sideEffects, setSideEffects] = useState(initial?.side_effects || '');
  const [notes, setNotes] = useState(initial?.notes || '');
  const [saving, setSaving] = useState(false);

  const pickEntity = (id: string) => {
    setEntityId(id);
    const ent = substances.find((s) => s.id === id);
    if (ent) {
      setSubstanceName(ent.name);
      if (!unit) setUnit(ent.default_unit);
      if (!dose && ent.default_dose) setDose(String(ent.default_dose));
    }
  };

  const submit = async () => {
    if (!substanceName.trim() && !entityId) return;
    setSaving(true);
    try {
      await onSave({
        entity_id: entityId || null,
        substance_name: substanceName,
        dose: dose ? parseFloat(dose) : null,
        unit,
        taken_at: new Date(takenAt).toISOString(),
        route,
        mood_before: moodBefore ? parseInt(moodBefore, 10) : null,
        mood_after: moodAfter ? parseInt(moodAfter, 10) : null,
        effects,
        side_effects: sideEffects,
        notes,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial?.id ? 'Редактировать активность' : 'Новая активность'} onClose={onClose}>
      <Field label="Тема / увлечение">
        <select
          className={inputCls}
          value={entityId}
          onChange={(e) => pickEntity(e.target.value)}
        >
          <option value="">— выбрать из списка / вписать вручную ниже —</option>
          {substances.map((s) => (
            <option key={s.id} value={s.id}>
              {s.icon} {s.name}
            </option>
          ))}
        </select>
      </Field>
      {!entityId && (
        <Field label="Название (вручную)">
          <input className={inputCls} value={substanceName} onChange={(e) => setSubstanceName(e.target.value)} placeholder="Если нет в списке тем/увлечений" />
        </Field>
      )}
      <div className="grid grid-cols-3 gap-3">
        <Field label="Длительность">
          <input className={inputCls} type="number" value={dose} onChange={(e) => setDose(e.target.value)} placeholder="60" />
        </Field>
        <Field label="Ед.">
          <input className={inputCls} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="мин" />
        </Field>
        <Field label="Формат">
          <select className={inputCls} value={route} onChange={(e) => setRoute(e.target.value)}>
            {ROUTES.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <Field label="Дата и время">
        <input className={inputCls} type="datetime-local" value={takenAt} onChange={(e) => setTakenAt(e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Настроение до (1-10)">
          <input className={inputCls} type="number" min={1} max={10} value={moodBefore} onChange={(e) => setMoodBefore(e.target.value)} />
        </Field>
        <Field label="После (1-10)">
          <input className={inputCls} type="number" min={1} max={10} value={moodAfter} onChange={(e) => setMoodAfter(e.target.value)} />
        </Field>
      </div>
      <Field label="Что дало">
        <TagInput value={effects} onChange={setEffects} placeholder="вдохновение, расслабление, фокус…" />
      </Field>
      <Field label="Трудности">
        <input className={inputCls} value={sideEffects} onChange={(e) => setSideEffects(e.target.value)} placeholder="если были" />
      </Field>
      <Field label="Заметка">
        <textarea className={`${inputCls} min-h-[70px]`} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Контекст, детали, наблюдения…" />
      </Field>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-[#9aa3b2] hover:text-white">
          Отмена
        </button>
        <button
          onClick={submit}
          disabled={saving}
          className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110 disabled:opacity-50"
        >
          {saving ? 'Сохраняю…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}

import React, { useState } from 'react';
import { BioEntity, BioEntry, BioEntryType, ENTRY_TYPE_ICONS, ENTRY_TYPE_LABELS } from '../../bioTypes';
import { EntityMultiPicker, Field, Modal, TagInput, inputCls } from './shared';

const TYPE_OPTIONS: BioEntryType[] = ['ai_answer', 'material', 'link', 'video', 'report', 'note', 'fact'];

export function EntryModal({
  initial,
  entities,
  defaultEntityIds,
  onClose,
  onSave,
}: {
  initial?: Partial<BioEntry>;
  entities: BioEntity[];
  defaultEntityIds?: string[];
  onClose: () => void;
  onSave: (payload: Partial<BioEntry> & { entity_ids: string[] }) => Promise<void>;
}) {
  const [type, setType] = useState<BioEntryType>(initial?.type || 'ai_answer');
  const [title, setTitle] = useState(initial?.title || '');
  const [content, setContent] = useState(initial?.content || '');
  const [sourceUrl, setSourceUrl] = useState(initial?.source_url || '');
  const [sourceName, setSourceName] = useState(initial?.source_name || '');
  const [tags, setTags] = useState<string[]>(initial?.tags || []);
  const [pinned, setPinned] = useState(!!initial?.pinned);
  const [entityIds, setEntityIds] = useState<string[]>(initial?.entity_ids || defaultEntityIds || []);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!content.trim() && !title.trim() && !sourceUrl.trim()) return;
    setSaving(true);
    try {
      await onSave({ type, title, content, source_url: sourceUrl, source_name: sourceName, tags, pinned, entity_ids: entityIds });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial?.id ? 'Редактировать запись' : 'Новая запись в базу знаний'} onClose={onClose} wide>
      <Field label="Тип записи">
        <div className="flex flex-wrap gap-1.5">
          {TYPE_OPTIONS.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition flex items-center gap-1.5 ${
                type === t ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
              }`}
            >
              <span>{ENTRY_TYPE_ICONS[t]}</span>
              {ENTRY_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Заголовок">
        <input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Короткое название записи" autoFocus />
      </Field>
      <Field label={type === 'ai_answer' ? 'Вопрос и ответ ИИ (markdown)' : 'Содержимое / заметка (markdown)'}>
        <textarea
          className={`${inputCls} min-h-[160px] font-mono text-[13px] leading-relaxed`}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          placeholder={
            type === 'ai_answer'
              ? 'Вопрос: …\n\nОтвет: …'
              : type === 'report'
              ? 'Структурированный отчёт / сводка исследования…'
              : 'Текст заметки / описание материала…'
          }
        />
      </Field>
      {(type === 'link' || type === 'video' || type === 'material') && (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ссылка">
            <input className={inputCls} value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="https://…" />
          </Field>
          <Field label="Источник">
            <input className={inputCls} value={sourceName} onChange={(e) => setSourceName(e.target.value)} placeholder="Автор / канал / сайт" />
          </Field>
        </div>
      )}
      {type === 'ai_answer' && (
        <Field label="Источник (необязательно)">
          <input className={inputCls} value={sourceName} onChange={(e) => setSourceName(e.target.value)} placeholder="Напр. ChatGPT, Claude, Perplexity…" />
        </Field>
      )}
      <Field label="Привязать темы / увлечения">
        <EntityMultiPicker entities={entities} selected={entityIds} onChange={setEntityIds} />
      </Field>
      <Field label="Теги">
        <TagInput value={tags} onChange={setTags} />
      </Field>
      <label className="flex items-center gap-2 text-sm text-[#c3cad8] mb-2 cursor-pointer select-none">
        <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="accent-[#6fae8f]" />
        Закрепить вверху
      </label>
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

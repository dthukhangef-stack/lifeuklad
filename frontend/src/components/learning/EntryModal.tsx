import React, { useEffect, useRef, useState } from 'react';
import { BarChart3, Bold, Heading2, ImagePlus, Italic, List, ListOrdered, Pin, Quote, Table2, Underline } from 'lucide-react';
import { LearnConcept, LearnEntry, LearnEntryType } from '../../learningTypes';
import { Field, Modal, TagInput, inputCls } from '../biohacking/shared';
import { ConceptMultiPicker } from './shared';
import { createBarChartSvg, plainTextAsLearningHtml, plainTextFromLearningHtml, sanitizeLearningHtml } from '../../learningRichContent';

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

export function EntryModal({ initial, topicId, concepts, onClose, onSave }: {
  initial?: LearnEntry | null;
  topicId: string;
  concepts: LearnConcept[];
  onClose: () => void;
  onSave: (payload: Partial<LearnEntry> & { topic_id: string; concept_ids?: string[] }) => Promise<void>;
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [type, setType] = useState<LearnEntryType>(initial?.type || 'conspect');
  const [title, setTitle] = useState(initial?.title || '');
  const [tags, setTags] = useState<string[]>(initial?.tags || []);
  const [pinned, setPinned] = useState(initial?.pinned || false);
  const [conceptIds, setConceptIds] = useState<string[]>(initial?.concept_ids || []);
  const [saving, setSaving] = useState(false);
  const [showGraphBuilder, setShowGraphBuilder] = useState(false);
  const [graphTitle, setGraphTitle] = useState('Новый график');
  const [graphLabels, setGraphLabels] = useState('Янв, Фев, Мар');
  const [graphValues, setGraphValues] = useState('4, 7, 5');
  const [editorMessage, setEditorMessage] = useState('');

  useEffect(() => {
    if (!editorRef.current) return;
    const initialHtml = initial?.content_html?.trim()
      ? sanitizeLearningHtml(initial.content_html)
      : plainTextAsLearningHtml(initial?.content || '');
    editorRef.current.innerHTML = initialHtml || '<p><br></p>';
  }, []);

  const runCommand = (command: string, value?: string) => {
    editorRef.current?.focus();
    document.execCommand(command, false, value);
  };

  const insertHtml = (html: string) => {
    editorRef.current?.focus();
    document.execCommand('insertHTML', false, html);
  };

  const insertImage = (file?: File) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/gif', 'image/webp'].includes(file.type)) {
      setEditorMessage('Поддерживаются PNG, JPEG, GIF и WebP.');
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setEditorMessage('Изображение должно быть не больше 5 МБ.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== 'string') return;
      const alt = file.name.replace(/[<>"&]/g, '').slice(0, 80);
      insertHtml(`<figure><img src="${reader.result}" alt="${alt}" width="560"><figcaption>${alt}</figcaption></figure><p><br></p>`);
      setEditorMessage('Изображение добавлено в конспект.');
    };
    reader.onerror = () => setEditorMessage('Не удалось прочитать изображение.');
    reader.readAsDataURL(file);
  };

  const insertTable = () => {
    const rows = 3;
    const cols = 3;
    const body = Array.from({ length: rows }, (_, row) => `<tr>${Array.from({ length: cols }, (_, col) => row === 0 ? `<th>Заголовок ${col + 1}</th>` : '<td>Нажмите, чтобы заполнить</td>').join('')}</tr>`).join('');
    insertHtml(`<table><thead>${body.slice(0, body.indexOf('</tr>') + 5)}</thead><tbody>${body.slice(body.indexOf('</tr>') + 5)}</tbody></table><p><br></p>`);
    setEditorMessage('Вставлена таблица 3×3 — кликните по ячейкам, чтобы заменить текст.');
  };

  const insertGraph = () => {
    const values = graphValues.split(/[;,\s]+/).map(Number).filter((value) => Number.isFinite(value) && value >= 0).slice(0, 10);
    const labels = graphLabels.split(/[;,]+/).map((label) => label.trim()).filter(Boolean).slice(0, 10);
    if (!values.length) {
      setEditorMessage('Добавьте хотя бы одно числовое значение.');
      return;
    }
    insertHtml(`${createBarChartSvg(graphTitle, labels, values)}<p><br></p>`);
    setShowGraphBuilder(false);
    setEditorMessage('Столбчатый график вставлен.');
  };

  const submit = async () => {
    const rawHtml = editorRef.current?.innerHTML || '';
    const contentHtml = sanitizeLearningHtml(rawHtml);
    const content = plainTextFromLearningHtml(contentHtml);
    if (!content.trim() && !title.trim() && !contentHtml.trim()) return;
    setSaving(true);
    try {
      await onSave({ topic_id: topicId, type, title: title.trim(), content, content_html: contentHtml, tags, pinned, concept_ids: conceptIds });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const toolbarButton = (label: string, icon: React.ReactNode, onClick: () => void) => (
    <button type="button" title={label} aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={onClick} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-[11px] font-semibold text-[#cfd6e2] transition hover:bg-white/[0.1] hover:text-white">
      {icon}<span className="hidden sm:inline">{label}</span>
    </button>
  );

  return (
    <Modal title={initial ? 'Редактировать конспект' : 'Новая запись конспекта'} wide onClose={onClose}>
      <div className="mb-4 rounded-xl border border-emerald-500/15 bg-emerald-500/[0.06] p-3 text-xs leading-relaxed text-[#c3cad8]">
        Сначала назовите запись, затем оформите материал в редакторе. Можно добавить понятия и теги; изображения, таблицы и графики сохраняются вместе с конспектом.
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
        <Field label="Формат записи">
          <select className={inputCls} value={type} onChange={(event) => setType(event.target.value as LearnEntryType)}>
            <option value="conspect">Конспект</option>
            <option value="note">Короткая заметка</option>
          </select>
        </Field>
        <Field label="Заголовок">
          <input className={inputCls} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Например: Глава 2 · ключевые выводы" autoFocus />
        </Field>
      </div>

      <Field label="Материал">
        <div className="mb-2 rounded-xl border border-white/10 bg-[#10141b] p-2">
          <div className="flex flex-wrap gap-1.5">
            {toolbarButton('Жирный', <Bold className="h-3.5 w-3.5" />, () => runCommand('bold'))}
            {toolbarButton('Курсив', <Italic className="h-3.5 w-3.5" />, () => runCommand('italic'))}
            {toolbarButton('Подчеркнуть', <Underline className="h-3.5 w-3.5" />, () => runCommand('underline'))}
            {toolbarButton('Подзаголовок', <Heading2 className="h-3.5 w-3.5" />, () => runCommand('formatBlock', 'h3'))}
            {toolbarButton('Список', <List className="h-3.5 w-3.5" />, () => runCommand('insertUnorderedList'))}
            {toolbarButton('Нумерация', <ListOrdered className="h-3.5 w-3.5" />, () => runCommand('insertOrderedList'))}
            {toolbarButton('Цитата', <Quote className="h-3.5 w-3.5" />, () => runCommand('formatBlock', 'blockquote'))}
            {toolbarButton('Изображение', <ImagePlus className="h-3.5 w-3.5" />, () => imageInputRef.current?.click())}
            {toolbarButton('Таблица', <Table2 className="h-3.5 w-3.5" />, insertTable)}
            {toolbarButton('График', <BarChart3 className="h-3.5 w-3.5" />, () => setShowGraphBuilder((value) => !value))}
          </div>
          <input ref={imageInputRef} type="file" accept="image/png,image/jpeg,image/gif,image/webp" className="hidden" onChange={(event) => { insertImage(event.target.files?.[0]); event.currentTarget.value = ''; }} />
          {showGraphBuilder && (
            <div className="mt-2 grid grid-cols-1 gap-2 rounded-xl border border-white/10 bg-[#171c24] p-3 sm:grid-cols-3">
              <label className="text-[10px] font-semibold text-[#9aa3b2]">Название графика<input value={graphTitle} onChange={(event) => setGraphTitle(event.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#0e1116] px-2.5 py-2 text-xs text-white" /></label>
              <label className="text-[10px] font-semibold text-[#9aa3b2]">Подписи (через запятую)<input value={graphLabels} onChange={(event) => setGraphLabels(event.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#0e1116] px-2.5 py-2 text-xs text-white" /></label>
              <label className="text-[10px] font-semibold text-[#9aa3b2]">Числа (до 10 значений)<input value={graphValues} onChange={(event) => setGraphValues(event.target.value)} className="mt-1 w-full rounded-lg border border-white/10 bg-[#0e1116] px-2.5 py-2 text-xs text-white" /></label>
              <div className="flex items-center gap-2 sm:col-span-3">
                <button type="button" onClick={insertGraph} className="rounded-lg bg-[#9ad1c9] px-3 py-1.5 text-xs font-bold text-[#06110c] hover:brightness-110">Вставить график</button>
                <button type="button" onClick={() => setShowGraphBuilder(false)} className="rounded-lg px-3 py-1.5 text-xs text-[#9aa3b2] hover:bg-white/5">Отмена</button>
                <span className="text-[10px] text-[#768091]">Создаётся редактируемая SVG-диаграмма.</span>
              </div>
            </div>
          )}
        </div>
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label="Текст и оформление конспекта"
          aria-multiline="true"
          data-placeholder="Пишите выводы, шаги и вопросы. Можно вставить таблицу, рисунок или график…"
          className="learning-rich-editor min-h-[220px] max-h-[42vh] overflow-y-auto rounded-2xl border border-white/10 bg-[#0e1116] px-4 py-3 text-sm leading-relaxed text-[#e6e9ef] focus:outline-none focus:ring-2 focus:ring-emerald-400/30"
        />
        <div className="mt-1 flex min-h-4 items-center justify-between gap-3 text-[10px] text-[#7e8796]">
          <span>{editorMessage || 'Выделите текст и нажмите кнопку форматирования. Картинка загружается прямо в запись.'}</span>
          <span>HTML форматирование · авто-сохранение при нажатии «Сохранить»</span>
        </div>
      </Field>

      <Field label="Связать с понятиями">
        <ConceptMultiPicker concepts={concepts} selected={conceptIds} onChange={setConceptIds} />
      </Field>
      <Field label="Теги">
        <TagInput value={tags} onChange={setTags} />
      </Field>
      <label className="mb-3.5 flex cursor-pointer select-none items-center gap-2 text-xs text-[#c3cad8]">
        <input type="checkbox" checked={pinned} onChange={(event) => setPinned(event.target.checked)} className="accent-[#9ad1c9]" />
        Закрепить наверху
      </label>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
        <span className="text-[10px] text-[#7e8796]">Только вы решаете, что сохранить. Незавершённый черновик не закрывайте до сохранения.</span>
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="rounded-xl bg-white/5 px-4 py-2 text-sm text-[#cfd6e2] hover:bg-white/10">Отмена</button>
          <button type="button" disabled={saving} onClick={() => void submit()} className="rounded-xl bg-[#9ad1c9] px-5 py-2 text-sm font-semibold text-[#06110c] hover:brightness-110 disabled:opacity-40">
            {saving ? 'Сохранение…' : 'Сохранить конспект'}
          </button>
        </div>
      </div>
    </Modal>
  );
}

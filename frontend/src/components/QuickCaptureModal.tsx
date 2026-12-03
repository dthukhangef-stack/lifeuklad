import React, { useEffect, useRef, useState } from 'react';
import { BookOpenText, BriefcaseBusiness, Check, Lightbulb, ListTodo, X } from 'lucide-react';
import { bioApi } from '../bioApi';
import { reflectionApi } from '../reflectionApi';
import { addPlannerTask, localDayKey } from '../plannerStore';
import { addWorkAction } from '../workStore';
import { LifeOsSection } from './GlobalNav';

type Destination = 'reflection' | 'knowledge' | 'work' | 'planner';

const DESTINATIONS: { id: Destination; label: string; hint: string; icon: typeof Lightbulb; tint: string }[] = [
  { id: 'reflection', label: 'Мысль', hint: 'Идея или наблюдение', icon: Lightbulb, tint: 'text-violet-700 bg-violet-50 border-violet-200' },
  { id: 'knowledge', label: 'Знание', hint: 'Материал в базу знаний', icon: BookOpenText, tint: 'text-teal-700 bg-teal-50 border-teal-200' },
  { id: 'work', label: 'Дело', hint: 'Действие или шаг проекта', icon: BriefcaseBusiness, tint: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  { id: 'planner', label: 'В Планер', hint: 'Шаг на конкретный день', icon: ListTodo, tint: 'text-blue-700 bg-blue-50 border-blue-200' },
];

export function QuickCaptureModal({
  onClose,
  onNavigate,
  notify,
}: {
  onClose: () => void;
  onNavigate: (section: LifeOsSection) => void;
  notify: (message: string) => void;
}) {
  const [destination, setDestination] = useState<Destination>('reflection');
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [saving, setSaving] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    titleRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, saving]);

  const save = async () => {
    const cleanTitle = title.trim() || content.trim().split(/\s+/).slice(0, 7).join(' ');
    if (!cleanTitle && !content.trim()) return;
    setSaving(true);
    try {
      if (destination === 'reflection') {
        await reflectionApi.createEntry({ category: 'note', title: cleanTitle, content: content.trim() });
        notify('Мысль сохранена в рефлексии');
        onClose();
        onNavigate('reflection');
      } else if (destination === 'knowledge') {
        await bioApi.createEntry({ type: 'note', title: cleanTitle, content: content.trim(), source_name: 'Быстрая запись', tags: [], entity_ids: [] });
        notify('Знание добавлено в интересы');
        onClose();
        onNavigate('bio');
      } else if (destination === 'work') {
        addWorkAction({ title: cleanTitle, notes: content.trim(), projectId: null });
        notify('Дело сохранено в разделе «Работа»');
        onClose();
        onNavigate('work');
      } else {
        addPlannerTask({ title: cleanTitle, notes: content.trim(), dateKey: localDayKey(), time: '', area: 'focus', minutes: null });
        notify('Следующий шаг добавлен в план на сегодня');
        onClose();
        onNavigate('planner');
      }
    } catch (error) {
      notify(error instanceof Error ? `Не удалось сохранить: ${error.message}` : 'Не удалось сохранить запись');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-[70] bg-slate-900/30 backdrop-blur-[2px] flex items-start sm:items-center justify-center p-3 sm:p-6"
      onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}
    >
      <section role="dialog" aria-modal="true" aria-labelledby="quick-capture-title" className="w-full max-w-xl mt-12 sm:mt-0 rounded-[26px] bg-white border border-slate-200 shadow-[0_22px_80px_rgba(15,23,42,0.2)] overflow-hidden">
        <div className="flex items-start justify-between gap-4 px-5 sm:px-7 pt-5 sm:pt-6 pb-4 border-b border-slate-100">
          <div>
            <div className="text-[11px] uppercase tracking-[0.15em] font-bold text-sky-700">Быстрая запись</div>
            <h2 id="quick-capture-title" className="text-xl font-bold text-slate-900 mt-1">Поймать мысль — и выбрать ей место</h2>
            <p className="text-sm text-slate-500 mt-1">Без лишних полей. Подробности можно добавить позже.</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="p-2 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-100"><X className="w-4 h-4" /></button>
        </div>

        <div className="p-5 sm:p-7 space-y-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {DESTINATIONS.map((item) => {
              const Icon = item.icon;
              const active = destination === item.id;
              return (
                <button
                  type="button"
                  key={item.id}
                  onClick={() => setDestination(item.id)}
                  className={`min-h-[78px] px-2.5 py-2 rounded-2xl border text-left transition ${active ? item.tint : 'border-slate-200 bg-white hover:bg-slate-50 text-slate-600'}`}
                >
                  <Icon className="w-4 h-4 mb-1.5" />
                  <span className="block text-xs font-bold">{item.label}</span>
                  <span className="hidden sm:block text-[10px] leading-tight opacity-75 mt-0.5">{item.hint}</span>
                </button>
              );
            })}
          </div>

          <input
            ref={titleRef}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') void save(); }}
            placeholder={destination === 'planner' ? 'Какой самый маленький следующий шаг?' : 'Короткий заголовок'}
            className="w-full px-4 py-3 rounded-2xl bg-slate-50 border border-slate-200 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-sky-100 focus:border-sky-400"
          />
          <textarea
            value={content}
            onChange={(event) => setContent(event.target.value)}
            onKeyDown={(event) => { if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') void save(); }}
            placeholder={destination === 'planner' ? 'Опционально: заметка, контекст, что подготовить…' : 'Добавь контекст, если хочется'}
            rows={4}
            className="w-full resize-y px-4 py-3 rounded-2xl bg-white border border-slate-200 text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-4 focus:ring-sky-100 focus:border-sky-400"
          />

          <div className="flex items-center justify-between gap-3 pt-1">
            <span className="text-[11px] text-slate-400">Сохранится в выбранном разделе</span>
            <button type="button" onClick={() => void save()} disabled={saving || (!title.trim() && !content.trim())} className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold disabled:opacity-40 transition">
              {saving ? <span className="animate-pulse">Сохраняю…</span> : <><Check className="w-4 h-4" /> Сохранить</>}
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}

import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  Bot,
  CalendarDays,
  CheckCircle2,
  Clock3,
  FolderKanban,
  Lock,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react';
import { api } from '../api';
import { Book } from '../types';
import { loadPlannerState, localDayKey, PlannerState, PlannerTask, subscribePlanner } from '../plannerStore';
import { loadWorkState, subscribeWork, WorkProject, WorkState } from '../workStore';
import { LifeOsSection } from './GlobalNav';
import { SecurityModal } from './SecurityModal';
import { AssistantDrawer } from './AssistantDrawer';

function dayLabel(): string {
  return new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
}

function shortDate(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function taskWhen(task: PlannerTask): string {
  const today = localDayKey();
  const date = task.dateKey < today ? `Просрочено · ${shortDate(task.dateKey)}` : task.dateKey === today ? 'Сегодня' : shortDate(task.dateKey);
  return `${date}${task.time ? ` · ${task.time}` : ''}${typeof task.minutes === 'number' ? ` · ${task.minutes} мин` : ''}`;
}

export function HubView({ onOpenApp, onOpenBook, onOpenProject }: { onOpenApp: (app: LifeOsSection) => void; onOpenBook: (bookId: string, paraIndex: number) => void; onOpenProject: (projectId: string) => void }) {
  const [planner, setPlanner] = useState<PlannerState>(() => loadPlannerState());
  const [work, setWork] = useState<WorkState>(() => loadWorkState());
  const [continueBook, setContinueBook] = useState<Book | null>(null);
  const [showSecurity, setShowSecurity] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);

  useEffect(() => {
    const unsubscribePlanner = subscribePlanner(() => setPlanner(loadPlannerState()));
    const unsubscribeWork = subscribeWork(() => setWork(loadWorkState()));
    api.listBooks().then((result) => {
      setContinueBook(result.books.find((book) => book.status === 'reading' && book.total_paragraphs > 0) || null);
    }).catch(() => {});
    return () => { unsubscribePlanner(); unsubscribeWork(); };
  }, []);

  const today = localDayKey();
  const todayTasks = useMemo(() => planner.tasks.filter((task) => !task.done && task.dateKey <= today).sort((a, b) => `${a.dateKey} ${a.time || '99:99'}`.localeCompare(`${b.dateKey} ${b.time || '99:99'}`)), [planner.tasks, today]);
  const nextTask = todayTasks[0] || null;
  const upcomingCount = planner.tasks.filter((task) => !task.done && task.dateKey > today).length;
  const completedToday = planner.tasks.filter((task) => task.done && task.doneAt && localDayKey(new Date(task.doneAt)) === today).length;
  const activeProjects = work.projects.filter((project) => project.status === 'active').sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const featuredProject = activeProjects[0] || null;
  const featuredAction = featuredProject
    ? work.actions.find((action) => action.projectId === featuredProject.id && !action.done) || null
    : null;

  return (
    <div className="lifeos-dashboard lifeos-theme-zone h-full min-h-0 w-full overflow-y-auto">
      <div className="lifeos-dashboard-wrap mx-auto w-full max-w-6xl px-4 py-6 sm:px-7 sm:py-8">
        <header className="lifeos-dashboard-head mb-6 flex flex-wrap items-start justify-between gap-4 sm:mb-8">
          <div>
            <p className="lifeos-eyebrow capitalize">{dayLabel()}</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Сегодня</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed lifeos-muted">Не нужно держать всё в голове. Выбери один следующий шаг — остальное подождёт.</p>
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => setShowAssistant(true)} className="lifeos-quiet-button inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"><Bot className="h-4 w-4" /><span className="hidden sm:inline">Атлас</span></button>
            <button type="button" onClick={() => setShowSecurity(true)} aria-label="Настроить доступ" title="Настроить доступ" className="lifeos-icon-button rounded-xl p-2.5"><Lock className="h-4 w-4" /></button>
          </div>
        </header>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.45fr)_minmax(300px,.75fr)] lg:gap-5">
          <section className="lifeos-today-card rounded-3xl border p-5 sm:p-7" aria-labelledby="today-focus-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 lifeos-accent-text"><CalendarDays className="h-4 w-4" /><span className="lifeos-eyebrow">ПЛАН НА СЕГОДНЯ</span></div>
              <div className="lifeos-today-count"><CheckCircle2 className="h-3.5 w-3.5" /> {completedToday} готово · {todayTasks.length} впереди</div>
            </div>
            {nextTask ? (
              <>
                <p className="mt-8 text-sm font-semibold lifeos-muted">Ближайший шаг</p>
                <h2 id="today-focus-title" className="mt-2 max-w-2xl text-2xl font-bold leading-tight sm:text-3xl">{nextTask.title}</h2>
                <p className="mt-3 max-w-2xl whitespace-pre-wrap text-sm leading-relaxed lifeos-muted">{nextTask.notes || nextTask.sourceLabel || 'Сделай только этот шаг. Не обязательно решать всё остальное сейчас.'}</p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-primary inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold"><span>Открыть в Планере</span><ArrowRight className="h-4 w-4" /></button>
                  <span className="inline-flex items-center gap-1.5 text-xs lifeos-muted"><Clock3 className="h-3.5 w-3.5" />{taskWhen(nextTask)}</span>
                </div>
              </>
            ) : (
              <>
                <p className="mt-8 text-sm font-semibold lifeos-muted">Сейчас не нужно ничего срочно решать</p>
                <h2 id="today-focus-title" className="mt-2 max-w-2xl text-2xl font-bold leading-tight sm:text-3xl">План на сегодня свободен.</h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed lifeos-muted">Если появилось дело, запиши его. Если нет — можно спокойно заняться тем, что уже выбрал.</p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-primary inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold"><Plus className="h-4 w-4" /> Добавить шаг</button>
                  {upcomingCount > 0 && <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-inline-link">Позже запланировано: {upcomingCount} <ArrowRight className="h-3.5 w-3.5" /></button>}
                </div>
              </>
            )}
            {todayTasks.length > 1 && <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-today-footer mt-6 flex w-full items-center justify-between gap-3 border-t pt-4 text-left text-xs">
              <span>Ещё {todayTasks.length - 1} {todayTasks.length - 1 === 1 ? 'шаг' : 'шага'} на сегодня — не обязательно делать всё сразу</span><ArrowRight className="h-4 w-4 shrink-0" />
            </button>}
          </section>

          <aside className="flex flex-col gap-4">
            <button type="button" onClick={() => featuredProject ? onOpenProject(featuredProject.id) : onOpenApp('work')} className="lifeos-home-support-card group rounded-3xl border p-5 text-left transition hover:-translate-y-0.5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="lifeos-home-support-icon"><FolderKanban className="h-4 w-4" /></span>
                <ArrowRight className="h-4 w-4 lifeos-muted transition group-hover:translate-x-0.5" />
              </div>
              <p className="mt-4 lifeos-eyebrow">РАБОТА · {activeProjects.length} АКТИВНЫХ</p>
              <h2 className="mt-2 text-lg font-bold leading-snug">{featuredProject?.title || 'Проекты и дела'}</h2>
              <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed lifeos-muted">{featuredAction?.title || featuredProject?.outcome || 'Определи результат и запиши один следующий шаг.'}</p>
              {featuredProject && <div className="lifeos-home-work-link mt-4 inline-flex items-center gap-1.5 text-xs font-semibold">Открыть проект <ArrowRight className="h-3.5 w-3.5" /></div>}
            </button>

            {continueBook ? (
              <button type="button" onClick={() => onOpenBook(continueBook.id, continueBook.current_paragraph)} className="lifeos-home-support-card group rounded-3xl border p-5 text-left transition hover:-translate-y-0.5 sm:p-6">
                <div className="flex items-center justify-between gap-3">
                  <span className="lifeos-home-support-icon"><BookOpenText className="h-4 w-4" /></span>
                  <ArrowRight className="h-4 w-4 lifeos-muted transition group-hover:translate-x-0.5" />
                </div>
                <p className="mt-4 lifeos-eyebrow">ВЕРНУТЬСЯ К ЧТЕНИЮ</p>
                <h2 className="mt-2 line-clamp-2 text-lg font-bold leading-snug">{continueBook.title}</h2>
                <p className="mt-1.5 text-sm lifeos-muted">{continueBook.author}{continueBook.progress_pct > 0 ? ` · ${continueBook.progress_pct}%` : ''}</p>
                <div className="lifeos-book-progress mt-4"><span style={{ width: `${Math.max(0, Math.min(100, continueBook.progress_pct || 0))}%` }} /></div>
              </button>
            ) : (
              <div className="lifeos-home-support-card lifeos-home-reading-empty rounded-3xl border p-5 sm:p-6">
                <span className="lifeos-home-support-icon"><BookOpenText className="h-4 w-4" /></span>
                <p className="mt-4 lifeos-eyebrow">ЧТЕНИЕ И ЗНАНИЯ</p>
                <h2 className="mt-2 text-lg font-bold">Сохраняй то, к чему захочешь вернуться</h2>
                <button type="button" onClick={() => onOpenApp('chitalka')} className="lifeos-inline-link mt-3">Открыть Читалку <ArrowRight className="h-3.5 w-3.5" /></button>
              </div>
            )}
          </aside>
        </div>

        <section className="lifeos-how-row mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl border px-4 py-3 sm:px-5" aria-label="Как пользоваться Укладом">
          <Sparkles className="h-4 w-4 shrink-0 lifeos-accent-text" />
          <span className="text-xs font-semibold">Поймал мысль</span><span aria-hidden="true">→</span>
          <span className="text-xs font-semibold">Записал</span><span aria-hidden="true">→</span>
          <span className="text-xs font-semibold">Выбрал следующий шаг</span><span aria-hidden="true">→</span>
          <span className="text-xs font-semibold">Добавил в Планер, когда готов</span>
        </section>
      </div>

      {showSecurity && <SecurityModal onClose={() => setShowSecurity(false)} />}
      {showAssistant && <AssistantDrawer scope="global" onClose={() => setShowAssistant(false)} />}
    </div>
  );
}

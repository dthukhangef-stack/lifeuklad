import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  Bot,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  FolderKanban,
  Lock,
  Plus,
  Sparkles,
  Target,
} from 'lucide-react';
import { api } from '../api';
import { parseWorkActionRef } from '../crossLinks';
import {
  addPlannerTask,
  loadPlannerState,
  localDayKey,
  PlannerState,
  PlannerTask,
  setPlannerTaskDone,
  subscribePlanner,
} from '../plannerStore';
import {
  loadWorkState,
  setWorkActionDone,
  subscribeWork,
  WorkProject,
  WorkState,
} from '../workStore';
import { Book } from '../types';
import { LifeOsSection } from './GlobalNav';
import { SecurityModal } from './SecurityModal';
import { AssistantDrawer } from './AssistantDrawer';

function dayLabel(): string {
  return new Intl.DateTimeFormat('ru-RU', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date());
}

function shortDate(dateKey: string): string {
  return new Date(`${dateKey}T12:00:00`).toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
  });
}

function taskWhen(task: PlannerTask, today: string): string {
  const date = task.dateKey < today
    ? `Просрочено · ${shortDate(task.dateKey)}`
    : task.dateKey === today
      ? 'Сегодня'
      : shortDate(task.dateKey);
  return `${date}${task.time ? ` · ${task.time}` : ''}${typeof task.minutes === 'number' ? ` · ${task.minutes} мин` : ''}`;
}

export function HubView({
  onOpenApp,
  onOpenBook,
  onOpenProject,
  onQuickCapture,
  notify,
}: {
  onOpenApp: (app: LifeOsSection) => void;
  onOpenBook: (bookId: string, paraIndex: number) => void;
  onOpenProject: (projectId: string) => void;
  onQuickCapture: () => void;
  notify: (message: string) => void;
}) {
  const [planner, setPlanner] = useState<PlannerState>(() => loadPlannerState());
  const [work, setWork] = useState<WorkState>(() => loadWorkState());
  const [continueBook, setContinueBook] = useState<Book | null>(null);
  const [showSecurity, setShowSecurity] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);
  const [quickTask, setQuickTask] = useState('');

  useEffect(() => {
    const unsubscribePlanner = subscribePlanner(() => setPlanner(loadPlannerState()));
    const unsubscribeWork = subscribeWork(() => setWork(loadWorkState()));
    api.listBooks().then((result) => {
      setContinueBook(result.books.find((book) => book.status === 'reading' && book.total_paragraphs > 0) || null);
    }).catch(() => {});
    return () => { unsubscribePlanner(); unsubscribeWork(); };
  }, []);

  const today = localDayKey();
  const todayTasks = useMemo(
    () => planner.tasks
      .filter((task) => !task.done && task.dateKey <= today)
      .sort((a, b) => `${a.dateKey} ${a.time || '99:99'}`.localeCompare(`${b.dateKey} ${b.time || '99:99'}`)),
    [planner.tasks, today],
  );
  const upcomingCount = planner.tasks.filter((task) => !task.done && task.dateKey > today).length;
  const completedToday = planner.tasks.filter(
    (task) => task.done && task.doneAt && localDayKey(new Date(task.doneAt)) === today,
  ).length;
  const activeProjects = work.projects
    .filter((project) => project.status === 'active')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const featuredProject: WorkProject | null = activeProjects[0] || null;
  const featuredAction = featuredProject
    ? work.actions.find((action) => action.projectId === featuredProject.id && !action.done) || null
    : null;
  const visibleTasks = todayTasks.slice(0, 4);

  const addTodayTask = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const title = quickTask.trim();
    if (!title) return;
    addPlannerTask({
      title,
      dateKey: today,
      time: '',
      area: 'focus',
      minutes: null,
      durationUnknown: false,
      important: false,
      energy: 'steady',
      reminderMinutes: 15,
      reminderChannel: 'none',
    });
    setPlanner(loadPlannerState());
    setQuickTask('');
    notify('Шаг добавлен в план на сегодня');
  };

  const toggleTask = (task: PlannerTask) => {
    const nextDone = !task.done;
    setPlanner(setPlannerTaskDone(task.id, nextDone));
    const workAction = parseWorkActionRef(task.sourceRef);
    if (workAction) setWorkActionDone(workAction.actionId, nextDone);
    if (nextDone) notify('Шаг завершён. Можно освободить для него место в голове.');
  };

  const openFeaturedProject = () => {
    if (featuredProject) onOpenProject(featuredProject.id);
    else onOpenApp('work');
  };

  return (
    <div className="lifeos-dashboard lifeos-theme-zone h-full min-h-0 w-full overflow-y-auto">
      <div className="lifeos-dashboard-wrap mx-auto w-full max-w-6xl px-4 py-6 sm:px-7 sm:py-8">
        <header className="lifeos-dashboard-head mb-6 flex flex-wrap items-start justify-between gap-4 sm:mb-7">
          <div>
            <p className="lifeos-eyebrow capitalize">{dayLabel()}</p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">Сегодня</h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed lifeos-muted">
              Сначала один следующий шаг. Остальное подождёт.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowAssistant(true)}
              className="lifeos-quiet-button inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"
            >
              <Bot className="h-4 w-4" /><span className="hidden sm:inline">Атлас</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSecurity(true)}
              aria-label="Настроить доступ"
              title="Настроить доступ"
              className="lifeos-icon-button rounded-xl p-2.5"
            >
              <Lock className="h-4 w-4" />
            </button>
          </div>
        </header>

        <form onSubmit={addTodayTask} className="lifeos-dashboard-intake mb-4 flex flex-col gap-2.5 rounded-2xl border p-3 sm:flex-row sm:items-center sm:p-3.5">
          <div className="flex min-w-0 flex-1 items-center gap-2.5 px-1">
            <Target className="h-5 w-5 shrink-0 lifeos-accent-text" />
            <input
              value={quickTask}
              onChange={(event) => setQuickTask(event.target.value)}
              maxLength={160}
              placeholder="Добавить один конкретный шаг на сегодня…"
              aria-label="Новый шаг на сегодня"
            />
          </div>
          <div className="flex items-center justify-between gap-2 sm:justify-end">
            <button type="button" onClick={onQuickCapture} className="lifeos-inline-link px-2 py-2">
              Записать мысль
            </button>
            <button
              type="submit"
              disabled={!quickTask.trim()}
              className="lifeos-primary inline-flex shrink-0 items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold"
            >
              <Plus className="h-4 w-4" /><span>Добавить</span>
            </button>
          </div>
        </form>

        <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label="Сводка дня">
          <div className="lifeos-dashboard-stat rounded-2xl p-4">
            <div className="flex items-center gap-2 text-xs font-semibold lifeos-muted"><CalendarDays className="h-4 w-4 lifeos-accent-text" />На сегодня</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{todayTasks.length}</div>
            <div className="mt-1 text-xs lifeos-muted">открытых шагов</div>
          </div>
          <div className="lifeos-dashboard-stat rounded-2xl p-4">
            <div className="flex items-center gap-2 text-xs font-semibold lifeos-muted"><CheckCircle2 className="h-4 w-4 lifeos-accent-text" />Готово сегодня</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{completedToday}</div>
            <div className="mt-1 text-xs lifeos-muted">не нужно держать в голове</div>
          </div>
          <div className="lifeos-dashboard-stat rounded-2xl p-4">
            <div className="flex items-center gap-2 text-xs font-semibold lifeos-muted"><Clock3 className="h-4 w-4 lifeos-accent-text" />Позже</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{upcomingCount}</div>
            <div className="mt-1 text-xs lifeos-muted">запланировано на другие дни</div>
          </div>
          <button type="button" onClick={() => onOpenApp('work')} className="lifeos-dashboard-stat rounded-2xl p-4 text-left transition hover:-translate-y-0.5">
            <div className="flex items-center gap-2 text-xs font-semibold lifeos-muted"><FolderKanban className="h-4 w-4 lifeos-accent-text" />Работа</div>
            <div className="mt-2 text-2xl font-bold tabular-nums">{activeProjects.length}</div>
            <div className="mt-1 text-xs lifeos-muted">активных проектов</div>
          </button>
        </section>

        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.45fr)_minmax(280px,.75fr)] xl:gap-5">
          <section className="lifeos-today-card rounded-3xl border p-5 sm:p-7" aria-labelledby="today-focus-title">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 lifeos-accent-text"><CalendarDays className="h-4 w-4" /><span className="lifeos-eyebrow">ПЛАН НА СЕГОДНЯ</span></div>
              <div className="lifeos-today-count"><CheckCircle2 className="h-3.5 w-3.5" />{completedToday} готово · {todayTasks.length} впереди</div>
            </div>
            {todayTasks.length ? (
              <>
                <div className="mb-4 mt-6 flex items-end justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold lifeos-muted">Ближайшие шаги</p>
                    <h2 id="today-focus-title" className="mt-1 text-xl font-bold leading-tight sm:text-2xl">
                      Выбери один — не обязательно делать всё сразу
                    </h2>
                  </div>
                  <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-inline-link hidden shrink-0 sm:inline-flex">
                    В Планер <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="space-y-2.5">
                  {visibleTasks.map((task) => (
                    <article key={task.id} className="lifeos-dashboard-task flex items-start gap-3 rounded-2xl p-3.5 sm:p-4">
                      <button
                        type="button"
                        onClick={() => toggleTask(task)}
                        aria-label="Отметить шаг выполненным"
                        className="lifeos-dashboard-task-check mt-0.5"
                      >
                        <Check className="h-3.5 w-3.5 opacity-0" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <h3 className="text-sm font-semibold leading-snug sm:text-[15px]">{task.title}</h3>
                        {(task.notes || task.sourceLabel) && (
                          <p className="mt-1 line-clamp-2 whitespace-pre-wrap text-xs leading-relaxed lifeos-muted">
                            {task.notes || task.sourceLabel}
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs lifeos-muted">
                          <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />{taskWhen(task, today)}</span>
                          {task.important && <span className="lifeos-important-pill">Важно</span>}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
                {todayTasks.length > visibleTasks.length && (
                  <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-inline-link mt-4">
                    Показать ещё: {todayTasks.length - visibleTasks.length} · открыть весь план <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
                <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-today-footer mt-5 flex w-full items-center justify-between gap-3 border-t pt-4 text-left text-xs sm:hidden">
                  <span>Открыть полный план на сегодня</span><ArrowRight className="h-4 w-4 shrink-0" />
                </button>
              </>
            ) : (
              <>
                <p className="mt-8 text-sm font-semibold lifeos-muted">Сейчас не нужно ничего срочно решать</p>
                <h2 id="today-focus-title" className="mt-2 max-w-2xl text-2xl font-bold leading-tight sm:text-3xl">План на сегодня свободен.</h2>
                <p className="mt-3 max-w-xl text-sm leading-relaxed lifeos-muted">Если появилось дело, добавь один следующий шаг. Будущие планы и рабочие дела останутся отдельно.</p>
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-primary inline-flex items-center gap-2 rounded-xl px-4 py-3 text-sm font-bold"><Plus className="h-4 w-4" />Открыть Планер</button>
                  {upcomingCount > 0 && <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-inline-link">Позже запланировано: {upcomingCount} <ArrowRight className="h-3.5 w-3.5" /></button>}
                </div>
              </>
            )}
          </section>

          <aside className="flex flex-col gap-4">
            <button type="button" onClick={openFeaturedProject} className="lifeos-home-support-card group rounded-3xl border p-5 text-left transition hover:-translate-y-0.5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <span className="lifeos-home-support-icon"><FolderKanban className="h-4 w-4" /></span>
                <ArrowRight className="h-4 w-4 lifeos-muted transition group-hover:translate-x-0.5" />
              </div>
              <p className="mt-4 lifeos-eyebrow">РАБОТА · {activeProjects.length} АКТИВНЫХ</p>
              <h2 className="mt-2 text-lg font-bold leading-snug">{featuredProject?.title || 'Проекты и дела'}</h2>
              <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed lifeos-muted">
                {featuredAction?.title || featuredProject?.outcome || featuredProject?.description || 'Определи результат и запиши один следующий шаг.'}
              </p>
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

            <div className="lifeos-how-row flex items-center gap-2 rounded-2xl border px-4 py-3">
              <Sparkles className="h-4 w-4 shrink-0 lifeos-accent-text" />
              <p className="text-xs leading-relaxed">Запиши → выбери следующий шаг → запланируй, когда будешь готов.</p>
            </div>
          </aside>
        </div>
      </div>

      {showSecurity && <SecurityModal onClose={() => setShowSecurity(false)} />}
      {showAssistant && <AssistantDrawer scope="global" onClose={() => setShowAssistant(false)} />}
    </div>
  );
}

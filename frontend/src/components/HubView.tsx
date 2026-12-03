import React, { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  FolderKanban,
  Lock,
  Plus,
  Target,
} from 'lucide-react';
import { api } from '../api';
import { getLinkedWorkActionId } from '../crossLinks';
import {
  addPlannerTask,
  loadPlannerState,
  localDayKey,
  PlannerState,
  PlannerTask,
  PlannerView,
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
  onOpenPlannerView,
  onOpenBook,
  onOpenProject,
  onQuickCapture,
  notify,
}: {
  onOpenApp: (app: LifeOsSection) => void;
  onOpenPlannerView: (view: PlannerView) => void;
  onOpenBook: (bookId: string, paraIndex: number) => void;
  onOpenProject: (projectId: string) => void;
  onQuickCapture: () => void;
  notify: (message: string) => void;
}) {
  const [planner, setPlanner] = useState<PlannerState>(() => loadPlannerState());
  const [work, setWork] = useState<WorkState>(() => loadWorkState());
  const [continueBook, setContinueBook] = useState<Book | null>(null);
  const [showSecurity, setShowSecurity] = useState(false);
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
  const projectActionIds = useMemo(
    () => new Set(work.actions.filter((action) => !!action.projectId).map((action) => action.id)),
    [work.actions],
  );
  const visiblePlannerTasks = useMemo(() => planner.tasks.filter((task) => {
    const actionId = getLinkedWorkActionId(task);
    return !actionId || !projectActionIds.has(actionId);
  }), [planner.tasks, projectActionIds]);
  const todayTasks = useMemo(
    () => visiblePlannerTasks
      .filter((task) => !task.done && task.dateKey === today)
      .sort((a, b) => `${a.dateKey} ${a.time || '99:99'}`.localeCompare(`${b.dateKey} ${b.time || '99:99'}`)),
    [visiblePlannerTasks, today],
  );
  const overdueCount = visiblePlannerTasks.filter((task) => !task.done && task.dateKey < today).length;
  const upcomingCount = visiblePlannerTasks.filter((task) => !task.done && task.dateKey > today).length;
  const completedToday = visiblePlannerTasks.filter(
    (task) => task.done && task.doneAt && localDayKey(new Date(task.doneAt)) === today,
  ).length;
  const activeProjects = work.projects
    .filter((project) => project.status === 'active')
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  const featuredProject: WorkProject | null = activeProjects[0] || null;
  const featuredProjectOpenSteps = featuredProject
    ? work.actions.filter((action) => action.projectId === featuredProject.id && !action.done).length
    : 0;
  const visibleTasks = todayTasks.slice(0, 3);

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
    const workActionId = getLinkedWorkActionId(task);
    if (workActionId) setWorkActionDone(workActionId, nextDone);
    if (nextDone) notify('Шаг завершён. Можно освободить для него место в голове.');
  };

  const openFeaturedProject = () => {
    if (featuredProject) onOpenProject(featuredProject.id);
    else onOpenApp('work');
  };

  return (
    <div className="lifeos-dashboard lifeos-theme-zone h-full min-h-0 w-full overflow-y-auto">
      <div className="lifeos-dashboard-wrap mx-auto w-full max-w-6xl px-4 py-5 sm:px-7 sm:py-6">
        <header className="lifeos-dashboard-head mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="lifeos-eyebrow capitalize">{dayLabel()}</p>
            <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Сегодня</h1>
          </div>
          <div className="flex items-center gap-2">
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

        <form onSubmit={addTodayTask} className="lifeos-dashboard-intake mb-3 flex flex-col gap-2 rounded-xl border p-2.5 sm:flex-row sm:items-center sm:p-2.5">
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

        <section className="lifeos-dashboard-stats mb-4 grid grid-cols-3 gap-2.5 sm:gap-3" aria-label="Сводка дня">
          <button
            type="button"
            onClick={() => onOpenPlannerView('today')}
            aria-label={`Открыть Планер: сегодня, ${todayTasks.length} открытых шагов`}
            className="lifeos-dashboard-stat group rounded-2xl p-3.5 text-left transition sm:p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-xs font-semibold lifeos-muted"><CalendarDays className="h-4 w-4 shrink-0 lifeos-accent-text" /><span className="truncate sm:hidden">Сегодня</span><span className="hidden truncate sm:inline">На сегодня</span></div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 lifeos-muted transition group-hover:translate-x-0.5" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{todayTasks.length}</div>
            <div className="mt-0.5 hidden text-xs lifeos-muted sm:block">открытых шагов</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenPlannerView('doneToday')}
            aria-label={`Открыть завершённые шаги: ${completedToday} готово сегодня`}
            className="lifeos-dashboard-stat group rounded-2xl p-3.5 text-left transition sm:p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-xs font-semibold lifeos-muted"><CheckCircle2 className="h-4 w-4 shrink-0 lifeos-accent-text" /><span className="truncate sm:hidden">Готово</span><span className="hidden truncate sm:inline">Готово сегодня</span></div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 lifeos-muted transition group-hover:translate-x-0.5" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{completedToday}</div>
            <div className="mt-0.5 hidden text-xs lifeos-muted sm:block">завершённых шагов</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenPlannerView('upcoming')}
            aria-label={`Открыть запланированные шаги на будущее: ${upcomingCount}`}
            className="lifeos-dashboard-stat group rounded-2xl p-3.5 text-left transition sm:p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-2 text-xs font-semibold lifeos-muted"><Clock3 className="h-4 w-4 shrink-0 lifeos-accent-text" /><span className="truncate">Позже</span></div>
              <ArrowRight className="h-3.5 w-3.5 shrink-0 lifeos-muted transition group-hover:translate-x-0.5" />
            </div>
            <div className="mt-1.5 text-2xl font-bold tabular-nums">{upcomingCount}</div>
            <div className="mt-0.5 hidden text-xs lifeos-muted sm:block">на другие дни</div>
          </button>
        </section>

        <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1.55fr)_minmax(270px,.8fr)]">
          <section className="lifeos-today-card rounded-2xl border p-4 sm:p-5" aria-labelledby="today-focus-title">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 lifeos-accent-text"><CalendarDays className="h-4 w-4" /><span className="lifeos-eyebrow">НА СЕГОДНЯ</span></div>
              <button type="button" onClick={() => onOpenPlannerView('today')} className="lifeos-inline-link shrink-0 text-xs">Весь план <ArrowRight className="h-3.5 w-3.5" /></button>
            </div>
            {todayTasks.length ? (
              <>
                <div className="mb-3 mt-3 flex items-center justify-between gap-3">
                  <h2 id="today-focus-title" className="text-base font-bold leading-tight">Ближайшие шаги</h2>
                  <span className="lifeos-today-count"><CheckCircle2 className="h-3.5 w-3.5" />{completedToday} готово</span>
                </div>
                <div className="space-y-2">
                  {visibleTasks.map((task) => (
                    <article key={task.id} className="lifeos-dashboard-task flex items-start gap-3 rounded-xl p-3">
                      <button
                        type="button"
                        onClick={() => toggleTask(task)}
                        aria-label={`Отметить шаг «${task.title}» выполненным`}
                        className="lifeos-dashboard-task-check mt-0.5"
                      >
                        <Check className="h-3.5 w-3.5 opacity-0" />
                      </button>
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-sm font-semibold leading-snug">{task.title}</h3>
                        {task.notes && <p className="mt-0.5 line-clamp-1 text-xs leading-relaxed lifeos-muted">{task.notes}</p>}
                        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs lifeos-muted">
                          <span className="inline-flex items-center gap-1.5"><Clock3 className="h-3.5 w-3.5" />{taskWhen(task, today)}</span>
                          {task.important && <span className="lifeos-important-pill">Важно</span>}
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
                {todayTasks.length > visibleTasks.length && (
                  <button type="button" onClick={() => onOpenPlannerView('today')} className="lifeos-inline-link mt-3 text-xs">
                    Ещё {todayTasks.length - visibleTasks.length} шагов <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                )}
              </>
            ) : (
              <div className="py-5">
                <h2 id="today-focus-title" className="text-base font-bold">План пока свободен</h2>
                <p className="mt-1 text-sm lifeos-muted">Добавь шаг только если он нужен сегодня.</p>
                <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-inline-link mt-3">Добавить шаг <ArrowRight className="h-3.5 w-3.5" /></button>
              </div>
            )}
            {overdueCount > 0 && <button type="button" onClick={() => onOpenPlannerView('overdue')} className="lifeos-today-footer mt-3 flex w-full items-center justify-between border-t pt-3 text-left text-xs">Пересмотреть просроченные · {overdueCount}<ArrowRight className="h-3.5 w-3.5 shrink-0" /></button>}
          </section>

          <aside className="flex flex-col gap-3">
            <button type="button" onClick={openFeaturedProject} className="lifeos-home-support-card group rounded-2xl border p-4 text-left transition sm:p-5">
              <div className="flex items-center justify-between gap-3">
                <span className="lifeos-home-support-icon"><FolderKanban className="h-4 w-4" /></span>
                <ArrowRight className="h-4 w-4 lifeos-muted transition group-hover:translate-x-0.5" />
              </div>
              <div className="mt-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="lifeos-eyebrow">ПРОЕКТЫ</p>
                  <h2 className="mt-1 truncate text-base font-bold leading-snug">{featuredProject?.title || 'Работа'}</h2>
                </div>
                <span className="shrink-0 text-xs lifeos-muted">{activeProjects.length} активных</span>
              </div>
              <p className="mt-1.5 line-clamp-1 text-sm lifeos-muted">
                {featuredProject
                  ? featuredProject.outcome || featuredProject.description || `Шагов: ${featuredProjectOpenSteps}`
                  : 'Проекты и отдельные дела — в одном месте.'}
              </p>
              <span className="lifeos-home-work-link mt-2 inline-flex items-center gap-1.5 text-xs font-semibold">Открыть <ArrowRight className="h-3.5 w-3.5" /></span>
            </button>

            {continueBook && (
              <button type="button" onClick={() => onOpenBook(continueBook.id, continueBook.current_paragraph)} className="lifeos-home-support-card group rounded-2xl border p-4 text-left transition sm:p-5">
                <div className="flex items-start gap-3">
                  <span className="lifeos-home-support-icon"><BookOpenText className="h-4 w-4" /></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <p className="lifeos-eyebrow">ПРОДОЛЖИТЬ ЧТЕНИЕ</p>
                      <ArrowRight className="h-4 w-4 shrink-0 lifeos-muted transition group-hover:translate-x-0.5" />
                    </div>
                    <h2 className="mt-1 line-clamp-1 text-base font-bold leading-snug">{continueBook.title}</h2>
                    <p className="mt-1 line-clamp-1 text-xs lifeos-muted">{continueBook.author}{continueBook.progress_pct > 0 ? ` · ${continueBook.progress_pct}%` : ''}</p>
                  </div>
                </div>
                <div className="lifeos-book-progress mt-3"><span style={{ width: `${Math.max(0, Math.min(100, continueBook.progress_pct || 0))}%` }} /></div>
              </button>
            )}
          </aside>
        </div>
      </div>

      {showSecurity && <SecurityModal onClose={() => setShowSecurity(false)} />}
    </div>
  );
}

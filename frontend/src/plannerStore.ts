import { getLinkedWorkActionId, makeReaderRef } from './crossLinks';

export type TaskArea = 'focus' | 'life' | 'home' | 'learning' | 'reading';
export type TaskEnergy = 'light' | 'steady' | 'deep';
export type ReminderChannel = 'none' | 'device' | 'telegram' | 'both';
export type PlannerView = 'today' | 'upcoming' | 'overdue' | 'done' | 'doneToday';

export interface PlannerTask {
  id: string;
  title: string;
  notes: string;
  dateKey: string;
  time: string;
  area: TaskArea;
  minutes: number | null;
  durationUnknown: boolean;
  important: boolean;
  energy: TaskEnergy;
  reminderMinutes: number;
  reminderChannel: ReminderChannel;
  done: boolean;
  doneAt: string | null;
  rewarded: boolean;
  sourceRef: string;
  sourceLabel: string;
  workActionId: string;
  createdAt: string;
}

export interface PlannerState {
  tasks: PlannerTask[];
  points: number;
  focusSessions: number;
  focusUntil: number | null;
  focusRemainingMs: number | null;
  focusTaskId: string | null;
}

export type PlannerTaskPatch = Partial<Pick<PlannerTask,
  'title' | 'notes' | 'dateKey' | 'time' | 'area' | 'minutes' | 'durationUnknown' | 'important' | 'energy' |
  'reminderMinutes' | 'reminderChannel' | 'sourceRef' | 'sourceLabel' | 'workActionId'
>>;

export type NewPlannerTask = Partial<Omit<PlannerTask, 'id' | 'title' | 'done' | 'doneAt' | 'rewarded' | 'createdAt'>> & {
  title: string;
};

const STORAGE_KEY = 'lifeos-planner-v1';
const CHANGE_EVENT = 'lifeos:planner-changed';
export const PLANNER_TASK_OPEN_EVENT = 'lifeos:planner-open-task';
const REMINDER_CHANNELS: ReminderChannel[] = ['none', 'device', 'telegram', 'both'];

export function localDayKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function localTime(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

export function plannerDurationLabel(task: Pick<PlannerTask, 'minutes' | 'durationUnknown'>): string {
  if (typeof task.minutes === 'number') return `${task.minutes} мин`;
  return task.durationUnknown ? 'Неизвестно' : 'Оценка не задана';
}

function uid(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `task_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

function emptyState(): PlannerState {
  return { tasks: [], points: 0, focusSessions: 0, focusUntil: null, focusRemainingMs: null, focusTaskId: null };
}

export function loadPlannerState(): PlannerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<PlannerState>;
    const rawTasks = Array.isArray(parsed.tasks) ? parsed.tasks as Partial<PlannerTask>[] : [];
    return {
      tasks: rawTasks.filter((task) => !!task.id && !!task.title).map((task) => ({
        id: task.id!,
        title: String(task.title || ''),
        notes: String(task.notes || ''),
        dateKey: String(task.dateKey || localDayKey()),
        time: typeof task.time === 'string' ? task.time : '',
        area: task.area || 'focus',
        minutes: typeof task.minutes === 'number' && Number.isFinite(task.minutes)
          ? Math.max(1, Math.min(1440, task.minutes))
          : null,
        durationUnknown: task.minutes == null && !!task.durationUnknown,
        important: !!task.important,
        energy: task.energy || 'steady',
        reminderMinutes: Number.isFinite(task.reminderMinutes) ? Number(task.reminderMinutes) : 15,
        reminderChannel: REMINDER_CHANNELS.includes(task.reminderChannel as ReminderChannel) ? task.reminderChannel as ReminderChannel : 'none',
        done: !!task.done,
        doneAt: typeof task.doneAt === 'string' ? task.doneAt : null,
        rewarded: !!task.rewarded,
        sourceRef: String(task.sourceRef || ''),
        sourceLabel: String(task.sourceLabel || ''),
        workActionId: getLinkedWorkActionId(task) || '',
        createdAt: String(task.createdAt || new Date().toISOString()),
      })),
      points: Number(parsed.points || 0),
      focusSessions: Number(parsed.focusSessions || 0),
      focusUntil: typeof parsed.focusUntil === 'number' ? parsed.focusUntil : null,
      focusRemainingMs: typeof parsed.focusRemainingMs === 'number' && Number.isFinite(parsed.focusRemainingMs)
        ? Math.max(0, parsed.focusRemainingMs)
        : null,
      focusTaskId: typeof parsed.focusTaskId === 'string' ? parsed.focusTaskId : null,
    };
  } catch {
    return emptyState();
  }
}

function persist(state: PlannerState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  } catch {
    // The planner remains usable for the current session if browser storage is full.
  }
}

/** Add a small, linked reading-to-plan thread only for a fresh demo profile. */
export function seedPlannerDemoTasks(): void {
  if (typeof window === 'undefined') return;
  try {
    if (localStorage.getItem(STORAGE_KEY) !== null) return;
  } catch { return; }

  const now = new Date();
  const firstAt = new Date(now.getTime() + 90 * 60_000);
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const createdAt = now.toISOString();
  const readingSourceRef = makeReaderRef('book_habits', 6);
  const tasks: PlannerTask[] = [
    {
      id: 'demo_plan_reading_note',
      title: 'Вернуться к заметке: от цели к системе',
      notes: 'Открыть цитату из «Атомных привычек», прочитать связанный комментарий и выбрать один небольшой следующий шаг.',
      dateKey: localDayKey(firstAt),
      time: localTime(firstAt),
      area: 'reading',
      minutes: 15,
      durationUnknown: false,
      important: true,
      energy: 'light',
      reminderMinutes: 15,
      reminderChannel: 'none',
      done: false,
      doneAt: null,
      rewarded: false,
      sourceRef: readingSourceRef,
      sourceLabel: 'Читать · Атомные привычки, сохранённое место',
      workActionId: '',
      createdAt,
    },
    {
      id: 'demo_plan_practice',
      title: 'Проверить одну практику из заметки',
      notes: 'Выбрать один переход на гитаре и позаниматься 15 минут — не обязательно завершать песню.',
      dateKey: localDayKey(tomorrow),
      time: '12:30',
      area: 'learning',
      minutes: 15,
      durationUnknown: false,
      important: false,
      energy: 'light',
      reminderMinutes: 15,
      reminderChannel: 'none',
      done: false,
      doneAt: null,
      rewarded: false,
      sourceRef: readingSourceRef,
      sourceLabel: 'Книга · Атомные привычки',
      workActionId: '',
      createdAt,
    },
  ];
  persist({ ...emptyState(), tasks });
}

export function subscribePlanner(listener: () => void): () => void {
  const onChange = () => listener();
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function requestPlannerTaskOpen(taskId: string): void {
  if (typeof window === 'undefined' || !taskId) return;
  window.dispatchEvent(new CustomEvent(PLANNER_TASK_OPEN_EVENT, { detail: { taskId } }));
}

export function addPlannerTask(
  input: NewPlannerTask,
  options: { openInPlanner?: boolean } = {},
): PlannerTask {
  const state = loadPlannerState();
  const task: PlannerTask = {
    id: uid(),
    title: input.title.trim(),
    notes: input.notes || '',
    dateKey: input.dateKey || localDayKey(),
    time: input.time || '',
    area: input.area || 'focus',
    minutes: input.durationUnknown || input.minutes == null ? null : Math.max(1, Math.min(1440, Number(input.minutes))),
    durationUnknown: input.durationUnknown === true && input.minutes == null,
    important: !!input.important,
    energy: input.energy || 'steady',
    reminderMinutes: Number.isFinite(input.reminderMinutes) ? Number(input.reminderMinutes) : 15,
    reminderChannel: input.reminderChannel || 'none',
    done: false,
    doneAt: null,
    rewarded: false,
    sourceRef: input.sourceRef || '',
    sourceLabel: input.sourceLabel || '',
    workActionId: getLinkedWorkActionId({ workActionId: input.workActionId, sourceRef: input.sourceRef }) || '',
    createdAt: new Date().toISOString(),
  };
  persist({ ...state, tasks: [task, ...state.tasks] });
  if (options.openInPlanner !== false) requestPlannerTaskOpen(task.id);
  return task;
}

export function setPlannerTaskDone(id: string, done: boolean): PlannerState {
  const state = loadPlannerState();
  let points = state.points;
  const tasks = state.tasks.map((task) => {
    if (task.id !== id) return task;
    const reward = done && !task.rewarded;
    if (reward) points += 10;
    return {
      ...task,
      done,
      doneAt: done ? task.doneAt || new Date().toISOString() : null,
      rewarded: task.rewarded || reward,
    };
  });
  const next = { ...state, tasks, points };
  persist(next);
  return next;
}

export function updatePlannerTask(id: string, patch: PlannerTaskPatch): PlannerState {
  const state = loadPlannerState();
  const next = {
    ...state,
    tasks: state.tasks.map((task) => {
      if (task.id !== id) return task;
      const minutes = patch.minutes === undefined
        ? task.minutes
        : patch.minutes === null ? null : Math.max(1, Math.min(1440, Number(patch.minutes)));
      const durationUnknown = patch.durationUnknown === undefined
        ? (patch.minutes === null ? false : task.durationUnknown)
        : !!patch.durationUnknown;
      return {
        ...task,
        ...patch,
        title: patch.title === undefined ? task.title : patch.title.trim(),
        minutes,
        durationUnknown: minutes === null && durationUnknown,
        important: patch.important === undefined ? task.important : !!patch.important,
      };
    }),
  };
  persist(next);
  return next;
}

export function removePlannerTask(id: string): PlannerState {
  const state = loadPlannerState();
  const next = { ...state, tasks: state.tasks.filter((task) => task.id !== id) };
  persist(next);
  return next;
}

export function startFocusSession(taskId: string | null, minutes: number): PlannerState {
  const state = loadPlannerState();
  const next = {
    ...state,
    focusUntil: Date.now() + Math.max(1, Math.min(240, minutes)) * 60_000,
    focusRemainingMs: null,
    focusTaskId: taskId,
  };
  persist(next);
  return next;
}

export function pauseFocusSession(): PlannerState {
  const state = loadPlannerState();
  if (!state.focusUntil) return state;
  const next = {
    ...state,
    focusUntil: null,
    focusRemainingMs: Math.max(0, state.focusUntil - Date.now()),
  };
  persist(next);
  return next;
}

export function resumeFocusSession(): PlannerState {
  const state = loadPlannerState();
  if (state.focusRemainingMs === null) return state;
  if (state.focusRemainingMs <= 0) return finishFocusSession();
  const next = {
    ...state,
    focusUntil: Date.now() + state.focusRemainingMs,
    focusRemainingMs: null,
  };
  persist(next);
  return next;
}

export function stopFocusSession(): PlannerState {
  const state = loadPlannerState();
  const next = { ...state, focusUntil: null, focusRemainingMs: null, focusTaskId: null };
  persist(next);
  return next;
}

export function finishFocusSession(): PlannerState {
  const state = loadPlannerState();
  if (!state.focusUntil && state.focusRemainingMs === null) return state;
  const next = {
    ...state,
    points: state.points + 10,
    focusSessions: state.focusSessions + 1,
    focusUntil: null,
    focusRemainingMs: null,
    focusTaskId: null,
  };
  persist(next);
  return next;
}

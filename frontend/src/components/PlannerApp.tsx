import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpenText,
  CalendarCheck2,
  CalendarDays,
  ChevronDown,
  Check,
  CheckCircle2,
  Clock3,
  Home,
  Lightbulb,
  ListTodo,
  Moon,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Send,
  Smartphone,
  Sparkles,
  Star,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react';
import {
  parseBioEntryRef,
  parseHouseholdChoreRef,
  parseHouseholdNoteRef,
  parseLearningEntryRef,
  parseReaderRef,
  parseReflectionRef,
} from '../crossLinks';
import {
  addPlannerTask,
  finishFocusSession,
  loadPlannerState,
  localDayKey,
  PlannerState,
  PlannerTask,
  plannerDurationLabel,
  ReminderChannel,
  removePlannerTask,
  seedPlannerDemoTasks,
  setPlannerTaskDone,
  startFocusSession,
  stopFocusSession,
  subscribePlanner,
  updatePlannerTask,
  TaskArea,
  TaskEnergy,
} from '../plannerStore';

const AREA_META: Record<TaskArea, { label: string; icon: typeof ListTodo; cls: string }> = {
  focus: { label: 'Главное', icon: Lightbulb, cls: 'text-blue-700 bg-blue-50 border-blue-200' },
  life: { label: 'Жизнь', icon: Sparkles, cls: 'text-violet-700 bg-violet-50 border-violet-200' },
  home: { label: 'Быт', icon: Home, cls: 'text-emerald-700 bg-emerald-50 border-emerald-200' },
  learning: { label: 'Учёба', icon: WandSparkles, cls: 'text-amber-700 bg-amber-50 border-amber-200' },
  reading: { label: 'Чтение', icon: BookOpenText, cls: 'text-sky-700 bg-sky-50 border-sky-200' },
};

const CHANNEL_LABEL: Record<ReminderChannel, string> = {
  none: 'Без напоминания',
  device: 'На устройстве',
  telegram: 'Telegram',
  both: 'Устройство + Telegram',
};
const REMINDER_CHOICES = [
  { value: 0, label: 'В выбранное время' },
  { value: 5, label: 'За 5 минут' },
  { value: 15, label: 'За 15 минут' },
  { value: 30, label: 'За 30 минут' },
  { value: 60, label: 'За 1 час' },
];

const LEVELS = [
  { threshold: 0, name: 'Первый шаг', emoji: '🌱' },
  { threshold: 50, name: 'Своя тропа', emoji: '🪴' },
  { threshold: 150, name: 'Уверенный ритм', emoji: '🌿' },
  { threshold: 350, name: 'Большой маршрут', emoji: '🌳' },
];

function tomorrowKey(): string {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  return localDayKey(d);
}

function formatDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
}

function displayTimeLeft(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function energyLabel(energy: TaskEnergy): string {
  return energy === 'deep' ? 'Глубокий фокус' : energy === 'light' ? 'Лёгкий шаг' : 'Ровный темп';
}

function reminderLabel(task: PlannerTask): string {
  if (task.reminderChannel === 'none') return CHANNEL_LABEL.none;
  const lead = task.reminderMinutes === 0 ? 'в выбранное время' : `за ${task.reminderMinutes} мин`;
  return `${lead} · ${CHANNEL_LABEL[task.reminderChannel]}`;
}

export function PlannerApp({
  notify,
  onOpenReader,
  onOpenBioEntry,
  onOpenReflectionEntry,
  onOpenHouseholdNote,
  onOpenHouseholdChore,
  onOpenLearningEntry,
}: {
  notify: (message: string) => void;
  onOpenReader: (bookId: string, paraIndex: number, highlightId?: string) => void;
  onOpenBioEntry: (entryId: string) => void;
  onOpenReflectionEntry: (entryId: string) => void;
  onOpenHouseholdNote: (noteId: string) => void;
  onOpenHouseholdChore: (choreId: string) => void;
  onOpenLearningEntry: (topicId: string, entryId: string) => void;
}) {
  const [state, setState] = useState<PlannerState>(() => {
    seedPlannerDemoTasks();
    return loadPlannerState();
  });
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [area, setArea] = useState<TaskArea>('focus');
  const [durationChoice, setDurationChoice] = useState('15');
  const [customMinutes, setCustomMinutes] = useState('30');
  const [important, setImportant] = useState(false);
  const [energy, setEnergy] = useState<TaskEnergy>('steady');
  const [taskDateKey, setTaskDateKey] = useState(() => localDayKey());
  const [taskTime, setTaskTime] = useState('09:00');
  const [reminderMinutes, setReminderMinutes] = useState(15);
  const [reminderChannel, setReminderChannel] = useState<ReminderChannel>('none');
  const [showComposer, setShowComposer] = useState(false);
  const [editingTask, setEditingTask] = useState<PlannerTask | null>(null);
  const [selectedTask, setSelectedTask] = useState<PlannerTask | null>(null);
  const [showDone, setShowDone] = useState(false);
  const [now, setNow] = useState(Date.now());

  useEffect(() => subscribePlanner(() => setState(loadPlannerState())), []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (state.focusUntil && state.focusUntil <= now) {
      setState(finishFocusSession());
      notify('Фокус-сессия завершена. Хорошая работа — теперь можно сделать паузу.');
    }
  }, [state.focusUntil, now, notify]);

  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const timers: number[] = [];
    for (const task of state.tasks) {
      if (task.done || !task.time || !['device', 'both'].includes(task.reminderChannel)) continue;
      const due = new Date(`${task.dateKey}T${task.time}:00`).getTime();
      const fireAt = due - Math.max(0, task.reminderMinutes) * 60_000;
      const delay = fireAt - Date.now();
      if (delay < 0 || delay > 2_147_000_000) continue;
      const timer = window.setTimeout(() => {
        const body = task.sourceLabel || task.notes || 'Пора вернуться к этому шагу.';
        try { new Notification(task.title, { body, tag: `lifeos-${task.id}` }); } catch {}
      }, delay);
      timers.push(timer);
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [state.tasks]);

  const today = localDayKey();
  const tomorrow = tomorrowKey();
  const weekEnd = (() => {
    const date = new Date(`${today}T12:00:00`);
    date.setDate(date.getDate() + 7);
    return localDayKey(date);
  })();
  const openTasks = useMemo(
    () => state.tasks.filter((task) => !task.done).sort((a, b) => `${a.dateKey} ${a.time || '99:99'}`.localeCompare(`${b.dateKey} ${b.time || '99:99'}`)),
    [state.tasks]
  );
  const overdueTasks = openTasks.filter((task) => task.dateKey < today);
  const importantTasks = openTasks.filter((task) => task.important);
  const todayTasks = openTasks.filter((task) => task.dateKey === today);
  const tomorrowTasks = openTasks.filter((task) => task.dateKey === tomorrow);
  const soonTasks = openTasks.filter((task) => task.dateKey > tomorrow && task.dateKey <= weekEnd);
  const laterTasks = openTasks.filter((task) => task.dateKey > weekEnd);
  const doneToday = useMemo(
    () => state.tasks.filter((task) => task.done && task.doneAt && localDayKey(new Date(task.doneAt)) === today),
    [state.tasks, today]
  );
  const firstTask = overdueTasks[0] || importantTasks[0] || todayTasks[0] || tomorrowTasks[0] || soonTasks[0] || laterTasks[0] || null;
  const agendaGroups = [
    { id: 'overdue', title: 'Просрочено', hint: 'Перенеси или закрой', tasks: overdueTasks },
    { id: 'today', title: 'Сегодня', hint: formatDate(today), tasks: todayTasks },
    { id: 'tomorrow', title: 'Завтра', hint: formatDate(tomorrow), tasks: tomorrowTasks },
    { id: 'soon', title: 'Ближайшие дни', hint: 'Следующие 7 дней', tasks: soonTasks },
    { id: 'later', title: 'Позже', hint: 'Дальше по датам', tasks: laterTasks },
  ];
  const visibleAgendaGroups = agendaGroups.filter((group) => group.tasks.length > 0);
  const selectedTaskFresh = selectedTask ? state.tasks.find((task) => task.id === selectedTask.id) || selectedTask : null;
  const remainingSeconds = state.focusUntil ? Math.max(0, Math.ceil((state.focusUntil - now) / 1000)) : 0;
  const currentLevel = [...LEVELS].reverse().find((level) => state.points >= level.threshold) || LEVELS[0];
  const nextLevel = LEVELS.find((level) => level.threshold > state.points);
  const levelProgress = nextLevel
    ? Math.min(100, Math.round(((state.points - currentLevel.threshold) / (nextLevel.threshold - currentLevel.threshold)) * 100))
    : 100;
  const totalMinutes = openTasks.filter((task) => task.dateKey === today && typeof task.minutes === 'number').reduce((sum, task) => sum + (task.minutes || 0), 0);

  const resetComposer = () => {
    setTitle('');
    setNotes('');
    setArea('focus');
    setDurationChoice('15');
    setCustomMinutes('30');
    setImportant(false);
    setEnergy('steady');
    setTaskTime('09:00');
    setReminderMinutes(15);
    setReminderChannel('none');
    setEditingTask(null);
  };

  const openNewComposer = () => {
    resetComposer();
    setTaskDateKey(today);
    setShowComposer(true);
  };

  const closeComposer = () => {
    setShowComposer(false);
    resetComposer();
  };

  const beginEditTask = (task: PlannerTask) => {
    setTitle(task.title);
    setNotes(task.notes);
    setArea(task.area);
    const presets = [5, 10, 15, 20, 25, 30, 45, 60, 90, 120];
    setDurationChoice(task.minutes == null ? (task.durationUnknown ? 'unknown' : 'unset') : presets.includes(task.minutes) ? String(task.minutes) : 'custom');
    setCustomMinutes(task.minutes == null ? '30' : String(task.minutes));
    setImportant(task.important);
    setEnergy(task.energy);
    setTaskDateKey(task.dateKey);
    setTaskTime(task.time || '09:00');
    setReminderMinutes(task.reminderMinutes);
    setReminderChannel(task.reminderChannel);
    setEditingTask(task);
    setSelectedTask(null);
    setShowComposer(true);
  };

  const selectReminderChannel = async (channel: ReminderChannel) => {
    setReminderChannel(channel);
    if ((channel === 'device' || channel === 'both') && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      const permission = await Notification.requestPermission().catch(() => 'denied' as NotificationPermission);
      if (permission === 'granted') notify('Уведомления на устройстве разрешены');
      else notify('Разрешение браузерных уведомлений не выдано');
    }
  };

  const submitTask = (event: React.FormEvent) => {
    event.preventDefault();
    if (!title.trim()) return;
    if (!taskDateKey || !taskTime) {
      notify('Укажи дату и время шага');
      return;
    }
    if (reminderChannel !== 'none' && !taskTime) {
      notify('Для напоминания сначала укажи время');
      return;
    }
    const customValue = Number(customMinutes);
    if (durationChoice === 'custom' && (!Number.isFinite(customValue) || customValue < 1 || customValue > 1440)) {
      notify('Укажи длительность от 1 до 1440 минут или выбери «Неизвестно»');
      return;
    }
    const minutes = durationChoice === 'unset' || durationChoice === 'unknown'
      ? null
      : durationChoice === 'custom' ? Math.round(customValue) : Number(durationChoice);
    const patch = {
      title: title.trim(),
      notes: notes.trim(),
      area,
      minutes,
      durationUnknown: durationChoice === 'unknown',
      important,
      energy,
      dateKey: taskDateKey,
      time: taskTime,
      reminderMinutes,
      reminderChannel,
    };
    if (editingTask) {
      setState(updatePlannerTask(editingTask.id, patch));
      notify(`Обновлено: ${patch.title}`);
    } else {
      const task = addPlannerTask(patch);
      setState(loadPlannerState());
      notify(`Добавлено: ${task.title}`);
    }
    setShowComposer(false);
    resetComposer();
  };

  const onToggleTask = (task: PlannerTask) => {
    const next = setPlannerTaskDone(task.id, !task.done);
    setState(next);
    if (!task.done) notify('Шаг засчитан · +10 искр. Можно остановиться на этом.');
  };

  const beginFocus = (task: PlannerTask | null, duration: number) => {
    setState(startFocusSession(task?.id || null, duration));
    notify(task ? `Фокус на «${task.title}» · ${duration} минут` : `Тихая фокус-сессия · ${duration} минут`);
  };

  const moveToToday = (task: PlannerTask) => {
    setState(updatePlannerTask(task.id, { dateKey: today }));
    notify('Перенесено на сегодня — без штрафа.');
  };

  const deleteTask = (task: PlannerTask) => {
    setState(removePlannerTask(task.id));
    setSelectedTask(null);
    notify('Шаг убран из плана');
  };

  const finishTaskFromFocus = () => {
    if (!state.focusTaskId) return;
    setPlannerTaskDone(state.focusTaskId, true);
    stopFocusSession();
    setState(loadPlannerState());
    notify('Задача отмечена. Отличная точка для паузы.');
  };

  const openTaskSource = (task: PlannerTask) => {
    setSelectedTask(null);
    const reader = parseReaderRef(task.sourceRef);
    const bioEntry = parseBioEntryRef(task.sourceRef);
    const reflection = parseReflectionRef(task.sourceRef);
    const householdNote = parseHouseholdNoteRef(task.sourceRef);
    const householdChore = parseHouseholdChoreRef(task.sourceRef);
    const learningEntry = parseLearningEntryRef(task.sourceRef);
    if (reader) onOpenReader(reader.bookId, reader.paraIndex, reader.highlightId);
    else if (bioEntry) onOpenBioEntry(bioEntry.entryId);
    else if (reflection) onOpenReflectionEntry(reflection.entryId);
    else if (householdNote) onOpenHouseholdNote(householdNote.noteId);
    else if (householdChore) onOpenHouseholdChore(householdChore.choreId);
    else if (learningEntry) onOpenLearningEntry(learningEntry.topicId, learningEntry.entryId);
  };

  const startTask = (task: PlannerTask) => {
    beginFocus(task, Math.min(task.minutes ?? 15, 240));
    openTaskSource(task);
  };

  const hasSource = (task: PlannerTask) => !!(
    parseReaderRef(task.sourceRef) || parseBioEntryRef(task.sourceRef) || parseReflectionRef(task.sourceRef) ||
    parseHouseholdNoteRef(task.sourceRef) || parseHouseholdChoreRef(task.sourceRef) || parseLearningEntryRef(task.sourceRef)
  );

  const toggleImportant = (task: PlannerTask) => {
    setState(updatePlannerTask(task.id, { important: !task.important }));
  };

  return (
    <div className="lifeos-planner-shell lifeos-theme-zone flex h-screen w-screen min-w-0 flex-col overflow-hidden">
      <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-3 sm:px-7">
        <div className="mx-auto flex min-w-0 max-w-[1480px] items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl border border-slate-200 bg-slate-50 text-emerald-800"><CalendarDays className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">Планер</h1>
              <p className="truncate text-xs text-slate-500">Сначала ближайшие шаги, остальное — ниже.</p>
            </div>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <div className="hidden items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs text-slate-600 sm:flex">
              <CalendarDays className="h-4 w-4 text-emerald-800" /><span className="capitalize">{formatDate(today)}</span>
            </div>
            <button type="button" onClick={() => showComposer ? closeComposer() : openNewComposer()} className="lifeos-accent-solid inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold shadow-sm transition hover:brightness-95 sm:px-4 sm:text-sm">
              {showComposer ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              {showComposer ? 'Закрыть' : 'Добавить шаг'}
            </button>
          </div>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-3 py-4 sm:px-6 sm:py-5">
        <div className="mx-auto w-full min-w-0 max-w-[1480px]">
          <div className="grid min-w-0 grid-cols-1 gap-4 lg:gap-5 xl:grid-cols-[minmax(0,1.65fr)_minmax(290px,.85fr)]">
            <section className="min-w-0 space-y-4">
              {showComposer && (
                <form onSubmit={submitTask} className="lifeos-surface rounded-3xl border p-4 shadow-sm sm:p-5">
                  <div className="mb-4 flex items-start justify-between gap-3">
                    <div>
                      <div className="text-base font-bold">{editingTask ? 'Изменить шаг' : 'Новый шаг'}</div>
                      <p className="mt-1 text-xs text-slate-500">Название, срок и напоминание можно изменить позже.</p>
                    </div>
                    <span className="lifeos-chip rounded-full px-2.5 py-1 text-[10px] font-semibold">{taskDateKey ? formatDate(taskDateKey) : 'дата не выбрана'}</span>
                  </div>
                  <input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Например: вернуться к заметке и выбрать следующий шаг" className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-emerald-700" />
                  <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Контекст или ссылка на источник — необязательно" rows={2} className="mt-2.5 w-full resize-y rounded-2xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-800 placeholder:text-slate-400 focus:outline-none focus:border-emerald-700" />

                  <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
                    <label className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Дата</span>
                      <input required type="date" min={today} value={taskDateKey} onChange={(event) => setTaskDateKey(event.target.value)} className="w-full bg-transparent text-sm font-semibold text-slate-800 focus:outline-none" aria-label="Дата шага" />
                    </label>
                    <label className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Время</span>
                      <input required type="time" value={taskTime} onChange={(event) => setTaskTime(event.target.value)} className="w-full bg-transparent text-sm font-semibold text-slate-800 focus:outline-none" aria-label="Время шага" />
                    </label>
                    <label className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Напомнить</span>
                      <select value={reminderMinutes} onChange={(event) => setReminderMinutes(Number(event.target.value))} className="w-full bg-transparent text-sm font-semibold text-slate-800 focus:outline-none">
                        {REMINDER_CHOICES.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}
                      </select>
                    </label>
                    <label className="rounded-xl border border-slate-200 bg-white px-3 py-2">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Канал</span>
                      <select value={reminderChannel} onChange={(event) => void selectReminderChannel(event.target.value as ReminderChannel)} className="w-full bg-transparent text-sm font-semibold text-slate-800 focus:outline-none">
                        <option value="none">Без напоминания</option>
                        <option value="device">На устройстве</option>
                        <option value="telegram">Telegram</option>
                        <option value="both">Устройство + Telegram</option>
                      </select>
                    </label>
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <label className="min-w-[220px] rounded-xl border border-slate-200 bg-white px-3 py-2">
                      <span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Сколько займёт · можно не указывать</span>
                      <select aria-label="Оценка времени" value={durationChoice} onChange={(event) => setDurationChoice(event.target.value)} className="w-full bg-transparent text-sm font-semibold text-slate-800 focus:outline-none">
                        <option value="unset">Не указывать</option>
                        <option value="unknown">Неизвестно</option>
                        {[5, 10, 15, 20, 25, 30, 45, 60, 90, 120].map((duration) => <option key={duration} value={String(duration)}>{duration} минут</option>)}
                        <option value="custom">Свой вариант…</option>
                      </select>
                    </label>
                    {durationChoice === 'custom' && <label className="w-32 rounded-xl border border-slate-200 bg-white px-3 py-2"><span className="mb-1 block text-[10px] font-semibold uppercase tracking-wide text-slate-500">Минут</span><input type="number" min={1} max={1440} value={customMinutes} onChange={(event) => setCustomMinutes(event.target.value)} aria-label="Своя оценка времени (мин)" className="w-full bg-transparent text-sm font-semibold text-slate-800 focus:outline-none" /></label>}
                    <select value={area} onChange={(event) => setArea(event.target.value as TaskArea)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none">
                      {Object.entries(AREA_META).map(([id, meta]) => <option key={id} value={id}>{meta.label}</option>)}
                    </select>
                    <select value={energy} onChange={(event) => setEnergy(event.target.value as TaskEnergy)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none">
                      <option value="light">Лёгкий шаг</option><option value="steady">Ровный темп</option><option value="deep">Глубокий фокус</option>
                    </select>
                    <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700"><input type="checkbox" checked={important} onChange={(event) => setImportant(event.target.checked)} className="accent-emerald-800" /> Важное</label>
                    <button type="submit" disabled={!title.trim()} className="ml-auto inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-950 disabled:opacity-40">
                      {editingTask ? 'Сохранить' : 'Добавить'} <ArrowRight className="h-4 w-4" />
                    </button>
                  </div>
                  <p className="mt-3 flex items-start gap-2 text-[11px] leading-relaxed text-slate-500"><Bell className="mt-0.5 h-3.5 w-3.5 shrink-0" />На устройстве — уведомление браузера, пока приложение открыто. Для Telegram нужно подключить бота; выбранный канал сохранится в настройке шага.</p>
                </form>
              )}

              <section className="min-w-0 space-y-3" aria-labelledby="planner-agenda-title">
                <div>
                  <h2 id="planner-agenda-title" className="text-lg font-bold tracking-tight">Ближайшие шаги</h2>
                  <p className="mt-0.5 text-xs text-slate-500">{openTasks.length} открытых · {totalMinutes ? `${totalMinutes} мин сегодня` : 'оценка времени необязательна'}</p>
                </div>
                {visibleAgendaGroups.length > 0 ? (
                  <div className="lifeos-planner-agenda space-y-4" aria-label="Открытые шаги по срокам">
                    {visibleAgendaGroups.map((group) => (
                      <section key={group.id} className="min-w-0" aria-label={`${group.title}: ${group.tasks.length}`}>
                        <div className="mb-2 flex items-center justify-between gap-3 px-1">
                          <div className="min-w-0">
                            <h3 className="text-sm font-bold">{group.title}</h3>
                            <p className="mt-0.5 text-[10px] text-slate-500">{group.hint}</p>
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{group.tasks.length}</span>
                        </div>
                        <div className="space-y-2">
                          {group.tasks.map((task) => <TaskCard key={task.id} task={task} today={today} onToggle={onToggleTask} onDelete={deleteTask} onMoveToToday={moveToToday} onOpen={setSelectedTask} onEdit={beginEditTask} onStart={startTask} onOpenSource={openTaskSource} onToggleImportant={toggleImportant} />)}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : (
                  <div className="lifeos-planner-empty lifeos-surface rounded-2xl border border-dashed p-6 text-center sm:p-8">
                    <h3 className="font-semibold">Пока нет открытых шагов</h3>
                    <p className="mx-auto mt-1 max-w-md text-sm text-slate-500">Добавь шаг кнопкой сверху — он появится здесь в подходящем сроке.</p>
                  </div>
                )}
              </section>

              {doneToday.length > 0 && (
                <div className="pt-1">
                  <button type="button" onClick={() => setShowDone((value) => !value)} className="flex items-center gap-2 text-sm font-semibold text-slate-600 transition hover:text-slate-900"><CheckCircle2 className="h-4 w-4 text-emerald-700" /> Уже сделано сегодня · {doneToday.length} {showDone ? '−' : '+'}</button>
                  {showDone && <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">{doneToday.map((task) => <TaskCard key={task.id} task={task} today={today} onToggle={onToggleTask} onDelete={deleteTask} onMoveToToday={moveToToday} onOpen={setSelectedTask} onEdit={beginEditTask} onStart={startTask} onOpenSource={openTaskSource} onToggleImportant={toggleImportant} />)}</div>}
                </div>
              )}
            </section>

            <aside className="min-w-0 space-y-3" aria-label="Фокус и дополнительные возможности">
              <section className="lifeos-surface rounded-2xl border p-4 sm:p-5">
                <h2 className="flex items-center gap-2 text-base font-bold"><Clock3 className="h-4 w-4 text-emerald-800" /> Фокус</h2>
                {state.focusUntil ? (
                  <div className="mt-4">
                    <div className="text-4xl font-extrabold tracking-tight tabular-nums">{displayTimeLeft(remainingSeconds)}</div>
                    <p className="mt-1 line-clamp-2 text-xs text-slate-500">{state.focusTaskId ? state.tasks.find((task) => task.id === state.focusTaskId)?.title || 'Фокус на выбранном шаге' : 'Свободная сессия'} · можно остановиться в любой момент.</p>
                    <div className="mt-3 flex gap-2">
                      {state.focusTaskId && <button type="button" onClick={finishTaskFromFocus} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-800"><Check className="h-4 w-4" /> Шаг готов</button>}
                      <button type="button" aria-label="Остановить фокус-сессию" title="Остановить фокус-сессию" onClick={() => { setState(stopFocusSession()); notify('Сессия остановлена.'); }} className="rounded-xl bg-slate-100 px-3 py-2 text-slate-700 hover:bg-slate-200"><Pause className="h-4 w-4" /></button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="mt-2 text-xs leading-relaxed text-slate-500">Начни с 15 минут. Этого достаточно, а завершить раньше — нормально.</p>
                    <button type="button" onClick={() => beginFocus(firstTask, 15)} className="lifeos-accent-solid mt-3 inline-flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold shadow-sm transition hover:brightness-95">
                      <Play className="h-4 w-4 fill-current" /> Фокус на 15 минут
                    </button>
                    <details className="group mt-2">
                      <summary className="flex cursor-pointer list-none items-center gap-2 text-xs font-semibold text-slate-600 [&::-webkit-details-marker]:hidden">
                        Другие интервалы <ChevronDown className="h-4 w-4 text-slate-500 transition group-open:rotate-180" />
                      </summary>
                      <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-5">
                        {[5, 25, 45, 60, 90].map((duration) => <button type="button" key={duration} onClick={() => beginFocus(firstTask, duration)} className="rounded-lg border border-slate-200 bg-slate-50 py-2 text-xs font-bold transition hover:border-emerald-700 hover:text-emerald-800">{duration}<span className="block text-[9px] font-medium text-slate-500">мин</span></button>)}
                      </div>
                    </details>
                  </>
                )}
                <div className="mt-3 border-t border-slate-200 pt-2 text-[11px] text-slate-500">Сессий завершено · <strong className="tabular-nums text-slate-800">{state.focusSessions}</strong></div>
              </section>

              <details className="lifeos-surface group rounded-2xl border p-4">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                  <Sparkles className="h-4 w-4 text-emerald-800" /> Дополнительно
                  <ChevronDown className="ml-auto h-4 w-4 text-slate-500 transition group-open:rotate-180" />
                </summary>
                <div className="mt-3">
                  <div className="flex items-center justify-between gap-3">
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-[.12em] text-emerald-800">Мягкий прогресс</div>
                      <div className="mt-1 text-sm font-bold">{currentLevel.emoji} {currentLevel.name}</div>
                    </div>
                    <div className="text-right"><strong className="block text-xl tabular-nums">{state.points}</strong><span className="text-[10px] text-slate-500">баллов</span></div>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-emerald-800 transition-all" style={{ width: `${levelProgress}%` }} /></div>
                  <p className="mt-1 text-[10px] text-slate-500">{nextLevel ? `${nextLevel.threshold - state.points} до «${nextLevel.name}»` : 'Можно выбрать новый ориентир.'}</p>
                  <div className="mt-3 space-y-2 border-t border-slate-200 pt-3 text-[11px] leading-relaxed text-slate-500">
                    <p className="flex gap-2"><Smartphone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-800" /> Уведомления устройства работают, пока приложение открыто.</p>
                    <p className="flex gap-2"><Send className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-800" /> Для Telegram нужно подключить бота.</p>
                    <p className="flex gap-2"><Moon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-800" /> Дату, время и канал напоминания можно менять в шаге.</p>
                  </div>
                </div>
              </details>
            </aside>
          </div>
        </div>
      </main>

      {selectedTaskFresh && (
          <TaskDetailDialog
          task={selectedTaskFresh}
          onClose={() => setSelectedTask(null)}
          onEdit={() => beginEditTask(selectedTaskFresh)}
          onOpenSource={() => openTaskSource(selectedTaskFresh)}
          onToggle={() => onToggleTask(selectedTaskFresh)}
          onDelete={() => deleteTask(selectedTaskFresh)}
          onStart={() => { setSelectedTask(null); startTask(selectedTaskFresh); }}
        />
      )}
    </div>
  );
}

function TaskCard({ task, today, onToggle, onDelete, onMoveToToday, onOpen, onEdit, onStart, onOpenSource, onToggleImportant }: {
  task: PlannerTask;
  today: string;
  onToggle: (task: PlannerTask) => void;
  onDelete: (task: PlannerTask) => void;
  onMoveToToday: (task: PlannerTask) => void;
  onOpen: (task: PlannerTask) => void;
  onEdit: (task: PlannerTask) => void;
  onStart: (task: PlannerTask) => void;
  onOpenSource: (task: PlannerTask) => void;
  onToggleImportant: (task: PlannerTask) => void;
}) {
  const area = AREA_META[task.area] || AREA_META.focus;
  const Icon = area.icon;
  const readerRef = parseReaderRef(task.sourceRef);
  const bioRef = parseBioEntryRef(task.sourceRef);
  const reflectionRef = parseReflectionRef(task.sourceRef);
  const householdNoteRef = parseHouseholdNoteRef(task.sourceRef);
  const householdChoreRef = parseHouseholdChoreRef(task.sourceRef);
  const learningEntryRef = parseLearningEntryRef(task.sourceRef);
  const fromEarlier = task.dateKey < today && !task.done;
  return (
    <article className={`lifeos-surface rounded-2xl border p-4 transition ${task.done ? 'opacity-70' : 'hover:border-emerald-800/40 hover:shadow-sm'}`}>
      <div className="flex items-start gap-3">
        <button type="button" onClick={() => onToggle(task)} aria-label={task.done ? 'Вернуть шаг в план' : 'Отметить как выполненный'} className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-lg border-2 transition ${task.done ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 text-transparent hover:border-emerald-700'}`}>
          {task.done && <Check className="h-4 w-4" />}
        </button>
        <div className="min-w-0 flex-1">
          <button type="button" onClick={() => onOpen(task)} className="block w-full rounded-lg text-left text-sm font-semibold leading-snug text-slate-900 hover:text-emerald-800 focus-visible:ring-2 focus-visible:ring-emerald-700">{task.title}</button>
          {task.notes && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{task.notes}</p>}
          <div className="mt-2.5 flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-bold ${area.cls}`}><Icon className="h-3 w-3" />{area.label}</span>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500"><Clock3 className="h-3 w-3" />{task.time ? `${task.time} · ${plannerDurationLabel(task)}` : plannerDurationLabel(task)}</span>
            {task.important && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-800"><Star className="h-3 w-3 fill-current" />Важно</span>}
            {task.sourceLabel && <span className="max-w-[260px] truncate rounded-full border border-emerald-900/10 bg-emerald-900/[.06] px-2 py-1 text-[10px] font-medium text-emerald-900">{task.sourceLabel}</span>}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {(readerRef || bioRef || reflectionRef || householdNoteRef || householdChoreRef || learningEntryRef) && <button type="button" onClick={() => onOpenSource(task)} className="lifeos-accent-text inline-flex items-center gap-1 text-xs font-semibold hover:underline"><BookOpenText className="h-3.5 w-3.5" />{readerRef ? 'Открыть в читалке' : bioRef || reflectionRef || learningEntryRef ? 'Открыть заметку' : 'Открыть в разделе'}<ArrowRight className="h-3 w-3" /></button>}
            {!task.done && <button type="button" onClick={() => onStart(task)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-900 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-950"><Play className="h-3 w-3 fill-current" /> Начать · {Math.min(task.minutes ?? 15, 240)} мин</button>}
          </div>
        </div>
        <details className="relative shrink-0">
          <summary aria-label="Действия с задачей" title="Действия с задачей" className="flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
            <MoreHorizontal className="h-5 w-5" />
          </summary>
          <div className="absolute right-0 top-full z-20 mt-1 w-48 rounded-xl border border-slate-200 bg-white p-1 shadow-lg">
            <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onToggleImportant(task); }} className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50">
              <Star className={`h-4 w-4 ${task.important ? 'fill-current text-amber-700' : 'text-slate-500'}`} /> {task.important ? 'Убрать из важного' : 'Отметить важным'}
            </button>
            {fromEarlier && <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onMoveToToday(task); }} title="Перенести на сегодня" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"><CalendarDays className="h-4 w-4" /> Перенести на сегодня</button>}
            <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onEdit(task); }} title="Редактировать шаг" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-50"><Pencil className="h-4 w-4" /> Редактировать</button>
            <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onDelete(task); }} title="Убрать из плана" className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-rose-700 hover:bg-rose-50"><Trash2 className="h-4 w-4" /> Убрать из плана</button>
          </div>
        </details>
      </div>
    </article>
  );
}

function TaskDetailDialog({ task, onClose, onEdit, onOpenSource, onToggle, onDelete, onStart }: {
  task: PlannerTask;
  onClose: () => void;
  onEdit: () => void;
  onOpenSource: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onStart: () => void;
}) {
  const area = AREA_META[task.area] || AREA_META.focus;
  const Icon = area.icon;
  const hasSource = !!(parseReaderRef(task.sourceRef) || parseBioEntryRef(task.sourceRef) || parseReflectionRef(task.sourceRef) || parseHouseholdNoteRef(task.sourceRef) || parseHouseholdChoreRef(task.sourceRef) || parseLearningEntryRef(task.sourceRef));
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="planner-task-title" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="lifeos-surface w-full max-w-xl rounded-3xl border p-5 shadow-2xl sm:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="lifeos-accent-text flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.15em]"><CalendarCheck2 className="h-3.5 w-3.5" /> Шаг плана</div>
            <h2 id="planner-task-title" className="mt-2 text-xl font-bold leading-snug">{task.title}</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Закрыть просмотр" className="rounded-xl p-2 text-slate-500 hover:bg-slate-100"><X className="h-4 w-4" /></button>
        </div>
        {task.notes && <p className="mt-4 whitespace-pre-wrap text-sm leading-relaxed text-slate-600">{task.notes}</p>}
        <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          <DetailField icon={CalendarDays} label="Когда" value={`${formatDate(task.dateKey)} · ${task.time || 'время не выбрано'}`} />
          <DetailField icon={Clock3} label="Оценка" value={`${plannerDurationLabel(task)} · ${energyLabel(task.energy)}`} />
          <DetailField icon={Bell} label="Напоминание" value={reminderLabel(task)} />
          <DetailField icon={Lightbulb} label="Область" value={area.label} />
        </div>
        {task.sourceLabel && (
          <div className="mt-4 rounded-2xl border border-emerald-900/10 bg-emerald-900/[.05] p-3">
            <div className="text-[10px] font-bold uppercase tracking-wide text-emerald-900">Контекст</div>
            <div className="mt-1 text-sm font-semibold text-slate-800">{task.sourceLabel}</div>
            {hasSource && <button type="button" onClick={onOpenSource} className="lifeos-accent-text mt-2 inline-flex items-center gap-1.5 text-xs font-semibold hover:underline"><BookOpenText className="h-3.5 w-3.5" /> Открыть источник <ArrowRight className="h-3.5 w-3.5" /></button>}
          </div>
        )}
        <div className="mt-6 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-4">
          <button type="button" onClick={onToggle} className="inline-flex items-center gap-2 rounded-xl bg-emerald-900 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-950">{task.done ? <CheckCircle2 className="h-4 w-4" /> : <Check className="h-4 w-4" />}{task.done ? 'Вернуть в план' : 'Отметить готовым'}</button>
          {!task.done && <button type="button" onClick={onStart} className="inline-flex items-center gap-2 rounded-xl bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-900"><Play className="h-3.5 w-3.5 fill-current" /> Начать · {Math.min(task.minutes ?? 15, 240)} мин</button>}
          <button type="button" onClick={onEdit} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Pencil className="h-3.5 w-3.5" /> Редактировать</button>
          <button type="button" onClick={onDelete} className="ml-auto inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50"><Trash2 className="h-3.5 w-3.5" /> Удалить</button>
        </div>
      </section>
    </div>
  );
}

function DetailField({ icon: Icon, label, value }: { icon: React.ElementType; label: string; value: string }) {
  return <div className="rounded-xl border border-slate-200 bg-slate-50 p-3"><div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wide text-slate-500"><Icon className="h-3.5 w-3.5 text-emerald-800" />{label}</div><div className="mt-1.5 text-xs font-semibold leading-relaxed text-slate-800">{value}</div></div>;
}

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Bell,
  BookOpenText,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  Clock3,
  FolderKanban,
  Home,
  Lightbulb,
  ListTodo,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  StopCircle,
  Plus,
  Send,
  Smartphone,
  Sparkles,
  Trash2,
  WandSparkles,
  X,
} from 'lucide-react';
import { getLinkedWorkActionId } from '../crossLinks';
import {
  parseBioEntryRef,
  parseHouseholdChoreRef,
  parseHouseholdNoteRef,
  parseLearningEntryRef,
  parseReaderRef,
  parseReflectionRef,
  parseWorkActionRef,
} from '../crossLinks';
import {
  addPlannerTask,
  finishFocusSession,
  loadPlannerState,
  localDayKey,
  PlannerState,
  PlannerTask,
  PlannerView,
  plannerDurationLabel,
  pauseFocusSession,
  ReminderChannel,
  removePlannerTask,
  resumeFocusSession,
  setPlannerTaskDone,
  startFocusSession,
  stopFocusSession,
  subscribePlanner,
  TaskArea,
  TaskEnergy,
  updatePlannerTask,
} from '../plannerStore';
import {
  addWorkAction,
  loadWorkState,
  setWorkActionDone,
  subscribeWork,
  updateWorkAction,
  WorkAction,
  WorkState,
} from '../workStore';

const AREA_META: Record<TaskArea, { label: string; icon: typeof ListTodo }> = {
  focus: { label: 'Главное', icon: Lightbulb },
  life: { label: 'Жизнь', icon: Sparkles },
  home: { label: 'Быт', icon: Home },
  learning: { label: 'Учёба', icon: WandSparkles },
  reading: { label: 'Чтение', icon: BookOpenText },
};

const REMINDER_CHOICES = [
  { value: 0, label: 'В выбранное время' },
  { value: 5, label: 'За 5 минут' },
  { value: 15, label: 'За 15 минут' },
  { value: 30, label: 'За 30 минут' },
  { value: 60, label: 'За 1 час' },
];

type PlannerForm = {
  title: string;
  notes: string;
  area: TaskArea;
  durationChoice: string;
  customMinutes: string;
  important: boolean;
  energy: TaskEnergy;
  dateKey: string;
  time: string;
  reminderMinutes: number;
  reminderChannel: ReminderChannel;
  workProjectId: string;
};

const freshForm = (): PlannerForm => ({
  title: '',
  notes: '',
  area: 'focus',
  durationChoice: 'unset',
  customMinutes: '30',
  important: false,
  energy: 'steady',
  dateKey: localDayKey(),
  time: '',
  reminderMinutes: 15,
  reminderChannel: 'none',
  workProjectId: '',
});

function formatDate(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
}

function compactDate(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
}

function displayTimeLeft(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

function reminderLabel(task: PlannerTask): string {
  if (task.reminderChannel === 'none') return 'Без напоминания';
  const channel = task.reminderChannel === 'device' ? 'Устройство' : task.reminderChannel === 'telegram' ? 'Telegram · не подключён' : 'Устройство + Telegram · Telegram не подключён';
  const lead = task.reminderMinutes === 0 ? 'в выбранное время' : `за ${task.reminderMinutes} мин`;
  return `${lead} · ${channel}`;
}

function durationChoice(task: PlannerTask): string {
  const presets = [5, 10, 15, 20, 25, 30, 45, 60, 90, 120];
  if (task.minutes == null) return task.durationUnknown ? 'unknown' : 'unset';
  return presets.includes(task.minutes) ? String(task.minutes) : 'custom';
}

export function PlannerApp({
  notify,
  onOpenReader,
  onOpenBioEntry,
  onOpenReflectionEntry,
  onOpenHouseholdNote,
  onOpenHouseholdChore,
  onOpenLearningEntry,
  onOpenWorkAction,
  requestedTask,
  onTaskRequestConsumed,
  requestedView,
  onViewRequestConsumed,
}: {
  notify: (message: string) => void;
  onOpenReader: (bookId: string, paraIndex: number, highlightId?: string) => void;
  onOpenBioEntry: (entryId: string) => void;
  onOpenReflectionEntry: (entryId: string) => void;
  onOpenHouseholdNote: (noteId: string) => void;
  onOpenHouseholdChore: (choreId: string) => void;
  onOpenLearningEntry: (topicId: string, entryId: string) => void;
  onOpenWorkAction: (actionId: string) => void;
  requestedTask?: { taskId: string; seq: number } | null;
  onTaskRequestConsumed?: () => void;
  requestedView?: { view: PlannerView; seq: number } | null;
  onViewRequestConsumed?: () => void;
}) {
  const [state, setState] = useState<PlannerState>(() => loadPlannerState());
  const [workState, setWorkState] = useState<WorkState>(() => loadWorkState());
  const [view, setView] = useState<PlannerView>('today');
  const [showComposer, setShowComposer] = useState(true);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const composerRef = useRef<HTMLFormElement | null>(null);
  const [editingTask, setEditingTask] = useState<PlannerTask | null>(null);
  const [form, setForm] = useState<PlannerForm>(() => freshForm());
  const [now, setNow] = useState(Date.now());

  useEffect(() => subscribePlanner(() => setState(loadPlannerState())), []);
  useEffect(() => subscribeWork(() => setWorkState(loadWorkState())), []);
  useEffect(() => {
    if (!requestedView) return;
    setView(requestedView.view);
    setShowComposer(false);
    setEditingTask(null);
    setShowAdvanced(false);
    setForm(freshForm());
    onViewRequestConsumed?.();
    // Requests are sequence-keyed so selecting the same dashboard card twice still works.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedView?.seq]);
  useEffect(() => {
    if (!state.focusUntil) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [state.focusUntil]);

  useEffect(() => {
    if (state.focusUntil && state.focusUntil <= now) {
      setState(finishFocusSession());
      notify('Фокус-сессия завершена. Можно сделать паузу.');
    }
  }, [state.focusUntil, now, notify]);

  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const projectActionIds = new Set(workState.actions.filter((action) => action.projectId).map((action) => action.id));
    const timers: number[] = [];
    for (const task of state.tasks) {
      const linkedActionId = getLinkedWorkActionId(task);
      if (linkedActionId && projectActionIds.has(linkedActionId)) continue;
      if (task.done || !task.time || !['device', 'both'].includes(task.reminderChannel)) continue;
      const due = new Date(`${task.dateKey}T${task.time}:00`).getTime();
      const fireAt = due - Math.max(0, task.reminderMinutes) * 60_000;
      const delay = fireAt - Date.now();
      if (delay < 0 || delay > 2_147_000_000) continue;
      const timer = window.setTimeout(() => {
        try { new Notification(task.title, { body: task.sourceLabel || task.notes || 'Пора вернуться к этому шагу.', tag: `lifeos-${task.id}` }); } catch {}
      }, delay);
      timers.push(timer);
    }
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [state.tasks, workState.actions]);

  const today = localDayKey();
  const projectActionIds = useMemo(
    () => new Set(workState.actions.filter((action) => !!action.projectId).map((action) => action.id)),
    [workState.actions],
  );
  const focusPanelState = useMemo(() => ({
    ...state,
    tasks: state.tasks.filter((task) => {
      const actionId = getLinkedWorkActionId(task);
      return !actionId || !projectActionIds.has(actionId);
    }),
  }), [state, projectActionIds]);
  const openTasks = useMemo(() => state.tasks.filter((task) => {
    const actionId = getLinkedWorkActionId(task);
    return !task.done && (!actionId || !projectActionIds.has(actionId));
  }).sort((a, b) => `${a.dateKey} ${a.time || '99:99'}`.localeCompare(`${b.dateKey} ${b.time || '99:99'}`)), [state.tasks, projectActionIds]);
  const overdueTasks = openTasks.filter((task) => task.dateKey < today);
  const todayTasks = openTasks.filter((task) => task.dateKey === today);
  const upcomingTasks = openTasks.filter((task) => task.dateKey > today);
  const doneTasks = useMemo(() => state.tasks.filter((task) => {
    const actionId = getLinkedWorkActionId(task);
    return task.done && (!actionId || !projectActionIds.has(actionId));
  }).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || '')), [state.tasks, projectActionIds]);
  const doneToday = doneTasks.filter((task) => task.doneAt && localDayKey(new Date(task.doneAt)) === today);
  const visibleDoneTasks = view === 'doneToday' ? doneToday : doneTasks;
  const firstTodayTask = overdueTasks[0] || todayTasks[0] || null;
  const taskGroups = useMemo(() => {
    const groups = new Map<string, PlannerTask[]>();
    for (const task of upcomingTasks) groups.set(task.dateKey, [...(groups.get(task.dateKey) || []), task]);
    return [...groups.entries()];
  }, [upcomingTasks]);
  const remainingSeconds = state.focusUntil !== null
    ? Math.max(0, Math.ceil((state.focusUntil - now) / 1000))
    : state.focusRemainingMs !== null
      ? Math.max(0, Math.ceil(state.focusRemainingMs / 1000))
      : 0;

  const updateForm = (patch: Partial<PlannerForm>) => setForm((current) => ({ ...current, ...patch }));

  const openNewComposer = () => {
    setForm(freshForm());
    setEditingTask(null);
    setShowAdvanced(false);
    setShowComposer(true);
  };

  const closeComposer = () => {
    setShowComposer(false);
    setEditingTask(null);
    setShowAdvanced(false);
    setForm(freshForm());
  };

  const beginEditTask = (task: PlannerTask) => {
    const workActionId = getLinkedWorkActionId(task) || '';
    const linkedWorkAction = workState.actions.find((action) => action.id === workActionId);
    setForm({
      title: task.title,
      notes: task.notes,
      area: task.area,
      durationChoice: durationChoice(task),
      customMinutes: String(task.minutes ?? 30),
      important: task.important,
      energy: task.energy,
      dateKey: task.dateKey || today,
      time: task.time || '',
      reminderMinutes: task.reminderMinutes,
      reminderChannel: task.reminderChannel,
      workProjectId: linkedWorkAction?.projectId || '',
    });
    setEditingTask(task);
    setShowAdvanced(true);
    setShowComposer(true);
    window.requestAnimationFrame(() => composerRef.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }));
  };

  useEffect(() => {
    if (!requestedTask) return;
    const latest = loadPlannerState();
    const task = latest.tasks.find((item) => item.id === requestedTask.taskId);
    setState(latest);
    if (task) {
      setView(task.dateKey < today ? 'overdue' : task.dateKey === today ? 'today' : 'upcoming');
      beginEditTask(task);
    } else {
      notify('Добавленная запись больше не найдена в Планере.');
    }
    onTaskRequestConsumed?.();
    // The request is sequence-keyed so opening the same task twice still works.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedTask?.seq]);

  const selectReminderChannel = async (channel: ReminderChannel) => {
    updateForm({ reminderChannel: channel });
    if ((channel === 'device' || channel === 'both') && typeof Notification !== 'undefined' && Notification.permission === 'default') {
      const permission = await Notification.requestPermission().catch(() => 'denied' as NotificationPermission);
      notify(permission === 'granted' ? 'Уведомления на устройстве разрешены' : 'Разрешение браузерных уведомлений не выдано');
    }
  };

  const currentLinkedWorkActionId = editingTask ? getLinkedWorkActionId(editingTask) : null;
  const currentLinkedWorkAction = currentLinkedWorkActionId
    ? workState.actions.find((action) => action.id === currentLinkedWorkActionId) || null
    : null;

  const submitTask = (event: React.FormEvent) => {
    event.preventDefault();
    if (!form.title.trim()) return;
    if (!form.workProjectId && !form.dateKey) {
      notify('Укажи день для этого шага');
      return;
    }
    const customValue = Number(form.customMinutes);
    if (!form.workProjectId && form.durationChoice === 'custom' && (!Number.isFinite(customValue) || customValue < 1 || customValue > 1440)) {
      notify('Укажи длительность от 1 до 1440 минут');
      return;
    }
    const minutes = form.durationChoice === 'unset' || form.durationChoice === 'unknown'
      ? null
      : form.durationChoice === 'custom' ? Math.round(customValue) : Number(form.durationChoice);
    const patch = {
      title: form.title.trim(),
      notes: form.notes.trim(),
      area: form.area,
      minutes,
      durationUnknown: form.durationChoice === 'unknown',
      important: form.important,
      energy: form.energy,
      dateKey: form.dateKey,
      time: form.time,
      reminderMinutes: form.reminderMinutes,
      reminderChannel: form.reminderChannel,
    };

    const latestPlanner = loadPlannerState();
    let linkedAction = currentLinkedWorkAction;
    if (!linkedAction && form.workProjectId) {
      const normalizedTitle = form.title.trim().toLocaleLowerCase('ru');
      linkedAction = workState.actions.find((action) =>
        action.projectId === form.workProjectId && !action.done && action.title.trim().toLocaleLowerCase('ru') === normalizedTitle
      ) || null;
    }

    if (linkedAction && form.workProjectId) {
      updateWorkAction(linkedAction.id, {
        title: patch.title,
        notes: patch.notes,
        projectId: form.workProjectId,
      });
      const linkedTasks = latestPlanner.tasks.filter((task) => getLinkedWorkActionId(task) === linkedAction.id);
      const linkedTaskIds = new Set(linkedTasks.map((task) => task.id));
      const projectLabel = `Проект · ${workState.projects.find((project) => project.id === form.workProjectId)?.title || 'без названия'}`;
      linkedTasks.forEach((task) => {
        const oldWorkSource = parseWorkActionRef(task.sourceRef)?.actionId === linkedAction.id;
        const sourceRef = oldWorkSource ? '' : task.sourceRef;
        updatePlannerTask(task.id, {
          title: patch.title,
          notes: patch.notes,
          workActionId: linkedAction!.id,
          sourceRef,
          sourceLabel: sourceRef ? task.sourceLabel : projectLabel,
        });
      });
      if (editingTask && !linkedTaskIds.has(editingTask.id)) {
        const oldWorkSource = parseWorkActionRef(editingTask.sourceRef)?.actionId === linkedAction.id;
        const sourceRef = oldWorkSource ? '' : editingTask.sourceRef;
        setState(updatePlannerTask(editingTask.id, {
          ...patch,
          workActionId: linkedAction.id,
          sourceRef,
          sourceLabel: sourceRef ? editingTask.sourceLabel : projectLabel,
        }));
      } else {
        setState(loadPlannerState());
      }
      setWorkState(loadWorkState());
      closeComposer();
      notify('Шаг сохранён только в проекте — отдельная запись в Планере не показывается');
      onOpenWorkAction(linkedAction.id);
      return;
    }

    if (form.workProjectId) {
      const createdAction = addWorkAction({
        title: patch.title,
        notes: patch.notes,
        projectId: form.workProjectId,
      });
      if (editingTask) {
        const oldWorkSource = parseWorkActionRef(editingTask.sourceRef);
        const sourceRef = oldWorkSource ? '' : editingTask.sourceRef;
        setState(updatePlannerTask(editingTask.id, {
          ...patch,
          workActionId: createdAction.id,
          sourceRef,
          sourceLabel: sourceRef ? editingTask.sourceLabel : `Проект · ${workState.projects.find((project) => project.id === form.workProjectId)?.title || 'без названия'}`,
        }));
      } else {
        setState(loadPlannerState());
      }
      setWorkState(loadWorkState());
      closeComposer();
      notify('Шаг добавлен только в проект, без копии в Планере');
      onOpenWorkAction(createdAction.id);
      return;
    }

    if (linkedAction) {
      const duplicate = latestPlanner.tasks.find((task) =>
        task.id !== editingTask?.id && !task.done && getLinkedWorkActionId(task) === linkedAction!.id
      );
      if (duplicate) {
        beginEditTask(duplicate);
        setView(duplicate.dateKey < today ? 'overdue' : duplicate.dateKey === today ? 'today' : 'upcoming');
        notify('Это дело уже связано с Планером. Открыла существующую запись вместо создания копии.');
        return;
      }

      updateWorkAction(linkedAction.id, {
        title: patch.title,
        notes: patch.notes,
        projectId: null,
      });
      setWorkState(loadWorkState());
      const oldWorkSource = editingTask ? parseWorkActionRef(editingTask.sourceRef)?.actionId === linkedAction.id : false;
      const sourceRef = oldWorkSource ? '' : editingTask?.sourceRef || '';
      const sourceLabel = !sourceRef ? 'Дело из раздела «Работа»' : editingTask?.sourceLabel || '';
      const linkedPatch = { ...patch, workActionId: linkedAction.id, sourceRef, sourceLabel };

      if (editingTask) {
        setState(updatePlannerTask(editingTask.id, linkedPatch));
        notify('Изменения сохранены; самостоятельное дело связано с Планером');
        closeComposer();
      } else {
        addPlannerTask(linkedPatch, { openInPlanner: false });
        setState(loadPlannerState());
        setForm(freshForm());
        setShowAdvanced(false);
        setShowComposer(true);
        notify('Самостоятельное дело связано с Планером');
      }
    } else if (editingTask) {
      setState(updatePlannerTask(editingTask.id, {
        ...patch,
        workActionId: currentLinkedWorkActionId || '',
        sourceRef: editingTask.sourceRef,
        sourceLabel: editingTask.sourceLabel,
      }));
      notify('Изменения сохранены');
      closeComposer();
    } else {
      addPlannerTask(patch, { openInPlanner: false });
      setState(loadPlannerState());
      setForm(freshForm());
      setShowAdvanced(false);
      setShowComposer(true);
      notify('Шаг добавлен в план');
    }
    setView(form.dateKey < today ? 'overdue' : form.dateKey === today ? 'today' : 'upcoming');
  };

  const syncWorkAction = (task: PlannerTask, done: boolean) => {
    const workActionId = getLinkedWorkActionId(task);
    if (workActionId) setWorkActionDone(workActionId, done);
  };

  const toggleTask = (task: PlannerTask) => {
    const nextDone = !task.done;
    setState(setPlannerTaskDone(task.id, nextDone));
    syncWorkAction(task, nextDone);
    if (nextDone) notify('Шаг завершён. Можно освободить для него место в голове.');
  };

  const moveToToday = (task: PlannerTask) => {
    setState(updatePlannerTask(task.id, { dateKey: today }));
    setView('today');
    notify('Перенесено на сегодня — без штрафа.');
  };

  const toggleImportant = (task: PlannerTask) => {
    setState(updatePlannerTask(task.id, { important: !task.important }));
  };

  const deleteTask = (task: PlannerTask) => {
    if (!window.confirm(`Убрать «${task.title}» из Планера?`)) return;
    setState(removePlannerTask(task.id));
    notify('Шаг убран из Планера');
  };

  const startFocus = (task: PlannerTask | null, minutes = 15) => {
    setState(startFocusSession(task?.id || null, minutes));
    if (task) openTaskSource(task);
    notify(task ? `Фокус на «${task.title}» · ${minutes} минут` : `Тихий фокус · ${minutes} минут`);
  };

  const finishTaskFromFocus = () => {
    const task = state.tasks.find((item) => item.id === state.focusTaskId);
    if (task) {
      setState(setPlannerTaskDone(task.id, true));
      syncWorkAction(task, true);
    }
    setState(finishFocusSession());
    notify(task ? 'Шаг отмечен готовым. Фокус-сессия завершена.' : 'Фокус-сессия завершена. Можно сделать паузу.');
  };

  const pauseFocus = () => {
    setState(pauseFocusSession());
    notify('Фокус на паузе. Таймер можно продолжить в любой момент.');
  };

  const resumeFocus = () => {
    setState(resumeFocusSession());
    notify('Фокус-сессия продолжена.');
  };

  const stopFocus = () => {
    setState(stopFocusSession());
    notify('Фокус остановлен без завершения шага.');
  };

  const finishFocusOnly = () => {
    setState(finishFocusSession());
    notify('Фокус-сессия завершена.');
  };

  const openTaskSource = (task: PlannerTask) => {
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

  const openLinkedWorkAction = (task: PlannerTask) => {
    const actionId = getLinkedWorkActionId(task);
    if (actionId) onOpenWorkAction(actionId);
  };

  const hasSource = (task: PlannerTask) => !!(
    parseReaderRef(task.sourceRef) || parseBioEntryRef(task.sourceRef) || parseReflectionRef(task.sourceRef) ||
    parseHouseholdNoteRef(task.sourceRef) || parseHouseholdChoreRef(task.sourceRef) || parseLearningEntryRef(task.sourceRef)
  );
  const hasWorkAction = (task: PlannerTask) => !!getLinkedWorkActionId(task);
  const workProjectLabel = (task: PlannerTask) => {
    const actionId = getLinkedWorkActionId(task);
    const action = actionId ? workState.actions.find((item) => item.id === actionId) : null;
    return action?.projectId ? workState.projects.find((project) => project.id === action.projectId)?.title || null : null;
  };

  const viewCounts: Record<PlannerView, number> = { today: todayTasks.length, upcoming: upcomingTasks.length, overdue: overdueTasks.length, done: doneTasks.length, doneToday: doneToday.length };
  const dateDisplay = new Intl.DateTimeFormat('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());

  return (
    <div className="lifeos-planner-v2 lifeos-theme-zone flex h-full min-h-0 w-full flex-col overflow-hidden">
      <header className="lifeos-section-header shrink-0">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <span className="lifeos-section-icon"><CalendarDays className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">Планер</h1>
              <p className="truncate text-xs lifeos-muted">{dateDisplay} · выбери один следующий шаг</p>
            </div>
          </div>
          <button type="button" onClick={() => showComposer ? closeComposer() : openNewComposer()} className="lifeos-primary inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold sm:text-sm">
            {showComposer ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />}{showComposer ? 'Скрыть ввод' : 'Добавить шаг'}
          </button>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-7">
        <div className="mx-auto w-full max-w-6xl">
          <div className="lifeos-planner-intro mb-4 flex flex-wrap items-center gap-2 rounded-2xl border px-4 py-3 sm:px-5">
            <Sparkles className="h-4 w-4 shrink-0 lifeos-accent-text" />
            <p className="text-sm lifeos-muted">План — подсказка, не обязательство. Начни с одного следующего шага.</p>
          </div>

          {showComposer && <form ref={composerRef} onSubmit={submitTask} className="lifeos-planner-form mb-5 rounded-3xl border p-3.5 sm:p-4">
            {editingTask && <div className="mb-3 flex items-center justify-between gap-3">
              <div><p className="lifeos-eyebrow">ИЗМЕНИТЬ ШАГ</p><p className="mt-1 text-sm lifeos-muted">Обнови только те детали, которые важны.</p></div>
              <button type="button" onClick={closeComposer} aria-label="Закрыть форму" className="lifeos-icon-button rounded-lg p-2"><X className="h-4 w-4" /></button>
            </div>}
            <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
              <label className="lifeos-planner-input-wrap block min-w-0 flex-1"><span className="sr-only">Название шага</span><input required maxLength={160} value={form.title} onChange={(event) => updateForm({ title: event.target.value })} placeholder="Какой конкретный шаг нужно сделать?" className="lifeos-planner-title-input" /></label>
              <div className="lifeos-planner-form-actions flex items-center justify-end gap-2">
                <button type="button" onClick={() => setShowAdvanced((open) => !open)} aria-expanded={showAdvanced} className="lifeos-quiet-button inline-flex min-h-[54px] items-center gap-1.5 rounded-xl px-3 text-xs font-semibold"><Sparkles className="h-4 w-4" /><span>{showAdvanced ? 'Скрыть детали' : form.workProjectId ? 'Контекст' : 'Уточнить'}</span></button>
                <button type="submit" disabled={!form.title.trim()} className="lifeos-primary inline-flex min-h-[54px] items-center gap-2 rounded-xl px-4 text-sm font-bold">{form.workProjectId ? 'Сохранить в проект' : editingTask ? 'Сохранить' : 'Добавить'}<ArrowRight className="h-4 w-4" /></button>
              </div>
            </div>
            <div className="lifeos-planner-project-row mt-3">
              <label className="lifeos-planner-project-control">
                <BriefcaseBusiness className="h-4 w-4 shrink-0" />
                <span>Проект</span>
                <select
                  value={form.workProjectId}
                  onChange={(event) => updateForm({ workProjectId: event.target.value })}
                  aria-label="Добавить шаг в проект; шаг будет виден только внутри него"
                >
                  <option value="">Без проекта · в Планере</option>
                  {workState.projects.map((project) => <option key={project.id} value={project.id}>{project.title}{project.status === 'done' ? ' · завершён' : project.status === 'paused' ? ' · пауза' : ''}</option>)}
                </select>
              </label>
              <p className="lifeos-planner-project-hint">{form.workProjectId
                ? (currentLinkedWorkAction
                  ? 'Этот шаг останется только внутри проекта; отдельной записи в Планере не будет.'
                  : 'Новый шаг автоматически появится внутри выбранного проекта и не будет добавлен в Планер.')
                : 'Необязательно: без проекта шаг останется только в Планере.'}</p>
            </div>
            {showAdvanced && <div className="lifeos-advanced-settings mt-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {!form.workProjectId && <>
                  <label className="lifeos-form-field"><span>День</span><input required type="date" value={form.dateKey} onChange={(event) => updateForm({ dateKey: event.target.value })} /></label>
                  <label className="lifeos-form-field"><span>Время <em>необязательно</em></span><input type="time" value={form.time} onChange={(event) => updateForm({ time: event.target.value })} /></label>
                </>}
                <label className="lifeos-form-field sm:col-span-2"><span>{form.workProjectId ? 'Контекст шага' : 'Контекст'} <em>необязательно</em></span><input maxLength={800} value={form.notes} onChange={(event) => updateForm({ notes: event.target.value })} placeholder="Что важно помнить?" /></label>
                {!form.workProjectId && <>
                  <label className="lifeos-form-field"><span>Оценка времени</span><select value={form.durationChoice} onChange={(event) => updateForm({ durationChoice: event.target.value })}><option value="unset">Не указывать</option><option value="unknown">Неизвестно</option>{[5, 10, 15, 20, 25, 30, 45, 60, 90, 120].map((duration) => <option key={duration} value={String(duration)}>{duration} минут</option>)}<option value="custom">Свой вариант…</option></select></label>
                  {form.durationChoice === 'custom' && <label className="lifeos-form-field"><span>Минут</span><input type="number" min={1} max={1440} value={form.customMinutes} onChange={(event) => updateForm({ customMinutes: event.target.value })} /></label>}
                  <label className="lifeos-form-field"><span>Область</span><select value={form.area} onChange={(event) => updateForm({ area: event.target.value as TaskArea })}>{Object.entries(AREA_META).map(([id, item]) => <option key={id} value={id}>{item.label}</option>)}</select></label>
                  <label className="lifeos-form-field"><span>Напоминание</span><select value={form.reminderMinutes} onChange={(event) => updateForm({ reminderMinutes: Number(event.target.value) })}>{REMINDER_CHOICES.map((choice) => <option key={choice.value} value={choice.value}>{choice.label}</option>)}</select></label>
                  <label className="lifeos-form-field"><span>Канал напоминания</span><select value={form.reminderChannel} onChange={(event) => void selectReminderChannel(event.target.value as ReminderChannel)}><option value="none">Без напоминания</option><option value="device">На устройстве</option><option value="telegram" disabled>Telegram · не подключён</option><option value="both" disabled>Устройство + Telegram · Telegram не подключён</option></select></label>
                  <label className="lifeos-form-field"><span>Темп</span><select value={form.energy} onChange={(event) => updateForm({ energy: event.target.value as TaskEnergy })}><option value="light">Лёгкий шаг</option><option value="steady">Ровный темп</option><option value="deep">Глубокий фокус</option></select></label>
                  <label className="lifeos-planner-check"><input type="checkbox" checked={form.important} onChange={(event) => updateForm({ important: event.target.checked })} />Пометить важным</label>
                  <p className="lifeos-reminder-hint sm:col-span-2 xl:col-span-4"><Smartphone className="h-4 w-4 shrink-0" />Уведомления устройства работают, пока приложение открыто. Telegram пока не подключён.</p>
                </>}
              </div>
            </div>}
          </form>}

          <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1.55fr)_minmax(260px,.7fr)]">
            <section className="min-w-0">
              <div className="lifeos-planner-tabs mb-4 flex flex-wrap items-center gap-1 rounded-2xl p-1" role="tablist" aria-label="Планер: фильтр задач">
                {([
                  { id: 'today' as const, label: 'Сегодня' },
                  { id: 'upcoming' as const, label: 'Впереди' },
                  { id: 'overdue' as const, label: 'Просрочено' },
                  { id: 'done' as const, label: 'Готово' },
                ]).map((item) => {
                  const selected = view === item.id || (item.id === 'done' && view === 'doneToday');
                  return <button key={item.id} type="button" role="tab" aria-selected={selected} onClick={() => setView(item.id)} className={`lifeos-planner-tab ${selected ? 'is-active' : ''}`}>{item.label}<span>{viewCounts[item.id]}</span></button>;
                })}
              </div>

              {view === 'today' && <>
                <div className="mb-4 flex items-end justify-between gap-3">
                  <div><h2 className="text-lg font-bold">Сегодня</h2><p className="mt-1 text-sm lifeos-muted">{todayTasks.length ? 'Делай по одному — план можно менять по ходу дня.' : 'В плане нет открытых шагов на сегодня.'}</p></div>
                  <span className="lifeos-small-count">{doneToday.length} готово сегодня</span>
                </div>
                {overdueTasks.length > 0 && <div className="lifeos-form-hint mb-4 flex-wrap justify-between"><span><strong>{overdueTasks.length} просроченных {overdueTasks.length === 1 ? 'шага' : 'шагов'}</strong> — это напоминание, не оценка тебя.</span><button type="button" onClick={() => setView('overdue')} className="lifeos-inline-link">Посмотреть <ArrowRight className="h-3.5 w-3.5" /></button></div>}
                {todayTasks.length > 0 && <TaskGroup title="Твои шаги" hint={formatDate(today)} tasks={todayTasks} today={today} onToggle={toggleTask} onEdit={beginEditTask} onStart={startFocus} onDelete={deleteTask} onMoveToToday={moveToToday} onOpenSource={openTaskSource} onOpenWorkAction={openLinkedWorkAction} onToggleImportant={toggleImportant} hasSource={hasSource} hasWorkAction={hasWorkAction} workProjectLabel={workProjectLabel} />}
                {todayTasks.length === 0 && <EmptyState title="Сегодня можно не спешить" description="Добавь один шаг только если он действительно нужен. Будущие дела и рабочие задачи остаются отдельно." actionLabel="Добавить шаг" onAction={openNewComposer} />}
              </>}

              {view === 'overdue' && <>
                <div className="mb-4"><h2 className="text-lg font-bold">Просроченные шаги</h2><p className="mt-1 text-sm lifeos-muted">Это напоминания, не оценка тебя. Перенеси только то, что всё ещё важно.</p></div>
                {overdueTasks.length ? <TaskGroup title="Можно спокойно пересмотреть" hint="Перенести на сегодня · изменить дату · убрать из плана" tasks={overdueTasks} today={today} onToggle={toggleTask} onEdit={beginEditTask} onStart={startFocus} onDelete={deleteTask} onMoveToToday={moveToToday} onOpenSource={openTaskSource} onOpenWorkAction={openLinkedWorkAction} onToggleImportant={toggleImportant} hasSource={hasSource} hasWorkAction={hasWorkAction} workProjectLabel={workProjectLabel} /> : <EmptyState title="Просроченных шагов нет" description="Отлично. Сегодняшний план — только про то, что актуально сейчас." />}
              </>}

              {view === 'upcoming' && <>
                <div className="mb-4"><h2 className="text-lg font-bold">Впереди</h2><p className="mt-1 text-sm lifeos-muted">Назначенные на другие дни шаги. Сегодняшний список остаётся коротким.</p></div>
                {taskGroups.length ? taskGroups.map(([dateKey, tasks]) => <TaskGroup key={dateKey} title={dateKey === tomorrowKey() ? 'Завтра' : formatDate(dateKey)} hint={`${tasks.length} ${tasks.length === 1 ? 'шаг' : 'шага'}`} tasks={tasks} today={today} onToggle={toggleTask} onEdit={beginEditTask} onStart={startFocus} onDelete={deleteTask} onMoveToToday={moveToToday} onOpenSource={openTaskSource} onOpenWorkAction={openLinkedWorkAction} onToggleImportant={toggleImportant} hasSource={hasSource} hasWorkAction={hasWorkAction} workProjectLabel={workProjectLabel} />) : <EmptyState title="На будущее пока ничего не назначено" description="Не нужно планировать всё заранее. Добавь сюда только то, что действительно должно случиться в другой день." actionLabel="Добавить шаг" onAction={openNewComposer} />}
              </>}

              {(view === 'done' || view === 'doneToday') && <>
                <div className="mb-4"><h2 className="text-lg font-bold">{view === 'doneToday' ? 'Готово сегодня' : 'Завершено'}</h2><p className="mt-1 text-sm lifeos-muted">{view === 'doneToday' ? 'Шаги, завершённые сегодня.' : 'Сделанные шаги остаются доступными, но не мешают сегодняшнему плану.'}</p></div>
                {visibleDoneTasks.length ? <div className="space-y-2">{visibleDoneTasks.map((task) => <TaskCard key={task.id} task={task} today={today} onToggle={toggleTask} onEdit={beginEditTask} onStart={startFocus} onDelete={deleteTask} onMoveToToday={moveToToday} onOpenSource={openTaskSource} onOpenWorkAction={openLinkedWorkAction} onToggleImportant={toggleImportant} hasSource={hasSource} hasWorkAction={hasWorkAction} workProjectLabel={workProjectLabel} />)}</div> : <EmptyState title={view === 'doneToday' ? 'Сегодня пока нет завершённых шагов' : 'Здесь пока пусто'} description="Когда отметишь шаг готовым, он появится здесь." />}
              </>}
            </section>

            <aside className="space-y-3">
              <FocusPanel
                state={focusPanelState}
                remainingSeconds={remainingSeconds}
                firstTask={firstTodayTask}
                onStart={startFocus}
                onPause={pauseFocus}
                onResume={resumeFocus}
                onStop={stopFocus}
                onFinishTask={finishTaskFromFocus}
                onFinishFocus={finishFocusOnly}
                onOpenSource={openTaskSource}
                onOpenWorkAction={openLinkedWorkAction}
                hasSource={hasSource}
                hasWorkAction={hasWorkAction}
                workProjectLabel={workProjectLabel}
              />
              <section className="lifeos-planner-help rounded-2xl border p-4">
                <h3 className="flex items-center gap-2 text-sm font-bold"><Sparkles className="h-4 w-4 lifeos-accent-text" /> Мягкое правило</h3>
                <p className="mt-2 text-sm leading-relaxed lifeos-muted">План — подсказка, не обязательство. Если шаг не подходит на сегодня, перенеси его или оставь на потом.</p>
                {upcomingTasks.length > 0 && <button type="button" onClick={() => setView('upcoming')} className="lifeos-inline-link mt-3">Посмотреть будущее: {upcomingTasks.length} <ArrowRight className="h-3.5 w-3.5" /></button>}
              </section>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}

function tomorrowKey(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  return localDayKey(date);
}

function TaskGroup({
  title,
  hint,
  tasks,
  today,
  onToggle,
  onEdit,
  onStart,
  onDelete,
  onMoveToToday,
  onOpenSource,
  onOpenWorkAction,
  onToggleImportant,
  hasSource,
  hasWorkAction,
  workProjectLabel,
}: {
  title: string;
  hint: string;
  tasks: PlannerTask[];
  today: string;
  onToggle: (task: PlannerTask) => void;
  onEdit: (task: PlannerTask) => void;
  onStart: (task: PlannerTask, minutes?: number) => void;
  onDelete: (task: PlannerTask) => void;
  onMoveToToday: (task: PlannerTask) => void;
  onOpenSource: (task: PlannerTask) => void;
  onOpenWorkAction: (task: PlannerTask) => void;
  onToggleImportant: (task: PlannerTask) => void;
  hasSource: (task: PlannerTask) => boolean;
  hasWorkAction: (task: PlannerTask) => boolean;
  workProjectLabel: (task: PlannerTask) => string | null;
}) {
  return <section className="mb-5" aria-label={`${title}: ${tasks.length}`}>
    <div className="mb-2 flex items-end justify-between gap-3 px-1"><div><h3 className="text-sm font-bold">{title}</h3><p className="mt-0.5 text-xs lifeos-muted">{hint}</p></div><span className="lifeos-small-count">{tasks.length}</span></div>
    <div className="space-y-2">{tasks.map((task) => <TaskCard key={task.id} task={task} today={today} onToggle={onToggle} onEdit={onEdit} onStart={onStart} onDelete={onDelete} onMoveToToday={onMoveToToday} onOpenSource={onOpenSource} onOpenWorkAction={onOpenWorkAction} onToggleImportant={onToggleImportant} hasSource={hasSource} hasWorkAction={hasWorkAction} workProjectLabel={workProjectLabel} />)}</div>
  </section>;
}

function TaskCard({
  task,
  today,
  onToggle,
  onEdit,
  onStart,
  onDelete,
  onMoveToToday,
  onOpenSource,
  onOpenWorkAction,
  onToggleImportant,
  hasSource,
  hasWorkAction,
  workProjectLabel,
}: {
  task: PlannerTask;
  today: string;
  onToggle: (task: PlannerTask) => void;
  onEdit: (task: PlannerTask) => void;
  onStart: (task: PlannerTask, minutes?: number) => void;
  onDelete: (task: PlannerTask) => void;
  onMoveToToday: (task: PlannerTask) => void;
  onOpenSource: (task: PlannerTask) => void;
  onOpenWorkAction: (task: PlannerTask) => void;
  onToggleImportant: (task: PlannerTask) => void;
  hasSource: (task: PlannerTask) => boolean;
  hasWorkAction: (task: PlannerTask) => boolean;
  workProjectLabel: (task: PlannerTask) => string | null;
}) {
  const area = AREA_META[task.area] || AREA_META.focus;
  const AreaIcon = area.icon;
  const projectTitle = workProjectLabel(task);
  const readerRef = parseReaderRef(task.sourceRef);
  const fromEarlier = task.dateKey < today && !task.done;
  const when = `${task.time ? `${task.time} · ` : ''}${task.dateKey === today ? 'Сегодня' : compactDate(task.dateKey)}${task.minutes ? ` · ${plannerDurationLabel(task)}` : ''}`;
  return <article className={`lifeos-task-card rounded-2xl border p-4 transition sm:px-5 ${task.done ? 'is-done' : ''}`}>
    <div className="flex items-start gap-3">
      <button type="button" onClick={() => onToggle(task)} aria-label={task.done ? 'Вернуть шаг в план' : 'Отметить как выполненный'} aria-pressed={task.done} className={`lifeos-check-button mt-0.5 h-6 w-6 shrink-0 rounded-full ${task.done ? 'is-checked' : ''}`}>
        {task.done ? <Check className="h-3.5 w-3.5" /> : <Circle className="h-5 w-5" />}
      </button>
      <div className="min-w-0 flex-1">
        <h4 className={`text-sm font-semibold leading-relaxed sm:text-[15px] ${task.done ? 'line-through opacity-70' : ''}`}>{task.title}</h4>
        {task.notes && <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed lifeos-muted">{task.notes}</p>}
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <span className="lifeos-context-pill"><Clock3 className="h-3.5 w-3.5" />{when}</span>
          {task.important && <span className="lifeos-important-pill">Важно</span>}
          {projectTitle && <span className="lifeos-context-pill max-w-full"><FolderKanban className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{projectTitle}</span></span>}
          {task.sourceLabel && (!projectTitle || task.sourceLabel !== `Проект · ${projectTitle}`) && <span className="lifeos-context-pill max-w-full"><BriefcaseBusiness className="h-3.5 w-3.5 shrink-0" /><span className="truncate">{task.sourceLabel}</span></span>}
        </div>
        {(hasWorkAction(task) || hasSource(task)) && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {hasWorkAction(task) && <button type="button" onClick={() => onOpenWorkAction(task)} title="Открыть связанное дело в разделе «Работа»" className="lifeos-inline-link"><BriefcaseBusiness className="h-3.5 w-3.5" />Открыть дело в «Работе»<ArrowRight className="h-3.5 w-3.5" /></button>}
          {hasSource(task) && <button type="button" onClick={() => onOpenSource(task)} className="lifeos-inline-link">{readerRef ? <BookOpenText className="h-3.5 w-3.5" /> : <AreaIcon className="h-3.5 w-3.5" />}{readerRef ? 'Вернуться к чтению' : 'Открыть источник'}<ArrowRight className="h-3.5 w-3.5" /></button>}
        </div>}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {!task.done && <button type="button" onClick={() => onStart(task, Math.min(task.minutes || 15, 240))} className="lifeos-task-start hidden items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold sm:inline-flex"><Play className="h-3.5 w-3.5 fill-current" />Начать</button>}
        <details className="lifeos-task-menu relative">
          <summary aria-label="Действия с шагом" title="Действия с шагом" className="lifeos-icon-button flex h-9 w-9 cursor-pointer list-none items-center justify-center rounded-lg [&::-webkit-details-marker]:hidden"><MoreHorizontal className="h-5 w-5" /></summary>
          <div className="lifeos-task-menu-panel absolute right-0 top-full z-20 mt-1 w-48 rounded-xl border p-1 shadow-xl">
            <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onEdit(task); }} className="lifeos-task-menu-item"><Pencil className="h-4 w-4" />Изменить</button>
            {fromEarlier && <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onMoveToToday(task); }} className="lifeos-task-menu-item"><CalendarDays className="h-4 w-4" />Перенести на сегодня</button>}
            <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onToggleImportant(task); }} className="lifeos-task-menu-item"><Lightbulb className="h-4 w-4" />{task.important ? 'Убрать отметку «Важно»' : 'Пометить важным'}</button>
            <button type="button" onClick={(event) => { event.currentTarget.closest('details')?.removeAttribute('open'); onDelete(task); }} className="lifeos-task-menu-item is-danger"><Trash2 className="h-4 w-4" />Убрать из Планера</button>
          </div>
        </details>
      </div>
    </div>
    {!task.done && <div className="mt-3 flex gap-2 sm:hidden">
      <button type="button" onClick={() => onStart(task, Math.min(task.minutes || 15, 240))} className="lifeos-task-start inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold"><Play className="h-3.5 w-3.5 fill-current" />Начать</button>
    </div>}
  </article>;
}

function FocusPanel({
  state,
  remainingSeconds,
  firstTask,
  onStart,
  onPause,
  onResume,
  onStop,
  onFinishTask,
  onFinishFocus,
  onOpenSource,
  onOpenWorkAction,
  hasSource,
  hasWorkAction,
  workProjectLabel,
}: {
  state: PlannerState;
  remainingSeconds: number;
  firstTask: PlannerTask | null;
  onStart: (task: PlannerTask | null, minutes?: number) => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onFinishTask: () => void;
  onFinishFocus: () => void;
  onOpenSource: (task: PlannerTask) => void;
  onOpenWorkAction: (task: PlannerTask) => void;
  hasSource: (task: PlannerTask) => boolean;
  hasWorkAction: (task: PlannerTask) => boolean;
  workProjectLabel: (task: PlannerTask) => string | null;
}) {
  const sessionActive = state.focusUntil !== null || state.focusRemainingMs !== null;
  const isPaused = state.focusUntil === null && state.focusRemainingMs !== null;
  const activeTask = state.focusTaskId ? state.tasks.find((task) => task.id === state.focusTaskId) || null : null;
  return <section className="lifeos-focus-panel rounded-2xl border p-4 sm:p-5" aria-label="Таймер тихого фокуса">
    <div className="lifeos-focus-heading">
      <div className="flex items-center gap-2"><Clock3 className="h-4 w-4 lifeos-accent-text" /><h2 className="text-sm font-bold">Тихий фокус</h2></div>
      {sessionActive && <span className={`lifeos-focus-status ${isPaused ? 'is-paused' : ''}`}>{isPaused ? 'На паузе' : 'Идёт'}</span>}
    </div>
    {sessionActive ? <>
      <div className="lifeos-focus-countdown mt-4">
        <span>{isPaused ? 'ОСТАЛОСЬ · ТАЙМЕР НА ПАУЗЕ' : 'ОСТАЛОСЬ В ФОКУС-СЕССИИ'}</span>
        <strong>{displayTimeLeft(remainingSeconds)}</strong>
      </div>
      <div className="lifeos-focus-active-step mt-4">
        <span className="lifeos-eyebrow">ШАГ В ФОКУСЕ</span>
        <strong>{activeTask?.title || 'Фокус без выбранного шага'}</strong>
        {activeTask && workProjectLabel(activeTask) && <span className="lifeos-focus-project"><FolderKanban className="h-3.5 w-3.5" />Проект · {workProjectLabel(activeTask)}</span>}
        {activeTask && <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
          {hasWorkAction(activeTask) && <button type="button" onClick={() => onOpenWorkAction(activeTask)} className="lifeos-inline-link">Открыть дело в «Работе» <ArrowRight className="h-3.5 w-3.5" /></button>}
          {hasSource(activeTask) && <button type="button" onClick={() => onOpenSource(activeTask)} className="lifeos-inline-link">К исходному источнику <ArrowRight className="h-3.5 w-3.5" /></button>}
        </div>}
      </div>
      <div className="lifeos-focus-controls mt-4">
        {activeTask
          ? <button type="button" onClick={onFinishTask} className="lifeos-primary lifeos-focus-finish inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold"><CheckCircle2 className="h-4 w-4" />Завершить шаг</button>
          : <button type="button" onClick={onFinishFocus} className="lifeos-primary lifeos-focus-finish inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold"><CheckCircle2 className="h-4 w-4" />Завершить фокус</button>}
        {isPaused
          ? <button type="button" onClick={onResume} className="lifeos-quiet-button inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold"><Play className="h-4 w-4 fill-current" />Продолжить</button>
          : <button type="button" onClick={onPause} className="lifeos-quiet-button inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-bold"><Pause className="h-4 w-4" />Пауза</button>}
        <button type="button" onClick={onStop} className="lifeos-focus-stop inline-flex items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-xs font-semibold"><StopCircle className="h-4 w-4" />Остановить</button>
      </div>
      <p className="lifeos-focus-explainer mt-3">Пауза сохранит оставшееся время. «Остановить» завершит таймер, не отмечая шаг готовым.</p>
    </> : <>
      <p className="mt-2 text-sm leading-relaxed lifeos-muted">Таймер помогает уделить одному шагу выбранный отрезок времени. Это не дедлайн: его можно поставить на паузу или остановить.</p>
      {firstTask && <div className="lifeos-focus-next-step mt-3"><span>СЛЕДУЮЩИЙ ШАГ</span><strong>{firstTask.title}</strong>{workProjectLabel(firstTask) && <small>Проект · {workProjectLabel(firstTask)}</small>}</div>}
      <button type="button" onClick={() => onStart(firstTask, 15)} className="lifeos-primary mt-4 inline-flex w-full items-center justify-center gap-2 rounded-xl px-3 py-2.5 text-sm font-bold"><Play className="h-4 w-4 fill-current" />Начать фокус · 15 минут</button>
      <details className="lifeos-focus-options mt-3"><summary>Выбрать другой интервал <ChevronDown className="h-4 w-4" /></summary><div className="mt-2 grid grid-cols-3 gap-2">{[5, 25, 45].map((minutes) => <button key={minutes} type="button" onClick={() => onStart(firstTask, minutes)}>{minutes} минут</button>)}</div></details>
    </>}
    {state.focusSessions > 0 && <p className="mt-4 border-t pt-3 text-xs lifeos-muted lifeos-form-divider">Завершено фокус-сессий: {state.focusSessions}</p>}
  </section>;
}

function EmptyState({ title, description, actionLabel, onAction }: { title: string; description: string; actionLabel?: string; onAction?: () => void }) {
  return <div className="lifeos-empty-panel">
    <span className="lifeos-empty-icon"><CheckCircle2 className="h-5 w-5" /></span>
    <h3>{title}</h3><p>{description}</p>
    {actionLabel && onAction && <button type="button" onClick={onAction} className="lifeos-primary mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold"><Plus className="h-4 w-4" />{actionLabel}</button>}
  </div>;
}

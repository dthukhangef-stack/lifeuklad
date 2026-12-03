import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BriefcaseBusiness,
  CalendarDays,
  Check,
  CheckCircle2,
  ChevronDown,
  Circle,
  FolderKanban,
  ListTodo,
  MoreHorizontal,
  Pencil,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import { getLinkedWorkActionId, parseWorkActionRef } from '../crossLinks';
import {
  addPlannerTask,
  loadPlannerState,
  localDayKey,
  requestPlannerTaskOpen,
  PlannerState,
  PlannerTask,
  removePlannerTask,
  setPlannerTaskDone,
  subscribePlanner,
  updatePlannerTask,
} from '../plannerStore';
import {
  addWorkAction,
  addWorkProject,
  loadWorkState,
  ProjectStatus,
  removeWorkAction,
  removeWorkProject,
  setWorkActionDone,
  subscribeWork,
  updateWorkAction,
  updateWorkProject,
  WorkAction,
  WorkProject,
  WorkState,
} from '../workStore';

function getLinkedPlannerTask(actionId: string, tasks: PlannerTask[]): PlannerTask | undefined {
  return tasks.find((task) => !task.done && getLinkedWorkActionId(task) === actionId);
}

function dateLabel(dateKey: string, time: string): string {
  const today = localDayKey();
  const day = dateKey === today
    ? 'Сегодня'
    : new Date(`${dateKey}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' });
  return `${day}${time ? ` · ${time}` : ''}`;
}

const STATUS_LABEL: Record<ProjectStatus, string> = {
  active: 'В работе',
  paused: 'Пауза',
  done: 'Завершён',
};

export function WorkApp({
  notify,
  onOpenPlanner,
  requestedAction,
  onRequestConsumed,
  requestedProject,
  onProjectRequestConsumed,
}: {
  notify: (message: string) => void;
  onOpenPlanner: () => void;
  requestedAction: { actionId: string; seq: number } | null;
  onRequestConsumed: () => void;
  requestedProject: { projectId: string; seq: number } | null;
  onProjectRequestConsumed: () => void;
}) {
  const [work, setWork] = useState<WorkState>(() => loadWorkState());
  const [planner, setPlanner] = useState<PlannerState>(() => loadPlannerState());
  const [section, setSection] = useState<'projects' | 'actions'>('projects');
  const [projectFilter, setProjectFilter] = useState<ProjectStatus>('active');
  const [actionFilter, setActionFilter] = useState<'open' | 'done'>('open');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [projectEditorOpen, setProjectEditorOpen] = useState(false);
  const [actionEditorOpen, setActionEditorOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<WorkProject | null>(null);
  const [editingAction, setEditingAction] = useState<WorkAction | null>(null);
  const [projectTitle, setProjectTitle] = useState('');
  const [projectOutcome, setProjectOutcome] = useState('');
  const [projectDescription, setProjectDescription] = useState('');
  const [projectStatus, setProjectStatus] = useState<ProjectStatus>('active');
  const [actionTitle, setActionTitle] = useState('');
  const [actionNotes, setActionNotes] = useState('');
  const [actionProjectId, setActionProjectId] = useState<string>('');
  const [pendingActionFocus, setPendingActionFocus] = useState<string | null>(null);

  useEffect(() => subscribeWork(() => setWork(loadWorkState())), []);
  useEffect(() => subscribePlanner(() => setPlanner(loadPlannerState())), []);

  useEffect(() => {
    if (!requestedAction) return;
    const action = work.actions.find((item) => item.id === requestedAction.actionId);
    if (action) {
      if (action.projectId) {
        const project = work.projects.find((item) => item.id === action.projectId);
        setSection('projects');
        if (project) setProjectFilter(project.status);
        setSelectedProjectId(action.projectId);
        setActionFilter('open');
      } else if (action.done) {
        setSection('actions');
        setSelectedProjectId(null);
        setActionFilter('done');
      } else {
        setSection('actions');
        setSelectedProjectId(null);
        setActionFilter('open');
      }
      setPendingActionFocus(action.id);
    }
    onRequestConsumed();
  }, [requestedAction?.seq, work.actions, work.projects, onRequestConsumed]);

  useEffect(() => {
    if (!requestedProject) return;
    const project = work.projects.find((item) => item.id === requestedProject.projectId);
    if (project) {
      setSection('projects');
      setProjectFilter(project.status);
      setSelectedProjectId(project.id);
    }
    onProjectRequestConsumed();
  }, [requestedProject?.seq, work.projects, onProjectRequestConsumed]);

  useEffect(() => {
    if (!pendingActionFocus) return;
    const frame = window.requestAnimationFrame(() => {
      document.getElementById(`work-action-${pendingActionFocus}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setPendingActionFocus(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [pendingActionFocus, section, selectedProjectId, work.actions]);

  const selectedProject = selectedProjectId
    ? work.projects.find((project) => project.id === selectedProjectId) || null
    : null;
  const activeProjects = work.projects.filter((project) => project.status === 'active');
  const openActions = work.actions.filter((action) => !action.done);
  const standaloneOpenActions = openActions.filter((action) => !action.projectId);
  const standaloneDoneCount = work.actions.filter((action) => action.done && !action.projectId).length;
  const readyToDo = standaloneOpenActions.filter((action) => !getLinkedPlannerTask(action.id, planner.tasks)).length;
  const projectsForFilter = useMemo(
    () => work.projects.filter((project) => project.status === projectFilter).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [work.projects, projectFilter]
  );
  useEffect(() => {
    if (section !== 'projects') return;
    if (!projectsForFilter.some((project) => project.id === selectedProjectId)) {
      setSelectedProjectId(projectsForFilter[0]?.id ?? null);
    }
  }, [section, projectsForFilter, selectedProjectId]);
  const visibleActions = useMemo(() => {
    if (actionFilter === 'done') return work.actions.filter((action) => action.done && !action.projectId).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
    return standaloneOpenActions;
  }, [work.actions, standaloneOpenActions, actionFilter]);
  const projectForAction = (action: WorkAction) => action.projectId
    ? work.projects.find((project) => project.id === action.projectId) || null
    : null;

  const openProjectEditor = (project?: WorkProject) => {
    setEditingProject(project || null);
    setProjectTitle(project?.title || '');
    setProjectOutcome(project?.outcome || '');
    setProjectDescription(project?.description || '');
    setProjectStatus(project?.status || 'active');
    setProjectEditorOpen(true);
  };

  const saveProject = (event: React.FormEvent) => {
    event.preventDefault();
    if (!projectTitle.trim()) return;
    if (editingProject) {
      setWork(updateWorkProject(editingProject.id, {
        title: projectTitle,
        outcome: projectOutcome,
        description: projectDescription,
        status: projectStatus,
      }));
      setProjectFilter(projectStatus);
      const projectLabel = `Проект · ${projectTitle.trim()}`;
      work.actions.filter((action) => action.projectId === editingProject.id).forEach((action) => {
        planner.tasks.filter((task) => getLinkedWorkActionId(task) === action.id).forEach((task) => {
          const legacyWorkSource = parseWorkActionRef(task.sourceRef)?.actionId === action.id;
          if (!task.sourceRef || legacyWorkSource) updatePlannerTask(task.id, { sourceLabel: projectLabel });
        });
      });
      setPlanner(loadPlannerState());
      notify('Проект обновлён');
    } else {
      const project = addWorkProject({
        title: projectTitle,
        outcome: projectOutcome,
        description: projectDescription,
        status: projectStatus,
      });
      setWork(loadWorkState());
      setProjectFilter(project.status);
      setSelectedProjectId(project.id);
      notify('Проект создан. Добавь к нему ближайшее действие.');
    }
    setProjectEditorOpen(false);
    setEditingProject(null);
  };

  const openActionEditor = (action?: WorkAction, defaultProjectId = selectedProjectId) => {
    setEditingAction(action || null);
    setActionTitle(action?.title || '');
    setActionNotes(action?.notes || '');
    const projectId = action ? action.projectId || '' : defaultProjectId || '';
    setActionProjectId(projectId);
    setActionEditorOpen(true);
  };

  const saveAction = (event: React.FormEvent) => {
    event.preventDefault();
    if (!actionTitle.trim()) return;
    const targetProject = work.projects.find((project) => project.id === actionProjectId) || null;
    if (editingAction) {
      setWork(updateWorkAction(editingAction.id, {
        title: actionTitle,
        notes: actionNotes,
        projectId: actionProjectId || null,
      }));
      const linkedTasks = planner.tasks.filter((task) => getLinkedWorkActionId(task) === editingAction.id);
      linkedTasks.forEach((task) => {
        const legacyWorkSource = parseWorkActionRef(task.sourceRef)?.actionId === editingAction.id;
        const projectLabel = targetProject ? `Проект · ${targetProject.title}` : 'Дело из раздела «Работа»';
        updatePlannerTask(task.id, {
          title: actionTitle.trim(),
          notes: actionNotes.trim(),
          ...(!task.sourceRef || legacyWorkSource ? { sourceLabel: projectLabel } : {}),
        });
      });
      setPlanner(loadPlannerState());
      notify(actionProjectId ? 'Шаг сохранён только в проекте' : 'Дело обновлено');
    } else {
      const action = addWorkAction({ title: actionTitle, notes: actionNotes, projectId: actionProjectId || null });
      setWork(loadWorkState());
      if (action.projectId && targetProject) {
        setSection('projects');
        setProjectFilter(targetProject.status);
        setSelectedProjectId(targetProject.id);
        notify('Шаг добавлен в проект и останется только в его списке');
      } else {
        notify('Дело сохранено — его можно запланировать позже.');
      }
    }
    if (editingAction && actionProjectId && targetProject) {
      setSection('projects');
      setProjectFilter(targetProject.status);
      setSelectedProjectId(targetProject.id);
    } else if (editingAction?.projectId && !actionProjectId) {
      setSection('actions');
      setSelectedProjectId(null);
      setActionFilter(editingAction.done ? 'done' : 'open');
    }
    setActionEditorOpen(false);
    setEditingAction(null);
  };

  const toggleAction = (action: WorkAction) => {
    const nextDone = !action.done;
    const linkedTasks = planner.tasks.filter((task) => getLinkedWorkActionId(task) === action.id);
    linkedTasks.forEach((task) => {
      if (task.done !== nextDone) setPlannerTaskDone(task.id, nextDone);
    });
    setWork(setWorkActionDone(action.id, nextDone));
    setPlanner(loadPlannerState());
    if (nextDone) notify('Дело завершено. Можно спокойно вычеркнуть его из головы.');
  };

  const addActionToPlan = (action: WorkAction) => {
    const existing = getLinkedPlannerTask(action.id, planner.tasks);
    if (existing) {
      requestPlannerTaskOpen(existing.id);
      onOpenPlanner();
      return;
    }
    const project = projectForAction(action);
    addPlannerTask({
      title: action.title,
      notes: action.notes,
      dateKey: localDayKey(),
      time: '',
      area: 'focus',
      minutes: null,
      durationUnknown: false,
      important: false,
      energy: 'steady',
      reminderMinutes: 15,
      reminderChannel: 'none',
      sourceRef: '',
      sourceLabel: project ? `Проект · ${project.title}` : 'Дело из раздела «Работа»',
      workActionId: action.id,
    });
    setPlanner(loadPlannerState());
    notify('Добавлено в план на сегодня');
    onOpenPlanner();
  };

  const deleteAction = (action: WorkAction) => {
    if (!window.confirm(`Удалить дело «${action.title}»?`)) return;
    const linkedTasks = planner.tasks.filter((task) => getLinkedWorkActionId(task) === action.id);
    linkedTasks.forEach((task) => {
      if (action.projectId) {
        removePlannerTask(task.id);
        return;
      }
      // An independent Planner step can outlive the optional Work link.
      const legacyWorkSource = parseWorkActionRef(task.sourceRef)?.actionId === action.id;
      const hasAnotherSource = !!task.sourceRef && !legacyWorkSource;
      updatePlannerTask(task.id, {
        workActionId: '',
        ...(!hasAnotherSource ? { sourceLabel: '' } : {}),
        ...(legacyWorkSource ? { sourceRef: '' } : {}),
      });
    });
    setWork(removeWorkAction(action.id));
    setPlanner(loadPlannerState());
    notify('Дело удалено');
  };

  const deleteProject = (project: WorkProject) => {
    if (!window.confirm(`Удалить проект «${project.title}»? Его дела останутся в разделе «Без проекта».`)) return;
    const actionIds = new Set(work.actions.filter((action) => action.projectId === project.id).map((action) => action.id));
    planner.tasks.filter((task) => {
      const actionId = getLinkedWorkActionId(task);
      return actionId ? actionIds.has(actionId) : false;
    }).forEach((task) => {
      const linkedActionId = getLinkedWorkActionId(task);
      const legacyWorkSource = parseWorkActionRef(task.sourceRef)?.actionId === linkedActionId;
      if (!task.sourceRef || legacyWorkSource) {
        updatePlannerTask(task.id, { sourceLabel: 'Дело из раздела «Работа»' });
      }
    });
    setPlanner(loadPlannerState());
    setWork(removeWorkProject(project.id));
    setSelectedProjectId(null);
    setProjectFilter('active');
    notify('Проект удалён; его дела сохранены без проекта.');
  };

  const openProject = (project: WorkProject) => {
    setSection('projects');
    setProjectFilter(project.status);
    setSelectedProjectId(project.id);
  };

  return (
    <div className="lifeos-work-shell lifeos-theme-zone flex h-full min-h-0 w-full flex-col overflow-hidden">
      <header className="lifeos-section-header shrink-0">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-7">
          <div className="flex min-w-0 items-center gap-3">
            <span className="lifeos-section-icon"><BriefcaseBusiness className="h-5 w-5" /></span>
            <div className="min-w-0">
              <h1 className="text-lg font-bold tracking-tight sm:text-xl">Работа</h1>
              <p className="text-xs lifeos-muted">Проекты, дела и следующий понятный шаг</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {section === 'projects' && <button type="button" onClick={() => openProjectEditor()} className="lifeos-primary inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold sm:text-sm"><Plus className="h-4 w-4" /><span className="hidden sm:inline">Новый проект</span><span className="sm:hidden">Проект</span></button>}
            {(section === 'actions' || selectedProject) && <button type="button" onClick={() => openActionEditor(undefined, selectedProject?.id || null)} className="lifeos-primary inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold sm:text-sm"><Plus className="h-4 w-4" /><span className="hidden sm:inline">Новое дело</span><span className="sm:hidden">Дело</span></button>}
          </div>
        </div>
      </header>

      <main className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-7">
        <div className="mx-auto w-full max-w-6xl">
          <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <p className="lifeos-eyebrow">ЦЕЛЬ → ДЕЙСТВИЕ → РЕЗУЛЬТАТ</p>
              <h2 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">{section === 'projects' ? 'Двигай важное по одному шагу' : 'Дела и следующие шаги'}</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed lifeos-muted">
                {section === 'projects'
                  ? 'У каждого проекта есть ясный результат и следующий шаг. Подробности остаются рядом, а не в голове.'
                  : 'Собери сюда конкретные действия. Дату и время назначай только тем, что действительно должно попасть в календарный план.'}
              </p>
            </div>
            <div className="lifeos-work-summary flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl px-4 py-3 text-xs">
              <span><strong>{activeProjects.length}</strong> активных проектов</span>
              <span><strong>{readyToDo}</strong> дел вне плана</span>
            </div>
          </div>

          <div className="lifeos-work-tabs mb-5 flex w-fit items-center gap-1 rounded-2xl p-1" role="tablist" aria-label="Рабочее пространство">
            <button type="button" role="tab" aria-selected={section === 'projects'} onClick={() => { setSection('projects'); setActionFilter('open'); }} className={`lifeos-work-tab ${section === 'projects' ? 'is-active' : ''}`}><FolderKanban className="h-4 w-4" /> Проекты</button>
            <button type="button" role="tab" aria-selected={section === 'actions'} onClick={() => { setSection('actions'); setSelectedProjectId(null); }} className={`lifeos-work-tab ${section === 'actions' ? 'is-active' : ''}`}><ListTodo className="h-4 w-4" /> Дела <span className="lifeos-count-pill">{standaloneOpenActions.length}</span></button>
          </div>

          {section === 'projects' ? (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-2" role="tablist" aria-label="Статус проекта">
                  {(['active', 'paused', 'done'] as ProjectStatus[]).map((status) => {
                    const count = work.projects.filter((project) => project.status === status).length;
                    return <button key={status} type="button" role="tab" aria-selected={projectFilter === status} onClick={() => setProjectFilter(status)} className={`lifeos-filter-chip ${projectFilter === status ? 'is-active' : ''}`}>{STATUS_LABEL[status]} <span>{count}</span></button>;
                  })}
                </div>
                <span className="lifeos-small-count">{projectsForFilter.length} {projectsForFilter.length === 1 ? 'проект' : 'проекта'}</span>
              </div>

              <div className="lifeos-work-master-detail">
                <aside className="lifeos-work-project-list" aria-label="Список проектов">
                  {projectsForFilter.map((project) => (
                    <ProjectCard
                      key={project.id}
                      project={project}
                      actions={work.actions.filter((action) => action.projectId === project.id)}
                      selected={selectedProject?.id === project.id}
                      onOpen={() => openProject(project)}
                    />
                  ))}
                  {!projectsForFilter.length && (
                    <div className="lifeos-empty-panel lifeos-empty-panel--compact">
                      <span className="lifeos-empty-icon"><Target className="h-5 w-5" /></span>
                      <h3>{projectFilter === 'active' ? 'Пока нет активных проектов' : projectFilter === 'paused' ? 'Проектов на паузе нет' : 'Завершённых проектов пока нет'}</h3>
                      <p>{projectFilter === 'active' ? 'Создай проект с понятным результатом. Большой план не нужен.' : 'Здесь появятся проекты с таким статусом.'}</p>
                      {projectFilter === 'active' && <button type="button" onClick={() => openProjectEditor()} className="lifeos-primary mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold"><Plus className="h-4 w-4" /> Создать проект</button>}
                    </div>
                  )}
                </aside>

                <section className="lifeos-work-project-workspace" aria-label="Детали выбранного проекта">
                  {selectedProject ? (
                    <ProjectDetail
                      project={selectedProject}
                      actions={work.actions.filter((action) => action.projectId === selectedProject.id)}
                      onEdit={() => openProjectEditor(selectedProject)}
                      onDelete={() => deleteProject(selectedProject)}
                      onAddAction={() => openActionEditor(undefined, selectedProject.id)}
                      onToggleAction={toggleAction}
                      onEditAction={(action) => openActionEditor(action)}
                      onDeleteAction={deleteAction}
                    />
                  ) : (
                    <div className="lifeos-empty-panel lifeos-work-select-empty">
                      <span className="lifeos-empty-icon"><FolderKanban className="h-5 w-5" /></span>
                      <h3>Выбери проект</h3>
                      <p>Описание, результат и связанные дела будут собраны здесь.</p>
                    </div>
                  )}
                </section>
              </div>
            </>
          ) : (
            <>
              <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Фильтр самостоятельных дел">
                <button type="button" role="tab" aria-selected={actionFilter === 'open'} onClick={() => setActionFilter('open')} className={`lifeos-filter-chip ${actionFilter === 'open' ? 'is-active' : ''}`}>Открытые <span>{standaloneOpenActions.length}</span></button>
                <button type="button" role="tab" aria-selected={actionFilter === 'done'} onClick={() => setActionFilter('done')} className={`lifeos-filter-chip ${actionFilter === 'done' ? 'is-active' : ''}`}>Готово <span>{standaloneDoneCount}</span></button>
              </div>
              {visibleActions.length ? (
                <div className="space-y-3">
                  {visibleActions.map((action) => <WorkActionRow key={action.id} action={action} project={projectForAction(action)} linkedTask={getLinkedPlannerTask(action.id, planner.tasks)} onToggle={toggleAction} onPlan={addActionToPlan} onOpenPlanner={onOpenPlanner} onEdit={(item) => openActionEditor(item)} onDelete={deleteAction} />)}
                </div>
              ) : (
                <div className="lifeos-empty-panel">
                  <span className="lifeos-empty-icon"><ListTodo className="h-5 w-5" /></span>
                  <h3>{actionFilter === 'done' ? 'Завершённых самостоятельных дел пока нет' : 'Самостоятельных дел пока нет'}</h3>
                  <p>{actionFilter === 'done' ? 'Завершённые самостоятельные дела останутся здесь, чтобы к ним можно было вернуться.' : 'Дела проекта видны только внутри проекта. Здесь — только то, что пока не относится к проекту.'}</p>
                  {actionFilter !== 'done' && <button type="button" onClick={() => openActionEditor(undefined, null)} className="lifeos-primary mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold"><Plus className="h-4 w-4" /> Добавить дело</button>}
                </div>
              )}
            </>
          )}
        </div>
      </main>

      {projectEditorOpen && <ProjectEditor
        editing={editingProject}
        title={projectTitle}
        outcome={projectOutcome}
        description={projectDescription}
        status={projectStatus}
        onTitle={setProjectTitle}
        onOutcome={setProjectOutcome}
        onDescription={setProjectDescription}
        onStatus={setProjectStatus}
        onClose={() => { setProjectEditorOpen(false); setEditingProject(null); }}
        onSubmit={saveProject}
      />}
      {actionEditorOpen && <ActionEditor
        editing={editingAction}
        title={actionTitle}
        notes={actionNotes}
        projectId={actionProjectId}
        projects={work.projects}
        onTitle={setActionTitle}
        onNotes={setActionNotes}
        onProjectId={setActionProjectId}
        onClose={() => { setActionEditorOpen(false); setEditingAction(null); }}
        onSubmit={saveAction}
      />}
    </div>
  );
}

function ProjectCard({ project, actions, selected, onOpen }: { project: WorkProject; actions: WorkAction[]; selected: boolean; onOpen: () => void }) {
  const open = actions.filter((action) => !action.done);
  const done = actions.length - open.length;
  const next = open[0];
  const progress = actions.length ? Math.round((done / actions.length) * 100) : 0;
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={selected ? 'true' : undefined}
      className={`lifeos-project-card lifeos-project-list-card group w-full rounded-2xl border p-4 text-left transition ${selected ? 'is-selected' : ''}`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="lifeos-project-status"><span className={`lifeos-status-dot ${project.status}`} />{STATUS_LABEL[project.status]}</div>
        <ArrowRight className="h-4 w-4 shrink-0 lifeos-muted transition group-hover:translate-x-0.5" />
      </div>
      <h3 className="mt-2 text-[15px] font-bold leading-snug">{project.title}</h3>
      <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed lifeos-muted">
        {project.description || project.outcome || 'Добавь описание или желаемый результат.'}
      </p>
      <div className="mt-3 flex items-center justify-between gap-2 text-[11px] lifeos-muted">
        <span>{done}/{actions.length} шагов готово</span>
        <strong className="lifeos-project-progress-label">{progress}%</strong>
      </div>
      <div className="lifeos-progress-track mt-1.5"><span style={{ width: `${progress}%` }} /></div>
      <p className="mt-2 line-clamp-1 text-xs font-semibold">{next ? `Дальше: ${next.title}` : actions.length ? 'Все текущие дела завершены' : 'Добавь первый конкретный шаг'}</p>
    </button>
  );
}

function ProjectDetail({
  project,
  actions,
  onBack,
  onEdit,
  onDelete,
  onAddAction,
  onToggleAction,
  onEditAction,
  onDeleteAction,
}: {
  project: WorkProject;
  actions: WorkAction[];
  onBack?: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onAddAction: () => void;
  onToggleAction: (action: WorkAction) => void;
  onEditAction: (action: WorkAction) => void;
  onDeleteAction: (action: WorkAction) => void;
}) {
  const openActions = actions.filter((action) => !action.done);
  const doneActions = actions.filter((action) => action.done).sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const [showCompleted, setShowCompleted] = useState(false);
  return (
    <>
      {onBack && <button type="button" onClick={onBack} className="lifeos-back-link mb-5 inline-flex items-center gap-2 text-sm font-semibold"><ArrowLeft className="h-4 w-4" /> Все проекты</button>}
      <section className="lifeos-project-hero rounded-3xl border p-5 sm:p-7">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="lifeos-project-status"><span className={`lifeos-status-dot ${project.status}`} />{STATUS_LABEL[project.status]}</span>
              <span className="lifeos-muted text-xs">{openActions.length} открытых шагов</span>
            </div>
            <h2 className="mt-3 text-2xl font-bold leading-tight sm:text-3xl">{project.title}</h2>
            {project.outcome && <div className="mt-4 flex max-w-3xl items-start gap-3 rounded-2xl px-4 py-3 lifeos-project-next"><Target className="mt-0.5 h-4 w-4 shrink-0 lifeos-accent-text" /><div><div className="lifeos-eyebrow">КАК ВЫГЛЯДИТ ГОТОВЫЙ РЕЗУЛЬТАТ</div><p className="mt-1 text-sm font-medium leading-relaxed">{project.outcome}</p></div></div>}
            {project.description && <p className="mt-4 max-w-3xl whitespace-pre-wrap text-sm leading-relaxed lifeos-muted">{project.description}</p>}
          </div>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <button type="button" onClick={onEdit} className="lifeos-quiet-button inline-flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold"><Pencil className="h-3.5 w-3.5" /> Изменить</button>
            <button type="button" onClick={onDelete} aria-label="Удалить проект" title="Удалить проект" className="lifeos-icon-button rounded-xl p-2.5"><Trash2 className="h-4 w-4" /></button>
          </div>
        </div>
      </section>

      <section className="mt-7" aria-labelledby="project-actions-title">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 id="project-actions-title" className="text-lg font-bold">Движение проекта</h3>
            <p className="mt-1 text-sm lifeos-muted">Шаги этого проекта остаются здесь и не дублируются в общем списке или Планере.</p>
          </div>
          <button type="button" onClick={onAddAction} className="lifeos-secondary-button inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-bold"><Plus className="h-4 w-4" /> Добавить шаг</button>
        </div>
        {openActions.length ? (
          <div className="space-y-3">
            {openActions.map((action) => <WorkActionRow key={action.id} action={action} project={project} onToggle={onToggleAction} onEdit={onEditAction} onDelete={onDeleteAction} />)}
          </div>
        ) : (
          <div className="lifeos-empty-panel lifeos-empty-panel--compact">
            <span className="lifeos-empty-icon"><CheckCircle2 className="h-5 w-5" /></span>
            <h3>{actions.length ? 'Все шаги проекта завершены' : 'Первый шаг не обязан быть большим'}</h3>
            <p>{actions.length ? 'Посмотри, действительно ли результат проекта уже достигнут. Если да, заверши проект; если нет, добавь следующий шаг.' : 'Разбей результат на одно конкретное действие, которое можно начать.'}</p>
            <button type="button" onClick={onAddAction} className="lifeos-primary mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold"><Plus className="h-4 w-4" /> Добавить первый шаг</button>
          </div>
        )}
        {doneActions.length > 0 && <div className="mt-5">
          <button type="button" onClick={() => setShowCompleted((open) => !open)} className="lifeos-completed-toggle inline-flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold"><CheckCircle2 className="h-4 w-4" /> Завершено · {doneActions.length}<ChevronDown className={`h-4 w-4 transition ${showCompleted ? 'rotate-180' : ''}`} /></button>
          {showCompleted && <div className="mt-3 space-y-2">{doneActions.map((action) => <WorkActionRow key={action.id} action={action} project={project} onToggle={onToggleAction} onEdit={onEditAction} onDelete={onDeleteAction} />)}</div>}
        </div>}
      </section>
    </>
  );
}

function WorkActionRow({
  action,
  project,
  linkedTask,
  onToggle,
  onPlan,
  onOpenPlanner,
  onEdit,
  onDelete,
}: {
  action: WorkAction;
  project: WorkProject | null;
  linkedTask?: PlannerTask;
  onToggle: (action: WorkAction) => void;
  onPlan?: (action: WorkAction) => void;
  onOpenPlanner?: () => void;
  onEdit: (action: WorkAction) => void;
  onDelete: (action: WorkAction) => void;
}) {
  return (
    <article id={`work-action-${action.id}`} className={`lifeos-action-row rounded-2xl border p-4 transition sm:px-5 ${action.done ? 'is-done' : ''}`}>
      <div className="flex items-start gap-3">
        <button type="button" onClick={() => onToggle(action)} aria-label={action.done ? 'Вернуть шаг в список' : 'Отметить шаг выполненным'} aria-pressed={action.done} className={`lifeos-check-button mt-0.5 h-6 w-6 shrink-0 rounded-full ${action.done ? 'is-checked' : ''}`}>
          {action.done ? <Check className="h-3.5 w-3.5" /> : <Circle className="h-5 w-5" />}
        </button>
        <div className="min-w-0 flex-1">
          <h4 className={`text-sm font-semibold leading-relaxed sm:text-[15px] ${action.done ? 'line-through opacity-70' : ''}`}>{action.title}</h4>
          {action.notes && <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed lifeos-muted">{action.notes}</p>}
          {!project && linkedTask && <div className="mt-2.5 flex flex-wrap items-center gap-2"><span className="lifeos-context-pill"><CalendarDays className="h-3.5 w-3.5" />В Планере · {dateLabel(linkedTask.dateKey, linkedTask.time)}</span></div>}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {!project && !action.done && (linkedTask && onOpenPlanner
            ? <button type="button" onClick={onOpenPlanner} className="lifeos-quiet-button hidden items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold sm:inline-flex"><CalendarDays className="h-3.5 w-3.5" /> В плане</button>
            : onPlan && <button type="button" onClick={() => onPlan(action)} className="lifeos-action-plan-button hidden items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold sm:inline-flex"><CalendarDays className="h-3.5 w-3.5" /> В Планер</button>)}
          <button type="button" onClick={() => onEdit(action)} aria-label="Изменить дело" title="Изменить дело" className="lifeos-icon-button rounded-lg p-2"><Pencil className="h-4 w-4" /></button>
          <button type="button" onClick={() => onDelete(action)} aria-label="Удалить дело" title="Удалить дело" className="lifeos-icon-button lifeos-delete-button rounded-lg p-2"><Trash2 className="h-4 w-4" /></button>
        </div>
      </div>
      {!project && !action.done && <div className="mt-3 flex sm:hidden">
        {linkedTask && onOpenPlanner
          ? <button type="button" onClick={onOpenPlanner} className="lifeos-quiet-button inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-semibold"><CalendarDays className="h-3.5 w-3.5" /> В плане · {dateLabel(linkedTask.dateKey, linkedTask.time)}</button>
          : onPlan && <button type="button" onClick={() => onPlan(action)} className="lifeos-action-plan-button inline-flex items-center gap-1.5 rounded-lg px-2.5 py-2 text-xs font-bold"><CalendarDays className="h-3.5 w-3.5" /> Добавить в Планер</button>}
      </div>}
    </article>
  );
}

function ProjectEditor({
  editing,
  title,
  outcome,
  description,
  status,
  onTitle,
  onOutcome,
  onDescription,
  onStatus,
  onClose,
  onSubmit,
}: {
  editing: WorkProject | null;
  title: string;
  outcome: string;
  description: string;
  status: ProjectStatus;
  onTitle: (value: string) => void;
  onOutcome: (value: string) => void;
  onDescription: (value: string) => void;
  onStatus: (value: ProjectStatus) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  return (
    <Modal title={editing ? 'Изменить проект' : 'Новый проект'} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <label className="lifeos-form-field"><span>Название проекта <em>обязательно</em></span><input autoFocus required maxLength={120} value={title} onChange={(event) => onTitle(event.target.value)} placeholder="Например: подготовить портфолио" /></label>
        <label className="lifeos-form-field"><span>Как выглядит готовый результат</span><textarea rows={2} maxLength={500} value={outcome} onChange={(event) => onOutcome(event.target.value)} placeholder="Что должно быть правдой, когда проект завершён?" /></label>
        <label className="lifeos-form-field"><span>Контекст и описание <em>необязательно</em></span><textarea rows={3} maxLength={2000} value={description} onChange={(event) => onDescription(event.target.value)} placeholder="Зачем это нужно, важные детали, ограничения…" /></label>
        {editing && <label className="lifeos-form-field"><span>Статус</span><select value={status} onChange={(event) => onStatus(event.target.value as ProjectStatus)}><option value="active">В работе</option><option value="paused">Пауза</option><option value="done">Завершён</option></select></label>}
        <div className="lifeos-form-hint"><Target className="h-4 w-4 shrink-0" />Не нужно описывать весь план. Проект хранит результат и контекст, а дела — конкретные следующие действия.</div>
        <div className="flex justify-end gap-2 border-t pt-4 lifeos-form-divider"><button type="button" onClick={onClose} className="lifeos-quiet-button rounded-xl px-4 py-2.5 text-sm font-semibold">Отмена</button><button type="submit" disabled={!title.trim()} className="lifeos-primary rounded-xl px-4 py-2.5 text-sm font-bold">{editing ? 'Сохранить' : 'Создать проект'}</button></div>
      </form>
    </Modal>
  );
}

function ActionEditor({
  editing,
  title,
  notes,
  projectId,
  projects,
  onTitle,
  onNotes,
  onProjectId,
  onClose,
  onSubmit,
}: {
  editing: WorkAction | null;
  title: string;
  notes: string;
  projectId: string;
  projects: WorkProject[];
  onTitle: (value: string) => void;
  onNotes: (value: string) => void;
  onProjectId: (value: string) => void;
  onClose: () => void;
  onSubmit: (event: React.FormEvent) => void;
}) {
  return (
    <Modal title={editing ? (projectId ? 'Изменить шаг проекта' : 'Изменить дело') : (projectId ? 'Добавить шаг в проект' : 'Добавить дело')} onClose={onClose}>
      <form onSubmit={onSubmit} className="space-y-4">
        <label className="lifeos-form-field"><span>Что нужно сделать? <em>обязательно</em></span><input autoFocus required maxLength={160} value={title} onChange={(event) => onTitle(event.target.value)} placeholder="Начни с глагола: позвонить, написать, проверить…" /></label>
        <label className="lifeos-form-field"><span>Контекст <em>необязательно</em></span><textarea rows={3} maxLength={1500} value={notes} onChange={(event) => onNotes(event.target.value)} placeholder="Что важно помнить, когда вернёшься к этому делу?" /></label>
        <label className="lifeos-form-field"><span>Проект <em>необязательно</em></span><select value={projectId} onChange={(event) => onProjectId(event.target.value)}><option value="">Без проекта</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.title}</option>)}</select></label>
        {projectId
          ? <div className="lifeos-form-hint"><FolderKanban className="h-4 w-4 shrink-0" />Шаг сохранится только внутри выбранного проекта — без отдельной копии в «Делах» или Планере.</div>
          : <div className="lifeos-form-hint"><CalendarDays className="h-4 w-4 shrink-0" />Без срока — это нормально. Когда будешь готов, добавь самостоятельное дело в Планер.</div>}
        <div className="flex justify-end gap-2 border-t pt-4 lifeos-form-divider"><button type="button" onClick={onClose} className="lifeos-quiet-button rounded-xl px-4 py-2.5 text-sm font-semibold">Отмена</button><button type="submit" disabled={!title.trim()} className="lifeos-primary rounded-xl px-4 py-2.5 text-sm font-bold">{editing ? 'Сохранить' : projectId ? 'Добавить шаг' : 'Сохранить дело'}</button></div>
      </form>
    </Modal>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="lifeos-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="lifeos-modal-panel" role="dialog" aria-modal="true" aria-labelledby="work-modal-title">
        <div className="flex items-start justify-between gap-4 border-b px-5 py-4 lifeos-form-divider sm:px-6">
          <div><p className="lifeos-eyebrow">УКЛАД · РАБОТА</p><h2 id="work-modal-title" className="mt-1 text-lg font-bold">{title}</h2></div>
          <button type="button" onClick={onClose} aria-label="Закрыть" className="lifeos-icon-button rounded-lg p-2"><X className="h-4 w-4" /></button>
        </div>
        <div className="p-5 sm:p-6">{children}</div>
      </section>
    </div>
  );
}

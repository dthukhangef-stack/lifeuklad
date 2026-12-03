export type ProjectStatus = 'active' | 'paused' | 'done';

export interface WorkProject {
  id: string;
  title: string;
  outcome: string;
  description: string;
  status: ProjectStatus;
  createdAt: string;
  updatedAt: string;
}

export interface WorkAction {
  id: string;
  projectId: string | null;
  title: string;
  notes: string;
  done: boolean;
  doneAt: string | null;
  createdAt: string;
}

export interface WorkState {
  projects: WorkProject[];
  actions: WorkAction[];
}

export type ProjectPatch = Partial<Pick<WorkProject, 'title' | 'outcome' | 'description' | 'status'>>;
export type WorkActionPatch = Partial<Pick<WorkAction, 'projectId' | 'title' | 'notes'>>;

const STORAGE_KEY = 'lifeos-work-v1';
const CHANGE_EVENT = 'lifeos:work-changed';

function emptyState(): WorkState {
  return { projects: [], actions: [] };
}

function uid(prefix: string): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? `${prefix}_${crypto.randomUUID()}`
    : `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

function validStatus(value: unknown): ProjectStatus {
  return value === 'paused' || value === 'done' ? value : 'active';
}

export function loadWorkState(): WorkState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<WorkState>;
    const projects = (Array.isArray(parsed.projects) ? parsed.projects : [])
      .filter((project): project is WorkProject => !!project && typeof project.id === 'string' && typeof project.title === 'string')
      .map((project) => ({
        id: project.id,
        title: String(project.title || ''),
        outcome: String(project.outcome || ''),
        description: String(project.description || ''),
        status: validStatus(project.status),
        createdAt: String(project.createdAt || new Date().toISOString()),
        updatedAt: String(project.updatedAt || project.createdAt || new Date().toISOString()),
      }));
    const projectIds = new Set(projects.map((project) => project.id));
    const actions = (Array.isArray(parsed.actions) ? parsed.actions : [])
      .filter((action): action is WorkAction => !!action && typeof action.id === 'string' && typeof action.title === 'string')
      .map((action) => ({
        id: action.id,
        projectId: action.projectId && projectIds.has(action.projectId) ? action.projectId : null,
        title: String(action.title || ''),
        notes: String(action.notes || ''),
        done: !!action.done,
        doneAt: typeof action.doneAt === 'string' ? action.doneAt : null,
        createdAt: String(action.createdAt || new Date().toISOString()),
      }));
    return { projects, actions };
  } catch {
    return emptyState();
  }
}

function persist(state: WorkState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    window.dispatchEvent(new CustomEvent(CHANGE_EVENT));
  } catch {
    // Keep the current session usable if browser storage is unavailable or full.
  }
}

export function subscribeWork(listener: () => void): () => void {
  const onChange = () => listener();
  window.addEventListener(CHANGE_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(CHANGE_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}

export function addWorkProject(input: Pick<WorkProject, 'title'> & Partial<Pick<WorkProject, 'outcome' | 'description' | 'status'>>): WorkProject {
  const now = new Date().toISOString();
  const project: WorkProject = {
    id: uid('project'),
    title: input.title.trim(),
    outcome: input.outcome?.trim() || '',
    description: input.description?.trim() || '',
    status: input.status || 'active',
    createdAt: now,
    updatedAt: now,
  };
  const state = loadWorkState();
  persist({ ...state, projects: [project, ...state.projects] });
  return project;
}

export function updateWorkProject(id: string, patch: ProjectPatch): WorkState {
  const state = loadWorkState();
  const next = {
    ...state,
    projects: state.projects.map((project) => project.id === id ? {
      ...project,
      ...patch,
      title: patch.title === undefined ? project.title : patch.title.trim(),
      outcome: patch.outcome === undefined ? project.outcome : patch.outcome.trim(),
      description: patch.description === undefined ? project.description : patch.description.trim(),
      updatedAt: new Date().toISOString(),
    } : project),
  };
  persist(next);
  return next;
}

export function removeWorkProject(id: string): WorkState {
  const state = loadWorkState();
  const next = {
    projects: state.projects.filter((project) => project.id !== id),
    // Keep the project's actions instead of deleting work; turn them into stand-alone actions.
    actions: state.actions.map((action) => action.projectId === id ? { ...action, projectId: null } : action),
  };
  persist(next);
  return next;
}

export function addWorkAction(input: Pick<WorkAction, 'title'> & Partial<Pick<WorkAction, 'projectId' | 'notes'>>): WorkAction {
  const state = loadWorkState();
  const projectId = input.projectId && state.projects.some((project) => project.id === input.projectId) ? input.projectId : null;
  const action: WorkAction = {
    id: uid('action'),
    projectId,
    title: input.title.trim(),
    notes: input.notes?.trim() || '',
    done: false,
    doneAt: null,
    createdAt: new Date().toISOString(),
  };
  persist({ ...state, actions: [action, ...state.actions] });
  return action;
}

export function updateWorkAction(id: string, patch: WorkActionPatch): WorkState {
  const state = loadWorkState();
  const next = {
    ...state,
    actions: state.actions.map((action) => {
      if (action.id !== id) return action;
      const projectId = patch.projectId === undefined
        ? action.projectId
        : state.projects.some((project) => project.id === patch.projectId) ? patch.projectId : null;
      return {
        ...action,
        ...patch,
        projectId,
        title: patch.title === undefined ? action.title : patch.title.trim(),
        notes: patch.notes === undefined ? action.notes : patch.notes.trim(),
      };
    }),
  };
  persist(next);
  return next;
}

export function setWorkActionDone(id: string, done: boolean): WorkState {
  const state = loadWorkState();
  const next = {
    ...state,
    actions: state.actions.map((action) => action.id === id ? {
      ...action,
      done,
      doneAt: done ? action.doneAt || new Date().toISOString() : null,
    } : action),
  };
  persist(next);
  return next;
}

export function removeWorkAction(id: string): WorkState {
  const state = loadWorkState();
  const next = { ...state, actions: state.actions.filter((action) => action.id !== id) };
  persist(next);
  return next;
}

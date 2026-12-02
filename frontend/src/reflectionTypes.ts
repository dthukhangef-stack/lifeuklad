// Типы данных раздела «Рефлексия» — разгрузка мыслей, идей, планов и задумок.

export type ReflCategory = 'idea' | 'plan' | 'note' | 'insight' | 'totest';

export type ReflStatus = '' | 'not_started' | 'in_progress' | 'done' | 'trying' | 'worked' | 'failed';

export interface ReflEntry {
  id: string;
  category: ReflCategory;
  title: string;
  content: string;
  status: ReflStatus;
  linked_entity_ids: string[];
  audio_url: string;
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface ReflMeta {
  categories: { id: ReflCategory; label: string; icon: string }[];
  statuses_by_category: Record<ReflCategory, ReflStatus[]>;
  status_labels: Record<string, string>;
}

export interface ReflStats {
  total: number;
  by_category: Partial<Record<ReflCategory, number>>;
  totest_by_status: Record<string, number>;
  plan_by_status: Record<string, number>;
}

export const REFL_CATEGORIES_FALLBACK: { id: ReflCategory; label: string; icon: string }[] = [
  { id: 'idea', label: 'Идея', icon: '💡' },
  { id: 'plan', label: 'План', icon: '🗓️' },
  { id: 'note', label: 'Заметка', icon: '📝' },
  { id: 'insight', label: 'Инсайт', icon: '✨' },
  { id: 'totest', label: 'Задумка на проверку', icon: '🧪' },
];

export const REFL_STATUS_LABELS_FALLBACK: Record<string, string> = {
  not_started: 'Не начато',
  in_progress: 'В процессе',
  done: 'Выполнено',
  trying: 'Пробую',
  worked: 'Сработало',
  failed: 'Не сработало',
};

export const REFL_STATUSES_BY_CATEGORY_FALLBACK: Record<ReflCategory, ReflStatus[]> = {
  idea: [''],
  note: [''],
  insight: [''],
  plan: ['', 'not_started', 'in_progress', 'done'],
  totest: ['', 'not_started', 'trying', 'worked', 'failed'],
};

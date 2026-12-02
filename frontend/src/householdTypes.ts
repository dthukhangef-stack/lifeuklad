// Типы данных раздела «Быт» — повторяющиеся домашние дела, доска идей/планов
// по комнате и список покупок.

export type ChoreDueState = 'overdue' | 'today' | 'upcoming';

export interface HouseholdChore {
  id: string;
  name: string;
  category: string;
  icon: string;
  color: string;
  recurrence_days: number;
  last_done_at: string | null;
  next_due_at: string;
  notes: string;
  archived: boolean;
  created_at: string;
  updated_at: string;
  days_until_due: number;
  due_state: ChoreDueState;
}

export interface HouseholdChoreLogItem {
  id: string;
  chore_id: string;
  done_at: string;
}

export type HouseholdNoteStatus = 'idea' | 'planned' | 'done';

export interface HouseholdNote {
  id: string;
  title: string;
  content: string;
  category: string;
  status: HouseholdNoteStatus;
  tags: string[];
  pinned: boolean;
  created_at: string;
  updated_at: string;
}

export interface HouseholdShoppingItem {
  id: string;
  name: string;
  note: string;
  category: string;
  done: boolean;
  created_at: string;
}

export interface HouseholdStats {
  chores_total: number;
  chores_overdue: number;
  chores_due_today: number;
  notes_total: number;
  notes_by_status: Partial<Record<HouseholdNoteStatus, number>>;
  shopping_pending: number;
}

export const NOTE_STATUS_LABELS: Record<HouseholdNoteStatus, string> = {
  idea: 'Идея',
  planned: 'В планах',
  done: 'Сделано',
};

export const NOTE_STATUS_COLORS: Record<HouseholdNoteStatus, string> = {
  idea: '#e0b65c',
  planned: '#7691c9',
  done: '#6fae8f',
};

export const CHORE_DUE_LABELS: Record<ChoreDueState, string> = {
  overdue: 'Просрочено',
  today: 'Сегодня',
  upcoming: 'Скоро',
};

export const CHORE_DUE_COLORS: Record<ChoreDueState, string> = {
  overdue: '#d8706a',
  today: '#e0b65c',
  upcoming: '#8891a3',
};

export const CHORE_CATEGORY_PRESETS = [
  { id: 'стирка', label: 'Стирка', icon: '🧺' },
  { id: 'уборка', label: 'Уборка', icon: '🧹' },
  { id: 'готовка', label: 'Готовка', icon: '🍳' },
  { id: 'растения', label: 'Растения', icon: '🪴' },
  { id: 'другое', label: 'Другое', icon: '✨' },
];

export const NOTE_CATEGORY_PRESETS = [
  { id: 'мебель', label: 'Мебель' },
  { id: 'декор', label: 'Декор' },
  { id: 'хранение', label: 'Хранение' },
  { id: 'уют', label: 'Уют' },
  { id: 'покупки', label: 'Покупки для дома' },
  { id: 'другое', label: 'Другое' },
];

export const SHOPPING_CATEGORY_PRESETS = [
  { id: 'продукты', label: 'Продукты' },
  { id: 'дом', label: 'Для дома' },
  { id: 'другое', label: 'Другое' },
];

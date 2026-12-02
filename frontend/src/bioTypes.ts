// Типы данных раздела «Интересы · База знаний»

export type BioEntityKind = 'substance' | 'topic' | 'protocol' | 'symptom' | 'goal';
export type BioEntryType = 'ai_answer' | 'material' | 'link' | 'video' | 'report' | 'note' | 'fact';

export interface BioEntity {
  id: string;
  kind: BioEntityKind;
  name: string;
  aliases: string[];
  description: string;
  color: string;
  icon: string;
  default_unit: string;
  default_dose: number | null;
  tags: string[];
  archived: boolean;
  created_at: string;
  updated_at: string;
  entries_count: number;
  intake_count: number;
}

export interface BioEntry {
  id: string;
  type: BioEntryType;
  title: string;
  content: string;
  source_url: string;
  source_name: string;
  rating: number;
  tags: string[];
  pinned: boolean;
  entity_ids: string[];
  created_at: string;
  updated_at: string;
}

export interface BioRelation {
  id: string;
  from_ref: string;
  to_ref: string;
  relation_type: string;
  note: string;
  created_at: string;
}

export interface BioGraphNode {
  ref: string;
  id: string;
  label: string;
  node_kind: string;
  color: string;
  icon: string;
  weight: number;
}

export interface BioGraphEdge {
  id: string;
  source: string;
  target: string;
  relation_type: string;
  note: string;
  implicit?: boolean;
  weight?: number;
  entry_ids?: string[];
}

export interface BioGraph {
  nodes: BioGraphNode[];
  edges: BioGraphEdge[];
}

export interface BioIntakeLog {
  id: string;
  entity_id: string | null;
  substance_name: string;
  dose: number | null;
  unit: string;
  taken_at: string;
  route: string;
  stack_id: string;
  mood_before: number | null;
  mood_after: number | null;
  effects: string[];
  side_effects: string;
  notes: string;
  created_at: string;
  entity_name?: string;
  entity_color?: string;
  entity_icon?: string;
  display_name?: string;
}

export interface BioFactCard {
  id: string;
  entity_id: string | null;
  entry_id: string | null;
  front: string;
  back: string;
  tags: string[];
  artwork_url: string | null;
  box: number;
  next_review_at: string | null;
  created_at: string;
}

export interface BioMindmapMeta {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface MindmapNode {
  id: string;
  x: number;
  y: number;
  text: string;
  color?: string;
  shape?: 'rect' | 'ellipse';
}

export interface MindmapEdge {
  id: string;
  from: string;
  to: string;
  label?: string;
}

export interface MindmapData {
  nodes: MindmapNode[];
  edges: MindmapEdge[];
}

export interface BioMindmap extends BioMindmapMeta {
  data_json: MindmapData;
}

export interface BioStats {
  entities: number;
  substances: number;
  entries: number;
  cards: number;
  mindmaps: number;
  relations: number;
  entries_by_type: Record<string, number>;
  intake_last_7d: number;
  today_intake: BioIntakeLog[];
  recent_entries: BioEntry[];
}

export const ENTITY_KIND_LABELS: Record<BioEntityKind, string> = {
  substance: 'Увлечение',
  topic: 'Тема',
  protocol: 'Метод/практика',
  symptom: 'Наблюдение',
  goal: 'Цель',
};

export const ENTRY_TYPE_LABELS: Record<BioEntryType, string> = {
  ai_answer: 'Ответ ИИ',
  material: 'Материал',
  link: 'Ссылка',
  video: 'Видео',
  report: 'Отчёт',
  note: 'Заметка',
  fact: 'Факт',
};

export const ENTRY_TYPE_ICONS: Record<BioEntryType, string> = {
  ai_answer: '🤖',
  material: '📚',
  link: '🔗',
  video: '🎬',
  report: '📊',
  note: '📝',
  fact: '⚡',
};

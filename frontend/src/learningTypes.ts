// Типы данных раздела «Обучение» — темы/курсы с конспектом, дневником,
// ментальными картами, графом понятий, факт-картами (проверка знаний),
// заметками на полях и аудиомыслями.

import { MindmapData } from './bioTypes';

export type LearnTopicStatus = 'not_started' | 'studying' | 'completed' | 'abandoned';
export type LearnEntryType = 'conspect' | 'note';

export interface LearnTopic {
  id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  status: LearnTopicStatus;
  source_url: string;
  source_name: string;
  tags: string[];
  archived: boolean;
  created_at: string;
  updated_at: string;
  concepts_count: number;
  entries_count: number;
  cards_count: number;
  total_minutes: number;
}

export interface LearnConcept {
  id: string;
  topic_id: string;
  name: string;
  description: string;
  color: string;
  icon: string;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface LearnMarginNote {
  id: string;
  entry_id: string;
  start_offset: number;
  end_offset: number;
  selected_text: string;
  note: string;
  created_at: string;
}

export interface LearnEntry {
  id: string;
  topic_id: string;
  type: LearnEntryType;
  title: string;
  content: string;
  /** Sanitized rich HTML presentation; `content` remains plain text for search and excerpts. */
  content_html?: string;
  tags: string[];
  pinned: boolean;
  concept_ids: string[];
  created_at: string;
  updated_at: string;
  margin_notes?: LearnMarginNote[];
}

export interface LearnAudioNote {
  id: string;
  topic_id: string;
  entry_id: string | null;
  margin_note_id: string | null;
  audio_url: string;
  /** Local-only Blob kept in IndexedDB when recorded while offline. */
  audio_blob?: Blob;
  duration_sec: number;
  title: string;
  transcript: string;
  comment: string;
  created_at: string;
}

export interface LearnRelation {
  id: string;
  from_ref: string;
  to_ref: string;
  relation_type: string;
  note: string;
  created_at: string;
}

export interface LearnGraphNode {
  ref: string;
  id: string;
  label: string;
  node_kind: string;
  color: string;
  icon: string;
  weight: number;
}

export interface LearnGraphEdge {
  id: string;
  source: string;
  target: string;
  relation_type: string;
  note: string;
}

export interface LearnGraph {
  nodes: LearnGraphNode[];
  edges: LearnGraphEdge[];
}

export interface LearnFactCard {
  id: string;
  topic_id: string;
  concept_id: string | null;
  entry_id: string | null;
  front: string;
  back: string;
  tags: string[];
  box: number;
  next_review_at: string | null;
  created_at: string;
}

export interface LearnMindmapMeta {
  id: string;
  topic_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface LearnMindmap extends LearnMindmapMeta {
  data_json: MindmapData;
}

export interface LearnDiaryEntry {
  id: string;
  topic_id: string;
  date_str: string;
  duration_min: number;
  covered: string;
  reflection: string;
  mood: number | null;
  created_at: string;
}

export interface LearnStats {
  topics: number;
  concepts: number;
  entries: number;
  cards: number;
  mindmaps: number;
  topics_by_status: Partial<Record<LearnTopicStatus, number>>;
  cards_due: number;
  total_minutes: number;
  minutes_last_7d: number;
}

export const TOPIC_STATUS_LABELS: Record<LearnTopicStatus, string> = {
  not_started: 'Не начато',
  studying: 'Изучаю',
  completed: 'Завершено',
  abandoned: 'Заброшено',
};

export const TOPIC_STATUS_COLORS: Record<LearnTopicStatus, string> = {
  not_started: '#8891a3',
  studying: '#e0b65c',
  completed: '#6fae8f',
  abandoned: '#d8706a',
};

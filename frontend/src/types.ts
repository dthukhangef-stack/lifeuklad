export type BookStatus = 'reading' | 'planned' | 'finished' | 'archived';
export type HighlightColor = 'yellow' | 'green' | 'blue' | 'pink' | 'orange' | 'violet' | 'teal';

export interface Book {
  id: string;
  title: string;
  author: string;
  subtitle: string;
  cover_url: string | null;
  status: BookStatus;
  tags: string[];
  total_paragraphs: number;
  current_paragraph: number;
  progress_pct: number;
  file_format: string;
  footnotes?: Record<string, string>;
  created_at: string;
  last_opened_at: string;
  highlights_count?: number;
  cards_count?: number;
  audio_notes_count?: number;
}

export interface Chapter {
  id: string;
  book_id: string;
  parent_id: string | null;
  order_index: number;
  title: string;
  level: number;
  start_paragraph: number;
  end_paragraph: number;
}

export interface Paragraph {
  para_index: number;
  chapter_id: string | null;
  kind: 'p' | 'h1' | 'h2' | 'verse' | 'quote' | 'epigraph';
  text: string;
}

export interface Highlight {
  id: string;
  book_id: string;
  para_index: number;
  start_offset: number;
  end_offset: number;
  selected_text: string;
  color: HighlightColor;
  note: string;
  tags: string[];
  client_code: string;
  created_at: string;
  book_title?: string;
  book_author?: string;
  has_audio?: number | boolean;
}

export interface AudioNote {
  id: string;
  book_id: string;
  highlight_id: string | null;
  para_index: number;
  audio_url: string;
  duration_sec: number;
  transcript: string;
  created_at: string;
  book_title?: string;
  book_author?: string;
  highlight_text?: string;
}

export interface Flashcard {
  id: string;
  book_id: string;
  highlight_id: string | null;
  para_index: number | null;
  text: string;
  back_note: string;
  style: 'poster' | 'dark';
  artwork_url: string | null;
  tags: string[];
  created_at: string;
  book_title?: string;
  book_subtitle?: string;
  book_author?: string;
}

export interface VoiceOption {
  id: string;
  label: string;
  lang: string;
  gender: string;
}

export interface TTSWord {
  word: string;
  start: number;
  end: number;
  char_start: number;
  char_end: number;
}

export interface TTSSynthesisResult {
  audio_url: string;
  duration: number;
  words: TTSWord[];
  cached: boolean;
}

export interface ReadingStats {
  today_seconds: number;
  week_seconds: number;
  month_seconds: number;
}

export interface ReaderAppearance {
  fontFamily: 'serif' | 'sans' | 'mono';
  fontSize: number;
  lineHeight: number;
  columns: 1 | 2;
  theme: 'global' | 'graphite' | 'oled' | 'sepia' | 'light';
  justify: boolean;
  jiffy: boolean;
}

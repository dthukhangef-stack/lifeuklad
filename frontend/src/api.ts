import { offlineApi } from './offlineEngine';
import { authFetch } from './auth';
import {
  AudioNote,
  Book,
  Chapter,
  Flashcard,
  Highlight,
  Paragraph,
  ReadingStats,
  TTSSynthesisResult,
  VoiceOption,
} from './types';

let modeResolved = false;
let serverAvailable = false;

async function checkMode(): Promise<boolean> {
  if (modeResolved) return serverAvailable;
  try {
    if (
      typeof window !== 'undefined' &&
      (window.location.protocol === 'file:' ||
        window.location.protocol === 'content:' ||
        window.location.origin === 'null' ||
        (window as any).__CHITALKA_STANDALONE__ === true)
    ) {
      modeResolved = true;
      serverAvailable = false;
      return false;
    }
    const ctrl = new AbortController();
    const t = window.setTimeout(() => ctrl.abort(), 1200);
    // Any HTTP response (even 401 when password protection is on) means the
    // server is reachable — only a network/timeout failure means "offline".
    await fetch('/api/auth/status', { signal: ctrl.signal });
    window.clearTimeout(t);
    serverAvailable = true;
  } catch {
    serverAvailable = false;
  }
  modeResolved = true;
  return serverAvailable;
}

async function jsonReq<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await authFetch(url, init);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  isServerMode: () => serverAvailable,

  getStats: async (): Promise<ReadingStats> => {
    if (await checkMode()) return jsonReq<ReadingStats>('/api/stats');
    return offlineApi.getStats();
  },

  tickReadingTime: async (seconds = 15): Promise<ReadingStats> => {
    if (await checkMode()) {
      return jsonReq<ReadingStats>('/api/stats/tick', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ seconds }),
      });
    }
    return offlineApi.tickReadingTime(seconds);
  },

  listBooks: async (): Promise<{ books: Book[]; voices: VoiceOption[] }> => {
    if (await checkMode()) return jsonReq<{ books: Book[]; voices: VoiceOption[] }>('/api/books');
    return offlineApi.listBooks();
  },

  importBookFile: async (file: File): Promise<{ book: Book }> => {
    if (await checkMode()) {
      const fd = new FormData();
      fd.append('file', file);
      return jsonReq<{ book: Book }>('/api/books/import', { method: 'POST', body: fd });
    }
    return offlineApi.importBookFile(file);
  },

  createTextBook: async (payload: {
    title: string;
    author: string;
    text: string;
    tags: string[];
  }): Promise<{ book: Book }> => {
    if (await checkMode()) {
      return jsonReq<{ book: Book }>('/api/books/create-text', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    return offlineApi.createTextBook(payload);
  },

  getBookDetail: async (bookId: string) => {
    if (await checkMode()) {
      return jsonReq<{
        book: Book;
        chapters: Chapter[];
        paragraphs: Paragraph[];
        highlights: Highlight[];
        audio_notes: AudioNote[];
        cards: Flashcard[];
        voices: VoiceOption[];
      }>(`/api/books/${bookId}`);
    }
    return offlineApi.getBookDetail(bookId);
  },

  updateBook: async (bookId: string, patch: Partial<Book>) => {
    if (await checkMode()) {
      return jsonReq<{ book: Book }>(`/api/books/${bookId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    }
    return offlineApi.updateBook(bookId, patch);
  },

  deleteBook: async (bookId: string) => {
    if (await checkMode()) return jsonReq<{ ok: boolean }>(`/api/books/${bookId}`, { method: 'DELETE' });
    return offlineApi.deleteBook(bookId);
  },

  listAllHighlights: async () => {
    if (await checkMode()) return jsonReq<{ highlights: Highlight[] }>('/api/highlights');
    return offlineApi.listAllHighlights();
  },

  createHighlight: async (bookId: string, payload: any) => {
    if (await checkMode()) {
      return jsonReq<{ highlight: Highlight }>(`/api/books/${bookId}/highlights`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    return offlineApi.createHighlight(bookId, payload);
  },

  updateHighlight: async (highlightId: string, patch: Partial<Highlight>) => {
    if (await checkMode()) {
      return jsonReq<{ highlight: Highlight }>(`/api/highlights/${highlightId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    }
    return offlineApi.updateHighlight(highlightId, patch);
  },

  deleteHighlight: async (highlightId: string) => {
    if (await checkMode()) {
      return jsonReq<{ ok: boolean }>(`/api/highlights/${highlightId}`, { method: 'DELETE' });
    }
    return offlineApi.deleteHighlight(highlightId);
  },

  listAllCards: async () => {
    if (await checkMode()) return jsonReq<{ cards: Flashcard[] }>('/api/cards');
    return offlineApi.listAllCards();
  },

  createCard: async (bookId: string, payload: any) => {
    if (await checkMode()) {
      return jsonReq<{ card: Flashcard }>(`/api/books/${bookId}/cards`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    return offlineApi.createCard(bookId, payload);
  },

  generateCardArt: async (text: string, customPrompt = '') => {
    if (await checkMode()) {
      return jsonReq<{ artwork_url: string; engine: string }>('/api/cards/generate-art', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, custom_prompt: customPrompt }),
      });
    }
    return offlineApi.generateCardArt(text, customPrompt);
  },

  regenerateCardArt: async (cardId: string, customPrompt = '') => {
    if (await checkMode()) {
      return jsonReq<{ card: Flashcard; engine: string }>(`/api/cards/${cardId}/regenerate-art`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: '', custom_prompt: customPrompt }),
      });
    }
    return offlineApi.regenerateCardArt(cardId, customPrompt);
  },

  getWhisperStatus: async () => {
    if (await checkMode()) {
      return jsonReq<{
        installed: boolean;
        model_size: string;
        language: string;
        loaded_model: string | null;
        available_models: { id: string; label: string }[];
      }>('/api/whisper/status');
    }
    return {
      installed: false,
      model_size: 'base',
      language: 'ru',
      loaded_model: null,
      available_models: [],
    };
  },

  saveWhisperSettings: async (modelSize: string, language = 'ru') => {
    if (await checkMode()) {
      return jsonReq<any>('/api/whisper/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model_size: modelSize, language }),
      });
    }
    return { ok: true };
  },

  transcribeAudioBlob: async (audioBlob: Blob, filename = 'audio.webm', modelSize?: string) => {
    if (!(await checkMode())) {
      throw new Error('Локальный сервер faster-whisper доступен при запуске на ПК');
    }
    const fd = new FormData();
    fd.append('audio', audioBlob, filename);
    if (modelSize) fd.append('model_size', modelSize);
    fd.append('language', 'ru');
    return jsonReq<{ transcript: string; duration_sec: number; language: string; engine: string }>(
      '/api/audio/transcribe',
      { method: 'POST', body: fd }
    );
  },

  retranscribeAudioNote: async (noteId: string, wavBlob?: Blob) => {
    if (!(await checkMode())) {
      throw new Error('Локальный сервер доступен при запуске на ПК');
    }
    if (wavBlob) {
      const fd = new FormData();
      fd.append('file', wavBlob, 'note.wav');
      return jsonReq<{ audio_note: AudioNote; engine: string }>(
        `/api/audio-notes/${noteId}/transcribe`,
        { method: 'POST', body: fd }
      );
    }
    return jsonReq<{ audio_note: AudioNote; engine: string }>(
      `/api/audio-notes/${noteId}/transcribe`,
      { method: 'POST' }
    );
  },

  updateCard: async (cardId: string, patch: Partial<Flashcard>) => {
    if (await checkMode()) {
      return jsonReq<{ card: Flashcard }>(`/api/cards/${cardId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });
    }
    return offlineApi.updateCard(cardId, patch);
  },

  deleteCard: async (cardId: string) => {
    if (await checkMode()) {
      return jsonReq<{ ok: boolean }>(`/api/cards/${cardId}`, { method: 'DELETE' });
    }
    return offlineApi.deleteCard(cardId);
  },

  listAllAudioNotes: async () => {
    if (await checkMode()) return jsonReq<{ audio_notes: AudioNote[] }>('/api/audio-notes');
    return offlineApi.listAllAudioNotes();
  },

  createAudioNote: async (bookId: string, opts: any) => {
    if (await checkMode()) {
      const fd = new FormData();
      if (opts.audioBlob) fd.append('audio', opts.audioBlob, opts.filename || 'reflection.webm');
      fd.append('transcript', opts.transcript);
      fd.append('duration_sec', String(opts.durationSec || 0));
      if (opts.highlightId) fd.append('highlight_id', opts.highlightId);
      fd.append('para_index', String(opts.paraIndex));
      return jsonReq<{ audio_note: AudioNote }>(`/api/books/${bookId}/audio-notes`, {
        method: 'POST',
        body: fd,
      });
    }
    return offlineApi.createAudioNote(bookId, opts);
  },

  deleteAudioNote: async (noteId: string) => {
    if (await checkMode()) {
      return jsonReq<{ ok: boolean }>(`/api/audio-notes/${noteId}`, { method: 'DELETE' });
    }
    return offlineApi.deleteAudioNote(noteId);
  },

  synthesizeTTS: async (text: string, voice: string): Promise<TTSSynthesisResult> => {
    return jsonReq<TTSSynthesisResult>('/api/tts/synthesize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, voice }),
    });
  },

  getChapterTTSStatus: async (bookId: string, startPara: number, endPara: number, voice: string) => {
    if (await checkMode()) {
      return jsonReq<{ ready: number; total: number }>(
        `/api/books/${bookId}/chapter-tts-status?start_para=${startPara}&end_para=${endPara}&voice=${encodeURIComponent(voice)}`
      );
    }
    const total = Math.max(1, endPara - startPara + 1);
    return { ready: total, total };
  },

  prepareChapterTTS: async (
    bookId: string,
    startPara: number,
    endPara: number,
    voice: string,
    batchSize = 5
  ) => {
    if (await checkMode()) {
      return jsonReq<{ ready: number; total: number; done: boolean }>(
        `/api/books/${bookId}/prepare-chapter`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            start_para: startPara,
            end_para: endPara,
            voice,
            batch_size: batchSize,
          }),
        }
      );
    }
    const total = Math.max(1, endPara - startPara + 1);
    return { ready: total, total, done: true };
  },

  downloadBookMarkdown: async (bookId: string, title: string) => {
    let md = '';
    if (await checkMode()) {
      const res = await fetch(`/api/books/${bookId}/export-md`);
      md = await res.text();
    } else {
      md = await offlineApi.exportBookMarkdown(bookId);
    }
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title}_конспект.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  getAgentSettings: async () => {
    if (await checkMode()) {
      return jsonReq<{ has_key: boolean; masked_key: string; base_url: string; model: string }>(
        '/api/agent/settings'
      );
    }
    return offlineApi.getAgentSettings();
  },

  saveAgentSettings: async (payload: { api_key: string; base_url: string; model: string }) => {
    if (await checkMode()) {
      return jsonReq<{ ok: boolean; has_key: boolean }>('/api/agent/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    return offlineApi.saveAgentSettings(payload);
  },

  getAgentMessages: async (bookId: string) => {
    if (await checkMode()) {
      return jsonReq<{ messages: { id: number; role: string; content: string; created_at: string }[] }>(
        `/api/books/${bookId}/agent/messages`
      );
    }
    return offlineApi.getAgentMessages(bookId);
  },

  sendAgentMessage: async (bookId: string, message: string, currentParagraph: number) => {
    if (await checkMode()) {
      return jsonReq<{ reply: string; created_card?: Flashcard | null }>(
        `/api/books/${bookId}/agent/chat`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, current_paragraph: currentParagraph }),
        }
      );
    }
    return offlineApi.sendAgentMessage(bookId, message, currentParagraph);
  },

  // ---------- «Атлас» — общий агент (не привязан к книге) ----------

  getAssistantSettings: async () => {
    if (await checkMode()) {
      return jsonReq<{ has_key: boolean; masked_key: string; base_url: string; model: string }>(
        '/api/assistant/settings'
      );
    }
    return { has_key: false, masked_key: '', base_url: 'https://api.openai.com/v1', model: 'gpt-4o-mini' };
  },

  saveAssistantSettings: async (payload: { api_key: string; base_url: string; model: string }) => {
    if (await checkMode()) {
      return jsonReq<{ ok: boolean; has_key: boolean }>('/api/assistant/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    }
    throw new Error('Атлас доступен только когда запущен сервер приложения (start.sh / start.bat).');
  },

  getAssistantMessages: async (scope: string) => {
    if (await checkMode()) {
      return jsonReq<{ messages: { role: string; content: string }[] }>(
        `/api/assistant/messages?scope=${encodeURIComponent(scope)}`
      );
    }
    return { messages: [] };
  },

  sendAssistantMessage: async (scope: string, message: string) => {
    if (await checkMode()) {
      return jsonReq<{ reply: string }>(`/api/assistant/chat?scope=${encodeURIComponent(scope)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message }),
      });
    }
    return {
      reply:
        'Атлас доступен только когда приложение запущено через сервер (start.sh / start.bat), а не в офлайн-режиме.',
    };
  },
};

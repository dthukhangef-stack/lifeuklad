import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Settings, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import { AudioNote, Book, Flashcard, Highlight } from '../types';
import { GeminiFreePreset, GEMINI_FREE_BASE_URL, GEMINI_FREE_MODEL } from './GeminiFreePreset';

interface AgentDrawerProps {
  book: Book | null;
  currentParagraph: number;
  highlightsCount: number;
  audioNotesCount: number;
  cardsCount: number;
  onClose: () => void;
  onCardCreated?: (card: Flashcard) => void;
}

export const AgentDrawer: React.FC<AgentDrawerProps> = ({
  book,
  currentParagraph,
  highlightsCount,
  audioNotesCount,
  cardsCount,
  onClose,
  onCardCreated,
}) => {
  const [messages, setMessages] = useState<{ role: string; content: string }[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [apiKey, setApiKey] = useState('');
  const [baseUrl, setBaseUrl] = useState('https://api.openai.com/v1');
  const [model, setModel] = useState('gpt-4o-mini');
  const [hasKey, setHasKey] = useState(false);
  const [maskedKey, setMaskedKey] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    api.getAgentSettings().then((cfg) => {
      setHasKey(cfg.has_key);
      setMaskedKey(cfg.masked_key);
      setBaseUrl(cfg.base_url);
      setModel(cfg.model);
    });
    if (book) {
      api.getAgentMessages(book.id).then((res) => {
        setMessages(res.messages);
      });
    }
  }, [book?.id]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendPrompt = async (text: string) => {
    if (!book || !text.trim() || loading) return;
    const userMsg = text.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userMsg }]);
    setLoading(true);
    try {
      const res = await api.sendAgentMessage(book.id, userMsg, currentParagraph);
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
      if (res.created_card && onCardCreated) {
        onCardCreated(res.created_card);
      }
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: `Ошибка обращения к агенту: ${err.message}` },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.saveAgentSettings({ api_key: apiKey, base_url: baseUrl, model });
    setHasKey(res.has_key);
    setShowSettings(false);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-[70] w-full max-w-md bg-[#141820] border-l border-white/10 shadow-2xl flex flex-col text-[#e6e9ef]">
      {/* Header */}
      <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#9ec0db]/15 border border-[#9ec0db]/30 flex items-center justify-center text-[#9ec0db]">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white flex items-center gap-2">
              Гермес · Агент читалки
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-[#9aa3b2] font-normal">
                {hasKey ? 'LLM онлайн' : 'Локальный анализ'}
              </span>
            </div>
            <div className="text-[11px] text-[#8a93a2] truncate max-w-[250px]">
              {book ? book.title : 'Выберите книгу для контекстного диалога'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setShowSettings(!showSettings)}
            title="Настройки LLM API"
            className="p-2 rounded-lg text-[#8a93a2] hover:text-white hover:bg-white/5"
          >
            <Settings className="w-4 h-4" />
          </button>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-[#8a93a2] hover:text-white hover:bg-white/5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Settings panel */}
      {showSettings && (
        <form
          onSubmit={handleSaveSettings}
          className="max-h-[68vh] overflow-y-auto p-4 bg-[#10131a] border-b border-white/10 space-y-3 text-xs"
        >
          <div className="font-medium text-white">Подключение OpenAI / OpenRouter / Gemini API</div>
          <GeminiFreePreset onApply={() => { setBaseUrl(GEMINI_FREE_BASE_URL); setModel(GEMINI_FREE_MODEL); }} />
          <div>
            <label className="block text-[#8a93a2] mb-1">Base URL</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full bg-[#171b23] border border-white/10 rounded-lg px-2.5 py-1.5 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[#8a93a2] mb-1">Модель</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full bg-[#171b23] border border-white/10 rounded-lg px-2.5 py-1.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[#8a93a2] mb-1">
                API Key {maskedKey ? `(${maskedKey})` : ''}
              </label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Ключ из AI Studio или провайдера"
                className="w-full bg-[#171b23] border border-white/10 rounded-lg px-2.5 py-1.5 text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowSettings(false)}
              className="px-3 py-1.5 rounded-lg bg-white/5"
            >
              Закрыть
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-[#9ec0db] text-[#0e131a] font-semibold"
            >
              Сохранить
            </button>
          </div>
        </form>
      )}

      {/* Context pills */}
      {book && (
        <div className="px-5 py-2.5 bg-[#101319] border-b border-white/[0.06] flex flex-wrap gap-2 text-[11px] text-[#9aa3b2]">
          <span className="px-2 py-0.5 rounded-md bg-white/[0.04]">❞ Выделений: {highlightsCount}</span>
          <span className="px-2 py-0.5 rounded-md bg-white/[0.04]">🎙 Аудиомыслей: {audioNotesCount}</span>
          <span className="px-2 py-0.5 rounded-md bg-white/[0.04]">▦ Карточек: {cardsCount}</span>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
        {!book ? (
          <div className="text-center text-[#8a93a2] py-12 text-xs">
            Откройте любую книгу из библиотеки, чтобы обсуждать с агентом текст, ваши выделения и расшифровки аудиозаметок.
          </div>
        ) : messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-xs text-[#9aa3b2] leading-relaxed">
              Агент имеет прямой доступ к открытой главе, вашим цветным выделениям, комментариям, кодам клиентов и расшифровкам голосовых заметок.
            </p>
            <div className="grid grid-cols-1 gap-2 pt-2">
              {[
                'Собери конспект по моим выделениям',
                'Сделай карточку из последней важной мысли',
                'Разбери мои аудиоразмышления по книге',
                'Покажи цитаты с кодами клиентов и идеями постов',
              ].map((q) => (
                <button
                  key={q}
                  onClick={() => sendPrompt(q)}
                  className="text-left px-3.5 py-2.5 rounded-xl bg-[#1a1f29] hover:bg-[#222936] border border-white/[0.07] text-xs text-[#dbe2ee] flex items-center gap-2 transition"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#9ec0db] shrink-0" />
                  {q}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m, idx) => (
            <div
              key={idx}
              className={`rounded-2xl px-4 py-3 text-[13px] leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-[#9ec0db] text-[#0e131a] ml-8 font-medium'
                  : 'bg-[#1a1f29] text-[#e6e9ef] mr-4 border border-white/[0.06]'
              }`}
            >
              {m.content}
            </div>
          ))
        )}
        {loading && (
          <div className="text-xs text-[#8a93a2] animate-pulse">Гермес анализирует заметки и текст...</div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      {book && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendPrompt(input);
          }}
          className="p-4 border-t border-white/[0.08] flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Обсудить главу, цитату или дать задачу..."
            className="flex-1 bg-[#101319] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[#6d7685] focus:outline-none focus:border-[#9ec0db]"
          />
          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="p-2.5 rounded-xl bg-[#9ec0db] hover:bg-[#b1d2ec] disabled:opacity-40 text-[#0e131a] transition"
          >
            <Send className="w-4 h-4" />
          </button>
        </form>
      )}
    </div>
  );
};

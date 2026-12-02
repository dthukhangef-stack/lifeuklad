import React, { useEffect, useRef, useState } from 'react';
import { Send, Settings, Sparkles, X } from 'lucide-react';
import { api } from '../api';
import { GeminiFreePreset, GEMINI_FREE_BASE_URL, GEMINI_FREE_MODEL } from './GeminiFreePreset';

export type AssistantScope = 'global' | 'reflection' | 'biohacking' | 'learning' | 'household' | 'finance';

const SCOPE_LABELS: Record<AssistantScope, string> = {
  global: 'Уклад · все разделы',
  reflection: 'Рефлексия',
  biohacking: 'Интересы',
  learning: 'Обучение',
  household: 'Быт',
  finance: 'Финансы',
};

const SCOPE_SUGGESTIONS: Record<AssistantScope, string[]> = {
  global: [
    'Что у меня сейчас происходит во всех разделах?',
    'Хватает ли денег до конца месяца?',
    'Что из дел по дому просрочено?',
  ],
  reflection: ['Добавь идею: ...', 'Какие у меня гипотезы сейчас в проверке?', 'Покажи последние инсайты'],
  biohacking: ['Запиши активность: ...', 'Чем я занимался на этой неделе?', 'Какие темы у меня есть в базе знаний?'],
  learning: ['Добавь запись в конспект темы ...', 'Что я изучаю сейчас?', 'Какие темы есть в Обучении?'],
  household: ['Добавь дело: ...', 'Добавь в покупки: ...', 'Что просрочено по дому?'],
  finance: ['Запиши расход: ...', 'Какой у меня баланс?', 'Какие регулярные платежи активны?'],
};

interface AssistantDrawerProps {
  scope: AssistantScope;
  onClose: () => void;
}

export const AssistantDrawer: React.FC<AssistantDrawerProps> = ({ scope, onClose }) => {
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
    api.getAssistantSettings().then((cfg) => {
      setHasKey(cfg.has_key);
      setMaskedKey(cfg.masked_key);
      setBaseUrl(cfg.base_url);
      setModel(cfg.model);
    });
    api.getAssistantMessages(scope).then((res) => setMessages(res.messages));
  }, [scope]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const sendPrompt = async (text: string) => {
    if (!text.trim() || loading) return;
    const userMsg = text.trim();
    setInput('');
    setMessages((prev) => [...prev, { role: 'user', content: userMsg }]);
    setLoading(true);
    try {
      const res = await api.sendAssistantMessage(scope, userMsg);
      setMessages((prev) => [...prev, { role: 'assistant', content: res.reply }]);
    } catch (err: any) {
      setMessages((prev) => [...prev, { role: 'assistant', content: `Ошибка обращения к агенту: ${err.message}` }]);
    } finally {
      setLoading(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await api.saveAssistantSettings({ api_key: apiKey, base_url: baseUrl, model });
    setHasKey(res.has_key);
    setShowSettings(false);
  };

  return (
    <div className="fixed inset-y-0 right-0 z-[70] w-full max-w-md bg-[#141420] border-l border-white/10 shadow-2xl flex flex-col text-[#e6e9ef]">
      {/* Header */}
      <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
      <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="brand-mark w-8 h-8 rounded-xl flex items-center justify-center text-[13px] font-extrabold text-[#07080b]">
            А
          </div>
          <div>
            <div className="text-sm font-semibold text-white flex items-center gap-2 font-display">
              Атлас
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-[#9aa3b2] font-normal">
                {hasKey ? 'LLM онлайн' : 'Локальный режим'}
              </span>
            </div>
            <div className="text-[11px] text-[#8a93a2] truncate max-w-[250px]">{SCOPE_LABELS[scope]}</div>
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
          <button onClick={onClose} className="p-2 rounded-lg text-[#8a93a2] hover:text-white hover:bg-white/5">
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Settings panel */}
      {showSettings && (
        <form onSubmit={handleSaveSettings} className="max-h-[68vh] overflow-y-auto p-4 bg-[#0f0f17] border-b border-white/10 space-y-3 text-xs">
          <div className="font-medium text-white">Подключение OpenAI / OpenRouter / Gemini API</div>
          <p className="text-[#8a93a2] leading-relaxed">
            Отдельный ключ только для Атласа — не связан с настройками книжного агента «Гермес» в Читалке.
          </p>
          <GeminiFreePreset onApply={() => { setBaseUrl(GEMINI_FREE_BASE_URL); setModel(GEMINI_FREE_MODEL); }} />
          <div>
            <label className="block text-[#8a93a2] mb-1">Base URL</label>
            <input
              type="text"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              className="w-full bg-[#171723] border border-white/10 rounded-lg px-2.5 py-1.5 text-white"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[#8a93a2] mb-1">Модель</label>
              <input
                type="text"
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full bg-[#171723] border border-white/10 rounded-lg px-2.5 py-1.5 text-white"
              />
            </div>
            <div>
              <label className="block text-[#8a93a2] mb-1">API Key {maskedKey ? `(${maskedKey})` : ''}</label>
              <input
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder="Ключ из AI Studio или провайдера"
                className="w-full bg-[#171723] border border-white/10 rounded-lg px-2.5 py-1.5 text-white"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowSettings(false)} className="px-3 py-1.5 rounded-lg bg-white/5">
              Закрыть
            </button>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg font-semibold text-[#07080b]"
              style={{ background: 'var(--brand-grad)' }}
            >
              Сохранить
            </button>
          </div>
        </form>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-5 space-y-4 text-sm">
        {messages.length === 0 ? (
          <div className="space-y-3">
            <p className="text-xs text-[#9aa3b2] leading-relaxed">
              Атлас видит данные раздела «{SCOPE_LABELS[scope]}» и может отвечать на вопросы, а при подключённом
              ключе — ещё и выполнять простые действия: добавлять записи, дела, операции по вашей просьбе.
            </p>
            <div className="grid grid-cols-1 gap-2 pt-2">
              {SCOPE_SUGGESTIONS[scope].map((q) => (
                <button
                  key={q}
                  onClick={() => sendPrompt(q)}
                  className="text-left px-3.5 py-2.5 rounded-xl bg-[#1a1a28] hover:bg-[#21213291] border border-white/[0.07] text-xs text-[#dbe2ee] flex items-center gap-2 transition"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[var(--brand-2)] shrink-0" />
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
                  ? 'ml-8 font-medium text-[#07080b]'
                  : 'bg-[#1a1a28] text-[#e6e9ef] mr-4 border border-white/[0.06]'
              }`}
              style={m.role === 'user' ? { background: 'var(--brand-grad)' } : undefined}
            >
              {m.content}
            </div>
          ))
        )}
        {loading && <div className="text-xs text-[#8a93a2] animate-pulse">Атлас анализирует данные...</div>}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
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
          placeholder="Спросить или попросить что-то сделать..."
          className="flex-1 bg-[#101019] border border-white/10 rounded-xl px-3.5 py-2.5 text-sm text-white placeholder-[#6d7685] focus:outline-none focus:border-[var(--brand-1)]"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="p-2.5 rounded-xl disabled:opacity-40 text-[#07080b] transition"
          style={{ background: 'var(--brand-grad)' }}
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </div>
  );
};

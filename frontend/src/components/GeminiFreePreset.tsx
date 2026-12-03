import React from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';

export const GEMINI_FREE_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta/openai/';
export const GEMINI_FREE_MODEL = 'gemini-4-hydrogen';

export function GeminiFreePreset({ onApply }: { onApply: () => void }) {
  return (
    <section className="lifeos-gemini-help rounded-xl border p-3">
      <div className="lifeos-gemini-title flex items-center gap-1.5 text-xs font-bold">
        <Sparkles className="h-3.5 w-3.5 shrink-0" />
        Gemini 4 Hydrogen · Free tier
      </div>
      <p className="lifeos-gemini-copy mt-1.5 text-[11px] leading-relaxed">
        Бесплатный доступ зависит от проекта и квот. Сначала проверьте, что проект в AI Studio помечен как Free; не подключайте billing и не покупайте кредиты. Запросы бесплатного тарифа могут использоваться Google для улучшения продуктов.
      </p>
      <div className="lifeos-gemini-code mt-2 grid gap-1 rounded-lg border px-2 py-1.5 font-mono text-[10px]">
        <span className="break-all">{GEMINI_FREE_BASE_URL}</span>
        <span>{GEMINI_FREE_MODEL}</span>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <button type="button" onClick={onApply} className="lifeos-gemini-preset rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition">
          Заполнить URL и модель
        </button>
        <a href="https://aistudio.google.com/api-keys" target="_blank" rel="noreferrer" className="lifeos-gemini-link inline-flex items-center gap-1 text-[11px] font-semibold underline-offset-2 hover:underline">
          Открыть AI Studio <ExternalLink className="h-3 w-3" />
        </a>
      </div>
      <p className="lifeos-gemini-copy mt-2 text-[10px] leading-relaxed">
        Кнопка не меняет API key: создайте личный ключ в AI Studio и вставьте его в поле ниже. Не используйте чужой или опубликованный ключ.
      </p>
    </section>
  );
}

import React, { useState } from 'react';
import {
  BookOpenText,
  CalendarCheck2,
  GraduationCap,
  HeartPulse,
  Home,
  Lightbulb,
  Moon,
  PenLine,
  Sparkles,
  Sun,
  Sunset,
  Wallet2,
} from 'lucide-react';
import { LIFE_OS_THEMES, LifeOsTheme } from '../theme';

export type LifeOsSection = 'hub' | 'planner' | 'chitalka' | 'bio' | 'reflection' | 'learning' | 'household' | 'finance';

const LINKS: { id: LifeOsSection; label: string; icon: typeof CalendarCheck2 }[] = [
  { id: 'hub', label: 'Сегодня', icon: Home },
  { id: 'planner', label: 'Планер', icon: CalendarCheck2 },
  { id: 'chitalka', label: 'Читалка', icon: BookOpenText },
  { id: 'bio', label: 'Интересы', icon: Sparkles },
  { id: 'reflection', label: 'Рефлексия', icon: Lightbulb },
  { id: 'learning', label: 'Обучение', icon: GraduationCap },
  { id: 'household', label: 'Быт', icon: HeartPulse },
  { id: 'finance', label: 'Финансы', icon: Wallet2 },
];

export function GlobalNav({
  active,
  theme,
  onThemeChange,
  onNavigate,
  onQuickCapture,
}: {
  active: LifeOsSection;
  theme: LifeOsTheme;
  onThemeChange: (theme: LifeOsTheme) => void;
  onNavigate: (section: LifeOsSection) => void;
  onQuickCapture: () => void;
}) {
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const themeLabel = LIFE_OS_THEMES.find((item) => item.id === theme)?.label || 'Дневная';
  const ThemeIcon = theme === 'night' ? Moon : theme === 'evening' ? Sunset : Sun;

  return (
    <header className="lifeos-global-header shrink-0 border-b border-slate-200/90 bg-white shadow-[0_2px_12px_rgba(15,23,42,0.035)]">
      <div className="mx-auto max-w-[1800px] px-2 py-1 sm:px-4">
        <div className="flex h-7 items-center justify-end">
          <div className="flex items-center gap-1 sm:gap-1.5">
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowThemeMenu((open) => !open)}
                aria-haspopup="menu"
                aria-expanded={showThemeMenu}
                aria-label={`Оформление: ${themeLabel}`}
                title={`Оформление · ${themeLabel}`}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-slate-100 sm:px-2.5"
              >
                <ThemeIcon className="h-4 w-4" />
                <span className="hidden sm:inline">Вид</span>
              </button>
              {showThemeMenu && (
                <div role="menu" aria-label="Выбрать оформление" className="absolute right-0 top-full z-50 mt-2 w-44 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-xl">
                  {LIFE_OS_THEMES.map((item) => {
                    const Icon = item.id === 'night' ? Moon : item.id === 'evening' ? Sunset : Sun;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        role="menuitemradio"
                        aria-checked={theme === item.id}
                        onClick={() => { onThemeChange(item.id); setShowThemeMenu(false); }}
                        className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-xs font-semibold transition ${theme === item.id ? 'bg-sky-50 text-sky-800' : 'text-slate-600 hover:bg-slate-50'}`}
                      >
                        <Icon className="h-4 w-4" /> {item.label}
                        {theme === item.id && <span className="ml-auto text-[10px]">✓</span>}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={onQuickCapture}
              className="lifeos-quick-capture inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-xs font-semibold shadow-sm transition sm:px-3"
              title="Быстро сохранить мысль, знание или следующий шаг"
            >
              <PenLine className="h-4 w-4" />
              <span className="hidden sm:inline">Записать</span>
            </button>
          </div>
        </div>

        <nav aria-label="Разделы Уклада" className="grid w-full grid-cols-4 gap-1 pt-1 lg:grid-cols-8">
          {LINKS.map((link) => {
            const Icon = link.icon;
            const selected = active === link.id;
            return (
              <button
                key={link.id}
                type="button"
                onClick={() => onNavigate(link.id)}
                aria-current={selected ? 'page' : undefined}
                aria-label={link.label}
                title={link.label}
                className={`min-w-0 flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 text-[10px] font-semibold transition sm:text-[11px] lg:shrink-0 lg:flex-row lg:gap-1.5 lg:px-2 lg:py-1.5 lg:text-[12px] ${
                  selected
                    ? 'bg-sky-50 text-sky-800 ring-1 ring-sky-200/80'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={selected ? 2.3 : 1.9} />
                <span className="block max-w-full truncate text-center leading-tight lg:whitespace-nowrap">{link.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

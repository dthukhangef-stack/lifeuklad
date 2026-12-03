import React, { useEffect, useRef, useState } from 'react';
import {
  BookOpenText,
  BriefcaseBusiness,
  CalendarCheck2,
  GraduationCap,
  HeartPulse,
  Home,
  Lightbulb,
  Moon,
  MoreHorizontal,
  PenLine,
  Sparkles,
  Sun,
  Sunset,
  Wallet2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { LIFE_OS_THEMES, LifeOsTheme } from '../theme';

export type LifeOsSection = 'hub' | 'work' | 'planner' | 'chitalka' | 'bio' | 'reflection' | 'learning' | 'household' | 'finance';

type NavLink = { id: LifeOsSection; label: string; icon: LucideIcon };

const PRIMARY_LINKS: NavLink[] = [
  { id: 'hub', label: 'Сегодня', icon: Home },
  { id: 'work', label: 'Работа', icon: BriefcaseBusiness },
  { id: 'planner', label: 'Планер', icon: CalendarCheck2 },
];

const MENU_GROUPS: { title: string; links: NavLink[] }[] = [
  {
    title: 'ЗНАНИЯ И МЫСЛИ',
    links: [
      { id: 'chitalka', label: 'Читалка', icon: BookOpenText },
      { id: 'bio', label: 'База знаний', icon: Sparkles },
      { id: 'learning', label: 'Обучение', icon: GraduationCap },
      { id: 'reflection', label: 'Рефлексия', icon: Lightbulb },
    ],
  },
  {
    title: 'ЖИЗНЬ И ДОМ',
    links: [
      { id: 'household', label: 'Быт', icon: HeartPulse },
      { id: 'finance', label: 'Финансы', icon: Wallet2 },
    ],
  },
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
  const [openMenu, setOpenMenu] = useState<'spaces' | 'theme' | null>(null);
  const menuRootRef = useRef<HTMLDivElement>(null);
  const themeLabel = LIFE_OS_THEMES.find((item) => item.id === theme)?.label || 'Дневная';
  const ThemeIcon = theme === 'night' ? Moon : theme === 'evening' ? Sunset : Sun;

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !menuRootRef.current?.contains(event.target)) setOpenMenu(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpenMenu(null);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const navigate = (section: LifeOsSection) => {
    onNavigate(section);
    setOpenMenu(null);
  };

  const primaryNav = (mobile = false) => (
    <nav aria-label={mobile ? 'Основные разделы на телефоне' : 'Основные разделы'} className={mobile ? 'lifeos-mobile-primary' : 'lifeos-desktop-primary'}>
      {PRIMARY_LINKS.map((link) => {
        const Icon = link.icon;
        const selected = active === link.id;
        return (
          <button
            key={link.id}
            type="button"
            onClick={() => navigate(link.id)}
            aria-current={selected ? 'page' : undefined}
            className={`lifeos-nav-link ${selected ? 'is-active' : ''}`}
          >
            <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={selected ? 2.2 : 1.8} />
            <span>{link.label}</span>
          </button>
        );
      })}
    </nav>
  );

  return (
    <header className="lifeos-global-header shrink-0">
      <div className="lifeos-nav-inner" ref={menuRootRef}>
        <button type="button" onClick={() => navigate('hub')} className="lifeos-brand" aria-label="Уклад — перейти на Сегодня">
          <span className="lifeos-brand-mark"><Sparkles className="h-4 w-4" /></span>
          <span className="lifeos-brand-copy"><strong>Уклад</strong><small>твоя система жизни</small></span>
        </button>

        {primaryNav()}

        <div className="lifeos-nav-actions">
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((current) => current === 'spaces' ? null : 'spaces')}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'spaces'}
              className={`lifeos-nav-utility ${openMenu === 'spaces' || MENU_GROUPS.some((group) => group.links.some((link) => link.id === active)) ? 'is-open' : ''}`}
            >
              <MoreHorizontal className="h-4 w-4" />
              <span className="hidden sm:inline">Разделы</span>
              <span className="sm:hidden">Ещё</span>
            </button>
            {openMenu === 'spaces' && <div className="lifeos-nav-popover lifeos-spaces-popover" role="menu" aria-label="Все разделы">
              {MENU_GROUPS.map((group) => <section key={group.title} className="lifeos-nav-menu-group">
                <div className="lifeos-nav-menu-label">{group.title}</div>
                {group.links.map((link) => {
                  const Icon = link.icon;
                  return <button key={link.id} type="button" role="menuitem" onClick={() => navigate(link.id)} className={`lifeos-nav-menu-item ${active === link.id ? 'is-active' : ''}`}>
                    <Icon className="h-4 w-4" /><span>{link.label}</span>{active === link.id && <span className="lifeos-nav-menu-current">Открыто</span>}
                  </button>;
                })}
              </section>)}
            </div>}
          </div>

          <button type="button" onClick={() => { setOpenMenu(null); onQuickCapture(); }} className="lifeos-capture-button" title="Быстро сохранить мысль или дело">
            <PenLine className="h-4 w-4" /><span>Записать</span>
          </button>

          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((current) => current === 'theme' ? null : 'theme')}
              aria-label={`Оформление: ${themeLabel}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'theme'}
              title={`Оформление · ${themeLabel}`}
              className={`lifeos-theme-button ${openMenu === 'theme' ? 'is-open' : ''}`}
            >
              <ThemeIcon className="h-4 w-4" /><span className="hidden lg:inline">Вид</span>
            </button>
            {openMenu === 'theme' && <div className="lifeos-nav-popover lifeos-theme-popover" role="menu" aria-label="Выбрать оформление">
              {LIFE_OS_THEMES.map((item) => {
                const Icon = item.id === 'night' ? Moon : item.id === 'evening' ? Sunset : Sun;
                return <button key={item.id} type="button" role="menuitemradio" aria-checked={theme === item.id} onClick={() => { onThemeChange(item.id); setOpenMenu(null); }} className={`lifeos-nav-menu-item ${theme === item.id ? 'is-active' : ''}`}>
                  <Icon className="h-4 w-4" /><span>{item.label}</span>{theme === item.id && <span className="lifeos-nav-menu-current">✓</span>}
                </button>;
              })}
            </div>}
          </div>
        </div>
      </div>
      {primaryNav(true)}
    </header>
  );
}

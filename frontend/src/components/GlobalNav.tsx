import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpenText,
  BriefcaseBusiness,
  CalendarCheck2,
  GraduationCap,
  Home,
  Lightbulb,
  Moon,
  MoreHorizontal,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Sparkles,
  Sun,
  Sunset,
  Wallet2,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { LIFE_OS_THEMES, LifeOsTheme } from '../theme';

export type LifeOsSection = 'hub' | 'work' | 'planner' | 'chitalka' | 'bio' | 'reflection' | 'learning' | 'household' | 'finance';
export type LifeOsNavMode = 'expanded' | 'compact' | 'hidden';

type NavLink = { id: LifeOsSection; label: string; icon: LucideIcon };
type NavGroup = { title: string; links: NavLink[] };

const PRIMARY_LINKS: NavLink[] = [
  { id: 'hub', label: 'Сегодня', icon: Home },
  { id: 'work', label: 'Работа', icon: BriefcaseBusiness },
  { id: 'planner', label: 'Планер', icon: CalendarCheck2 },
];

const MENU_GROUPS: NavGroup[] = [
  {
    title: 'ВТОРОЙ МОЗГ',
    links: [
      { id: 'chitalka', label: 'Читалка', icon: BookOpenText },
      { id: 'bio', label: 'База знаний', icon: Sparkles },
      { id: 'learning', label: 'Обучение', icon: GraduationCap },
      { id: 'reflection', label: 'Рефлексия', icon: Lightbulb },
    ],
  },
  {
    title: 'ОПОРА ЖИЗНИ',
    links: [
      { id: 'household', label: 'Быт', icon: Home },
      { id: 'finance', label: 'Финансы', icon: Wallet2 },
    ],
  },
];

const SIDEBAR_GROUPS: NavGroup[] = [
  { title: 'ФОКУС ДНЯ', links: [PRIMARY_LINKS[0], PRIMARY_LINKS[2]] },
  { title: 'ДЕЙСТВИЕ', links: [PRIMARY_LINKS[1]] },
  ...MENU_GROUPS,
];

export function GlobalNav({
  active,
  theme,
  navMode,
  readerMode,
  canGoBack,
  backLabel,
  onThemeChange,
  onNavigate,
  onQuickCapture,
  onBack,
  onNavModeChange,
}: {
  active: LifeOsSection;
  theme: LifeOsTheme;
  navMode: LifeOsNavMode;
  readerMode: boolean;
  canGoBack: boolean;
  backLabel?: string;
  onThemeChange: (theme: LifeOsTheme) => void;
  onNavigate: (section: LifeOsSection) => void;
  onQuickCapture: () => void;
  onBack: () => void;
  onNavModeChange: (mode: LifeOsNavMode) => void;
}) {
  const [openMenu, setOpenMenu] = useState<'spaces' | 'theme' | null>(null);
  const desktopRootRef = useRef<HTMLElement>(null);
  const mobileRootRef = useRef<HTMLElement>(null);
  const themeLabel = LIFE_OS_THEMES.find((item) => item.id === theme)?.label || 'Дневная';
  const captureShortcutLabel = typeof navigator !== 'undefined' && /Mac/i.test(navigator.platform)
    ? '⌘⌥K'
    : 'Ctrl+Alt+K';
  const ThemeIcon = theme === 'night' ? Moon : theme === 'evening' ? Sunset : Sun;

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      const insideDesktop = desktopRootRef.current?.contains(event.target) ?? false;
      const insideMobile = mobileRootRef.current?.contains(event.target) ?? false;
      if (!insideDesktop && !insideMobile) setOpenMenu(null);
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

  useEffect(() => {
    const aside = desktopRootRef.current;
    if (!aside) return;
    if (navMode === 'hidden') aside.setAttribute('inert', '');
    else aside.removeAttribute('inert');
  }, [navMode]);

  const navigate = (section: LifeOsSection) => {
    onNavigate(section);
    setOpenMenu(null);
  };

  const renderPrimaryNav = () => (
    <nav className="lifeos-mobile-primary" aria-label="Основные разделы">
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

  const renderThemeOptions = () => (
    <div className="lifeos-theme-options" role="menu" aria-label="Выбрать оформление">
      {LIFE_OS_THEMES.map((item) => {
        const Icon = item.id === 'night' ? Moon : item.id === 'evening' ? Sunset : Sun;
        return (
          <button
            key={item.id}
            type="button"
            role="menuitemradio"
            aria-checked={theme === item.id}
            onClick={() => { onThemeChange(item.id); setOpenMenu(null); }}
            className={`lifeos-nav-menu-item ${theme === item.id ? 'is-active' : ''}`}
          >
            <Icon className="h-4 w-4" />
            <span>{item.label}</span>
            {theme === item.id && <span className="lifeos-nav-menu-current">✓</span>}
          </button>
        );
      })}
    </div>
  );

  const renderSecondaryOptions = () => (
    <div className="lifeos-nav-popover lifeos-spaces-popover" role="menu" aria-label="Все разделы">
      {MENU_GROUPS.map((group) => (
        <section key={group.title} className="lifeos-nav-menu-group">
          <div className="lifeos-nav-menu-label">{group.title}</div>
          {group.links.map((link) => {
            const Icon = link.icon;
            return (
              <button
                key={link.id}
                type="button"
                role="menuitem"
                onClick={() => navigate(link.id)}
                className={`lifeos-nav-menu-item ${active === link.id ? 'is-active' : ''}`}
              >
                <Icon className="h-4 w-4" />
                <span>{link.label}</span>
                {active === link.id && <span className="lifeos-nav-menu-current">Открыто</span>}
              </button>
            );
          })}
        </section>
      ))}
    </div>
  );

  return (
    <>
      <aside
        className={`lifeos-desktop-sidebar ${navMode === 'compact' ? 'is-compact' : ''} ${navMode === 'hidden' ? 'is-hidden' : ''}`}
        ref={desktopRootRef}
        aria-label="Навигация Уклада"
        aria-hidden={navMode === 'hidden'}
      >
        <div className="lifeos-sidebar-scroll">
          <div className="lifeos-sidebar-brand-row">
            <button type="button" onClick={() => navigate('hub')} className="lifeos-brand lifeos-sidebar-brand" aria-label="Уклад — перейти на Сегодня" title="Уклад · Сегодня">
              <span className="lifeos-brand-mark"><Sparkles className="h-4 w-4" /></span>
              <span className="lifeos-brand-copy"><strong>Уклад</strong><small>твоя система жизни</small></span>
            </button>
            <button
              type="button"
              onClick={() => onNavModeChange(navMode === 'expanded' ? 'compact' : 'expanded')}
              aria-label={navMode === 'expanded' ? 'Свернуть главное меню' : 'Развернуть главное меню'}
              title={navMode === 'expanded' ? 'Свернуть меню' : 'Развернуть меню'}
              className="lifeos-sidebar-collapse"
            >
              {navMode === 'expanded' ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            </button>
          </div>

          {canGoBack && <button type="button" onClick={onBack} className="lifeos-sidebar-back" title={`Вернуться в раздел «${backLabel}»`}>
            <ArrowLeft className="h-4 w-4 shrink-0" /><span>Назад · {backLabel}</span>
          </button>}

          <button
            type="button"
            onClick={() => { setOpenMenu(null); onQuickCapture(); }}
            className="lifeos-capture-button lifeos-sidebar-capture"
            aria-keyshortcuts="Control+Alt+K Meta+Alt+K"
            title={`Быстро сохранить мысль или дело · ${captureShortcutLabel}`}
          >
            <span className="inline-flex items-center gap-2"><PenLine className="h-4 w-4" />Записать</span>
            <kbd>{captureShortcutLabel}</kbd>
          </button>

          <nav className="lifeos-sidebar-nav" aria-label="Все разделы">
            {SIDEBAR_GROUPS.map((group) => (
              <section key={group.title} className="lifeos-sidebar-group">
                <h2 className="lifeos-sidebar-label">{group.title}</h2>
                <div className="lifeos-sidebar-items">
                  {group.links.map((link) => {
                    const Icon = link.icon;
                    const selected = active === link.id;
                    return (
                      <button
                        key={link.id}
                        type="button"
                        onClick={() => navigate(link.id)}
                        aria-current={selected ? 'page' : undefined}
                        title={link.label}
                        className={`lifeos-nav-link ${selected ? 'is-active' : ''}`}
                      >
                        <Icon className="h-[17px] w-[17px] shrink-0" strokeWidth={selected ? 2.2 : 1.8} />
                        <span>{link.label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            ))}
          </nav>
        </div>

        <div className="lifeos-sidebar-footer">
          <button type="button" onClick={() => onNavModeChange('hidden')} className="lifeos-sidebar-hide" title="Полностью скрыть главное меню">
            <PanelLeftClose className="h-4 w-4" /><span>Скрыть меню</span>
          </button>
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu((current) => current === 'theme' ? null : 'theme')}
              aria-label={`Оформление: ${themeLabel}`}
              aria-haspopup="menu"
              aria-expanded={openMenu === 'theme'}
              className={`lifeos-theme-button lifeos-sidebar-theme ${openMenu === 'theme' ? 'is-open' : ''}`}
            >
              <ThemeIcon className="h-4 w-4" />
              <span>Оформление</span>
              <span className="lifeos-sidebar-theme-label">{themeLabel}</span>
            </button>
            {openMenu === 'theme' && <div className="lifeos-nav-popover lifeos-sidebar-theme-popover">{renderThemeOptions()}</div>}
          </div>
          <p className="lifeos-sidebar-hint">Сначала один следующий шаг. Остальное подождёт.</p>
        </div>
      </aside>

      <header className={`lifeos-global-header shrink-0 ${readerMode && navMode !== 'expanded' ? 'is-reader-collapsed' : ''}`} ref={mobileRootRef}>
        <div className="lifeos-nav-inner">
          <button type="button" onClick={() => navigate('hub')} className="lifeos-brand" aria-label="Уклад — перейти на Сегодня">
            <span className="lifeos-brand-mark"><Sparkles className="h-4 w-4" /></span>
            <span className="lifeos-brand-copy"><strong>Уклад</strong><small>твоя система жизни</small></span>
          </button>

          <div className="lifeos-nav-actions">
            {canGoBack && <button type="button" onClick={onBack} aria-label={`Назад в раздел «${backLabel}»`} title={`Назад · ${backLabel}`} className="lifeos-nav-utility lifeos-mobile-back">
              <ArrowLeft className="h-4 w-4" /><span>Назад</span>
            </button>}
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
              {openMenu === 'spaces' && renderSecondaryOptions()}
            </div>

            <button
              type="button"
              onClick={() => { setOpenMenu(null); onQuickCapture(); }}
              className="lifeos-capture-button"
              aria-keyshortcuts="Control+Alt+K Meta+Alt+K"
              title={`Быстро сохранить мысль или дело · ${captureShortcutLabel}`}
            >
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
              {openMenu === 'theme' && <div className="lifeos-nav-popover lifeos-theme-popover">{renderThemeOptions()}</div>}
            </div>
          </div>
        </div>
        {renderPrimaryNav()}
      </header>
      {navMode === 'hidden' && <button
        type="button"
        onClick={() => onNavModeChange(readerMode ? 'compact' : 'expanded')}
        aria-label="Показать главное меню"
        title="Показать главное меню"
        className="lifeos-nav-restore"
      >
        <PanelLeftOpen className="h-4 w-4" /><span>Меню</span>
      </button>}
    </>
  );
}

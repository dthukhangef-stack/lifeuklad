import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowLeft, MessageSquareText, PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { api } from './api';
import { Book, Flashcard, ReadingStats } from './types';
import { LibraryView, SidebarSection } from './components/LibraryView';
import { ReaderView } from './components/ReaderView';
import { AgentDrawer } from './components/AgentDrawer';
import { HubView } from './components/HubView';
import { GlobalNav } from './components/GlobalNav';
import type { LifeOsNavMode, LifeOsSection } from './components/GlobalNav';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { PlannerApp } from './components/PlannerApp';
import { BiohackingApp } from './components/biohacking/BiohackingApp';
import { ReflectionApp } from './components/reflection/ReflectionApp';
import { LearningApp } from './components/learning/LearningApp';
import { HouseholdApp } from './components/household/HouseholdApp';
import { FinanceApp } from './components/finance/FinanceApp';
import { WorkApp } from './components/WorkApp';
import { PLANNER_TASK_OPEN_EVENT, PlannerView } from './plannerStore';
import { LifeOsTheme, readLifeOsTheme, saveLifeOsTheme } from './theme';

function formatReadingMinutes(seconds: number): string {
  const totalMin = Math.floor(seconds / 60);
  if (totalMin < 60) {
    return `${totalMin} мин`;
  }
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h} ч ${m} мин` : `${h} ч`;
}

type LifeOsApp = LifeOsSection;

const SECTION_LABELS: Record<LifeOsSection, string> = {
  hub: 'Сегодня', work: 'Работа', planner: 'Планер', chitalka: 'Читалка', bio: 'База знаний',
  reflection: 'Рефлексия', learning: 'Обучение', household: 'Быт', finance: 'Финансы',
};

type ReaderJumpRequest = { bookId: string; paraIndex: number; highlightId?: string; seq: number };

export const App: React.FC = () => {
  const [activeApp, setActiveApp] = useState<LifeOsApp>('hub');
  const [navigationHistory, setNavigationHistory] = useState<LifeOsApp[]>([]);
  const navigationHistoryRef = useRef<LifeOsApp[]>([]);
  const activeAppRef = useRef<LifeOsApp>('hub');
  const [navMode, setNavMode] = useState<LifeOsNavMode>('expanded');
  const [theme, setTheme] = useState<LifeOsTheme>(() => readLifeOsTheme());
  const [showQuickCapture, setShowQuickCapture] = useState(false);
  const [readerJump, setReaderJump] = useState<ReaderJumpRequest | null>(null);
  const [bioEntryJump, setBioEntryJump] = useState<{ entryId: string; seq: number } | null>(null);
  const [reflectionEntryJump, setReflectionEntryJump] = useState<{ entryId: string; seq: number } | null>(null);
  const [householdNoteJump, setHouseholdNoteJump] = useState<{ noteId: string; seq: number } | null>(null);
  const [householdChoreJump, setHouseholdChoreJump] = useState<{ choreId: string; seq: number } | null>(null);
  const [learningEntryJump, setLearningEntryJump] = useState<{ topicId: string; entryId: string; seq: number } | null>(null);
  const [workActionJump, setWorkActionJump] = useState<{ actionId: string; seq: number } | null>(null);
  const [workProjectJump, setWorkProjectJump] = useState<{ projectId: string; seq: number } | null>(null);
  const [plannerTaskJump, setPlannerTaskJump] = useState<{ taskId: string; seq: number } | null>(null);
  const plannerTaskJumpSeq = useRef(0);
  const [plannerViewJump, setPlannerViewJump] = useState<{ view: PlannerView; seq: number } | null>(null);
  const plannerViewJumpSeq = useRef(0);

  // Shared toast used by all Life OS sections
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  useEffect(() => { saveLifeOsTheme(theme); }, [theme]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      // Ctrl+K is reserved by several browsers and `key` changes with the
      // active keyboard layout. Use a non-reserved chord and physical key code.
      if ((event.metaKey || event.ctrlKey) && event.altKey && event.code === 'KeyK' && !event.repeat) {
        event.preventDefault();
        setShowQuickCapture(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const transitionTo = useCallback((section: LifeOsSection) => {
    const current = activeAppRef.current;
    if (current !== section) {
      const nextHistory = [...navigationHistoryRef.current, current].slice(-30);
      navigationHistoryRef.current = nextHistory;
      setNavigationHistory(nextHistory);
    }
    activeAppRef.current = section;
    setActiveApp(section);
    setNavMode(section === 'chitalka' ? 'compact' : 'expanded');
  }, []);

  const openPlannerView = useCallback((view: PlannerView) => {
    setPlannerViewJump({ view, seq: ++plannerViewJumpSeq.current });
    transitionTo('planner');
  }, [transitionTo]);

  useEffect(() => {
    const openPlannerTask = (event: Event) => {
      const taskId = (event as CustomEvent<{ taskId?: string }>).detail?.taskId;
      if (!taskId) return;
      setPlannerTaskJump({ taskId, seq: ++plannerTaskJumpSeq.current });
      transitionTo('planner');
    };
    window.addEventListener(PLANNER_TASK_OPEN_EVENT, openPlannerTask);
    return () => window.removeEventListener(PLANNER_TASK_OPEN_EVENT, openPlannerTask);
  }, [transitionTo]);

  const navigate = useCallback((section: LifeOsSection) => {
    if (section === 'chitalka') setReaderJump(null);
    transitionTo(section);
  }, [transitionTo]);

  const goBack = useCallback(() => {
    const nextHistory = [...navigationHistoryRef.current];
    const previous = nextHistory.pop();
    if (!previous) return;
    navigationHistoryRef.current = nextHistory;
    setNavigationHistory(nextHistory);
    activeAppRef.current = previous;
    setActiveApp(previous);
    setNavMode(previous === 'chitalka' ? 'compact' : 'expanded');
  }, []);

  const goBackOrHome = useCallback(() => {
    if (navigationHistoryRef.current.length) goBack();
    else navigate('hub');
  }, [goBack, navigate]);

  const backSection = navigationHistory[navigationHistory.length - 1];
  const backLabel = backSection ? SECTION_LABELS[backSection] : undefined;

  const openReader = useCallback((bookId: string, paraIndex = 0, highlightId?: string) => {
    setReaderJump({ bookId, paraIndex, highlightId, seq: Date.now() });
    transitionTo('chitalka');
  }, [transitionTo]);

  const openBioEntry = useCallback((entryId: string) => {
    setBioEntryJump({ entryId, seq: Date.now() });
    transitionTo('bio');
  }, [transitionTo]);

  const openReflectionEntry = useCallback((entryId: string) => {
    setReflectionEntryJump({ entryId, seq: Date.now() });
    transitionTo('reflection');
  }, [transitionTo]);
  const openHouseholdNote = useCallback((noteId: string) => {
    setHouseholdNoteJump({ noteId, seq: Date.now() });
    transitionTo('household');
  }, [transitionTo]);
  const openHouseholdChore = useCallback((choreId: string) => {
    setHouseholdChoreJump({ choreId, seq: Date.now() });
    transitionTo('household');
  }, [transitionTo]);
  const openLearningEntry = useCallback((topicId: string, entryId: string) => {
    setLearningEntryJump({ topicId, entryId, seq: Date.now() });
    transitionTo('learning');
  }, [transitionTo]);

  const openWorkAction = useCallback((actionId: string) => {
    setWorkActionJump({ actionId, seq: Date.now() });
    transitionTo('work');
  }, [transitionTo]);

  const openWorkProject = useCallback((projectId: string) => {
    setWorkProjectJump({ projectId, seq: Date.now() });
    transitionTo('work');
  }, [transitionTo]);

  const toggleReaderNavigation = useCallback(() => {
    const isMobile = window.matchMedia('(max-width: 760px)').matches;
    setNavMode((mode) => {
      if (isMobile) return mode === 'expanded' ? 'compact' : 'expanded';
      if (mode === 'hidden') return 'expanded';
      return mode === 'expanded' ? 'compact' : 'hidden';
    });
  }, []);

  const isLegacySection = !['hub', 'planner', 'work'].includes(activeApp);

  return (
    <div className="lifeos-app-shell h-screen w-screen flex overflow-hidden bg-white text-slate-900" data-lifeos-theme={theme} data-reader-mode={activeApp === 'chitalka' ? 'true' : undefined}>
      <GlobalNav
        active={activeApp}
        theme={theme}
        navMode={navMode}
        readerMode={activeApp === 'chitalka'}
        canGoBack={navigationHistory.length > 0}
        backLabel={backLabel}
        onThemeChange={setTheme}
        onNavigate={navigate}
        onQuickCapture={() => setShowQuickCapture(true)}
        onBack={goBack}
        onNavModeChange={setNavMode}
      />
      <main className={`lifeos-content min-w-0 flex-1 min-h-0 overflow-hidden ${isLegacySection ? 'legacy-light-skin' : ''}`}>
        {activeApp === 'hub' && <HubView onOpenApp={navigate} onOpenPlannerView={openPlannerView} onOpenBook={openReader} onOpenProject={openWorkProject} onQuickCapture={() => setShowQuickCapture(true)} notify={notify} />}
        {activeApp === 'work' && <WorkApp notify={notify} onOpenPlanner={() => navigate('planner')} requestedAction={workActionJump} onRequestConsumed={() => setWorkActionJump(null)} requestedProject={workProjectJump} onProjectRequestConsumed={() => setWorkProjectJump(null)} />}
        {activeApp === 'planner' && <PlannerApp notify={notify} onOpenReader={openReader} onOpenBioEntry={openBioEntry} onOpenReflectionEntry={openReflectionEntry} onOpenHouseholdNote={openHouseholdNote} onOpenHouseholdChore={openHouseholdChore} onOpenLearningEntry={openLearningEntry} onOpenWorkAction={openWorkAction} requestedTask={plannerTaskJump} onTaskRequestConsumed={() => setPlannerTaskJump(null)} requestedView={plannerViewJump} onViewRequestConsumed={() => setPlannerViewJump(null)} />}
        {activeApp === 'chitalka' && (
          <ChitalkaApp
            onExit={goBackOrHome}
            canGoBack={navigationHistory.length > 0}
            backLabel={backLabel}
            navMode={navMode}
            onToggleGlobalNav={toggleReaderNavigation}
            requestedOpen={readerJump}
            onRequestConsumed={() => setReaderJump(null)}
          />
        )}
        {activeApp === 'bio' && (
          <BiohackingApp
            onExit={goBackOrHome}
            notify={notify}
            onOpenReader={openReader}
            requestedEntryId={bioEntryJump}
            onEntryRequestConsumed={() => setBioEntryJump(null)}
          />
        )}
        {activeApp === 'reflection' && <ReflectionApp onExit={goBackOrHome} notify={notify} requestedEntry={reflectionEntryJump} onEntryRequestConsumed={() => setReflectionEntryJump(null)} />}
        {activeApp === 'learning' && <LearningApp onExit={goBackOrHome} notify={notify} requestedEntry={learningEntryJump} onEntryRequestConsumed={() => setLearningEntryJump(null)} />}
        {activeApp === 'household' && <HouseholdApp onExit={goBackOrHome} notify={notify} requestedNote={householdNoteJump} requestedChore={householdChoreJump} onRequestConsumed={() => { setHouseholdNoteJump(null); setHouseholdChoreJump(null); }} />}
        {activeApp === 'finance' && <FinanceApp onExit={goBackOrHome} notify={notify} />}
      </main>
      {toast && activeApp !== 'chitalka' && (
        <div role="status" aria-live="polite" className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[65] max-w-[calc(100vw-24px)] px-4 py-2.5 rounded-xl bg-slate-900 text-xs font-semibold text-white shadow-xl">
          {toast}
        </div>
      )}
      {showQuickCapture && (
        <QuickCaptureModal
          onClose={() => setShowQuickCapture(false)}
          notify={notify}
        />
      )}
    </div>
  );
};

const ChitalkaApp: React.FC<{
  onExit: () => void;
  canGoBack: boolean;
  backLabel?: string;
  navMode: LifeOsNavMode;
  onToggleGlobalNav: () => void;
  requestedOpen: ReaderJumpRequest | null;
  onRequestConsumed: () => void;
}> = ({ onExit, canGoBack, backLabel, navMode, onToggleGlobalNav, requestedOpen, onRequestConsumed }) => {
  const [books, setBooks] = useState<Book[]>([]);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [jumpPara, setJumpPara] = useState<number | undefined>(undefined);
  const [jumpHighlightId, setJumpHighlightId] = useState<string | undefined>(undefined);
  const [focusMode, setFocusMode] = useState(false);
  const [isMobileReaderViewport, setIsMobileReaderViewport] = useState(() => window.matchMedia('(max-width: 760px)').matches);
  const [currentLibSection, setCurrentLibSection] = useState<SidebarSection>('all');
  const [requestedLibSection, setRequestedLibSection] = useState<{
    section: SidebarSection;
    seq: number;
  } | null>(null);
  const [requestedReaderNav, setRequestedReaderNav] = useState<{
    target: 'highlights' | 'cards' | 'reflections';
    seq: number;
  } | null>(null);

  const [stats, setStats] = useState<ReadingStats>({
    today_seconds: 43 * 60,
    week_seconds: 43 * 60,
    month_seconds: 259 * 60,
  });

  // Agent context & drawer
  const [showAgent, setShowAgent] = useState(false);
  const [agentCtx, setAgentCtx] = useState<{
    book: Book | null;
    currentPara: number;
    highlightsCount: number;
    audioNotesCount: number;
    cardsCount: number;
  }>({
    book: null,
    currentPara: 0,
    highlightsCount: 0,
    audioNotesCount: 0,
    cardsCount: 0,
  });
  const [externalCreatedCard, setExternalCreatedCard] = useState<Flashcard | null>(null);

  // Toast notification
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  const refreshBooks = useCallback(async () => {
    const res = await api.listBooks();
    setBooks(res.books);
  }, []);

  useEffect(() => {
    const query = window.matchMedia('(max-width: 760px)');
    const update = () => setIsMobileReaderViewport(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  useEffect(() => {
    refreshBooks();
    api.getStats().then(setStats).catch(() => {});
  }, [refreshBooks]);

  // Active reading time tracker (ticks every 15s while user was recently active or inside a book)
  const lastActivityRef = useRef<number>(Date.now());
  useEffect(() => {
    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    window.addEventListener('mousemove', bump);
    window.addEventListener('keydown', bump);
    window.addEventListener('click', bump);

    const interval = window.setInterval(() => {
      const idleMs = Date.now() - lastActivityRef.current;
      if (idleMs < 90_000) {
        api
          .tickReadingTime(15)
          .then(setStats)
          .catch(() => {});
      }
    }, 15_000);

    return () => {
      window.removeEventListener('mousemove', bump);
      window.removeEventListener('keydown', bump);
      window.removeEventListener('click', bump);
      window.clearInterval(interval);
    };
  }, []);

  const handleOpenBook = (bookId: string, paraIdx?: number, highlightId?: string) => {
    setJumpPara(paraIdx);
    setJumpHighlightId(highlightId);
    setActiveBookId(bookId);
  };

  useEffect(() => {
    if (!requestedOpen) return;
    handleOpenBook(requestedOpen.bookId, requestedOpen.paraIndex, requestedOpen.highlightId);
    onRequestConsumed();
    // The request is sequence-keyed so opening the same book and paragraph twice still works.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requestedOpen?.seq]);

  const handleBackToLibrary = () => {
    setActiveBookId(null);
    setJumpPara(undefined);
    setJumpHighlightId(undefined);
    refreshBooks();
  };

  const readerChromeDark = focusMode || !!activeBookId;
  const globalNavExpanded = isMobileReaderViewport ? navMode === 'expanded' : navMode !== 'hidden';

  const handleTopNav = (item: 'books' | 'quotes' | 'cards' | 'reflections') => {
    if (activeBookId) {
      if (item === 'books') {
        handleBackToLibrary();
        setCurrentLibSection('all');
        setRequestedLibSection({ section: 'all', seq: Date.now() });
      } else {
        setRequestedReaderNav({
          target: item === 'quotes' ? 'highlights' : item === 'cards' ? 'cards' : 'reflections',
          seq: Date.now(),
        });
      }
      return;
    }

    const sec: SidebarSection =
      item === 'books'
        ? 'all'
        : item === 'quotes'
        ? 'quotes'
        : item === 'cards'
        ? 'cards'
        : 'reflections';
    setCurrentLibSection(sec);
    setRequestedLibSection({ section: sec, seq: Date.now() });
  };

  return (
    <div
      className={`h-full w-full min-h-0 min-w-0 flex flex-col overflow-hidden transition-colors duration-300 ${
        readerChromeDark ? 'bg-[#090b0f] text-[#cfd6e2]' : 'bg-[#eef2ef] text-[#171b20]'
      }`}
    >
      <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
      {/* Top Shell Header with interactive navigation */}
      <header
        className={`px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 transition-colors ${
          readerChromeDark ? 'bg-[#090b0f] text-[#677080]' : 'bg-[#eef2ef] text-[#181c22]'
        }`}
      >
        <div className="flex items-center gap-2 text-xs sm:text-[13px] min-w-0">
          <button
            type="button"
            onClick={onExit}
            aria-label={canGoBack ? `Вернуться в раздел «${backLabel}»` : 'Вернуться в Уклад'}
            title={canGoBack ? `Назад · ${backLabel}` : 'Вернуться в Уклад'}
            className={`inline-flex items-center gap-1.5 transition cursor-pointer ${
              readerChromeDark ? 'text-[#aeb7c6] hover:text-white' : 'text-[#5b656e] hover:text-black'
            }`}
          >
            <ArrowLeft className="h-3.5 w-3.5 shrink-0" />
            <span>{canGoBack ? `Назад · ${backLabel}` : 'Уклад'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleGlobalNav}
            aria-label="Скрыть или показать главное меню"
            aria-expanded={globalNavExpanded}
            title="Скрыть или показать главное меню"
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-semibold transition ${readerChromeDark ? 'border-white/10 bg-white/[0.04] text-[#cfd6e2] hover:bg-white/[0.1]' : 'border-black/10 bg-white text-[#303941] hover:bg-white'}`}
          >
            {globalNavExpanded ? <PanelLeftClose className="h-3.5 w-3.5" /> : <PanelLeftOpen className="h-3.5 w-3.5" />}
            <span>Меню</span>
          </button>
          <button
            onClick={() => handleTopNav('books')}
            title="Открыть библиотеку книг"
            className={`font-bold cursor-pointer transition ${
              readerChromeDark
                ? 'text-[#aeb7c6] hover:text-white'
                : 'text-[#12161b] hover:text-[#2b4c6f]'
            }`}
          >
            Читалка
          </button>
          <nav className="hidden md:flex items-center gap-1.5 ml-1">
            {[
              { id: 'books' as const, label: 'Книги', libMatch: ['all', 'reading', 'finished', 'archived'] },
              { id: 'quotes' as const, label: 'цитаты', libMatch: ['quotes'] },
              { id: 'cards' as const, label: 'карточки', libMatch: ['cards'] },
              { id: 'reflections' as const, label: 'аудиоразмышления', libMatch: ['reflections'] },
            ].map((nav, idx) => {
              const isActiveInLib = !activeBookId && nav.libMatch.includes(currentLibSection);
              return (
                <React.Fragment key={nav.id}>
                  {idx > 0 && (
                    <span className={readerChromeDark ? 'text-[#434b59]' : 'text-[#9aa3ac]'}>·</span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleTopNav(nav.id)}
                    className={`cursor-pointer px-1.5 py-0.5 rounded-md transition ${
                      isActiveInLib
                        ? readerChromeDark
                          ? 'text-white bg-white/[0.08] font-medium'
                          : 'text-[#11151b] bg-black/[0.07] font-semibold'
                        : readerChromeDark
                        ? 'text-[#737d8f] hover:text-white hover:bg-white/[0.05]'
                        : 'text-[#5b656f] hover:text-black hover:bg-black/[0.05]'
                    }`}
                  >
                    {nav.label}
                  </button>
                </React.Fragment>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-4 sm:gap-6 ml-auto">
          {/* Live Today / Week / Month reading time counters */}
          <div
            className={`hidden sm:flex items-center gap-4 text-xs ${
              readerChromeDark ? 'text-[#5c6472]' : 'text-[#5a646e]'
            }`}
          >
            <span>
              Сегодня{' '}
              <strong className={readerChromeDark ? 'text-[#828c9c]' : 'text-[#12161b]'}>
                {formatReadingMinutes(stats.today_seconds)}
              </strong>
            </span>
            <span>
              Неделя{' '}
              <strong className={readerChromeDark ? 'text-[#828c9c]' : 'text-[#12161b]'}>
                {formatReadingMinutes(stats.week_seconds)}
              </strong>
            </span>
            <span>
              Месяц{' '}
              <strong className={readerChromeDark ? 'text-[#828c9c]' : 'text-[#12161b]'}>
                {formatReadingMinutes(stats.month_seconds)}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`hidden lg:inline text-[11px] ${
                readerChromeDark ? 'text-[#444b57]' : 'text-[#859099]'
              }`}
            >
              Читалка v52
            </span>
            <button
              onClick={() => setFocusMode(!focusMode)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition shadow-sm ${
                readerChromeDark
                  ? 'bg-white text-[#0d1015] hover:bg-[#e5e9f0]'
                  : 'bg-white hover:bg-[#f8faf9] text-[#14181e] border border-black/10'
              }`}
            >
              {focusMode ? 'Выйти из режима' : 'Режим чтения'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Dark Rounded Reader Container */}
      <div
        className={`flex-1 min-h-0 flex flex-col overflow-hidden transition-all ${
          focusMode
            ? 'mx-0 mb-0 rounded-none border-t border-white/[0.06]'
            : 'mx-2.5 sm:mx-4 mb-2.5 sm:mb-3.5 rounded-2xl shadow-2xl border border-black/15'
        } bg-[#0e1116]`}
      >
        {activeBookId ? (
          <ReaderView
            bookId={activeBookId}
            initialJumpPara={jumpPara}
            initialHighlightId={jumpHighlightId}
            onBackToLibrary={handleBackToLibrary}
            onContextUpdate={setAgentCtx}
            externalCreatedCard={externalCreatedCard}
            requestedNav={requestedReaderNav}
            notify={notify}
          />
        ) : (
          <LibraryView
            books={books}
            onOpenBook={handleOpenBook}
            onBooksChanged={refreshBooks}
            requestedSection={requestedLibSection}
            onSectionChange={setCurrentLibSection}
            notify={notify}
          />
        )}
      </div>

      {/* Floating bottom-right Agent Chat Button matching frame_002, frame_024, frame_028 */}
      <button
        onClick={() => setShowAgent(true)}
        title="Открыть ИИ-агента книги («Гермес»)"
        className="fixed bottom-5 right-5 z-40 w-11 h-11 rounded-full bg-white text-[#12161d] hover:scale-105 shadow-xl border border-black/10 flex items-center justify-center transition"
      >
        <MessageSquareText className="w-5 h-5" />
      </button>

      {/* Slide-over Agent Drawer */}
      {showAgent && (
        <AgentDrawer
          book={
            activeBookId
              ? agentCtx.book || books.find((b) => b.id === activeBookId) || null
              : books[0] || null
          }
          currentParagraph={activeBookId ? agentCtx.currentPara : 0}
          highlightsCount={
            activeBookId ? agentCtx.highlightsCount : books[0]?.highlights_count || 0
          }
          audioNotesCount={
            activeBookId ? agentCtx.audioNotesCount : books[0]?.audio_notes_count || 0
          }
          cardsCount={activeBookId ? agentCtx.cardsCount : books[0]?.cards_count || 0}
          onClose={() => setShowAgent(false)}
          onCardCreated={(card) => {
            setExternalCreatedCard(card);
            notify('Агент создал новую карточку мысли');
          }}
        />
      )}

      {/* Subtle Toast */}
      {toast && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-4 py-2 rounded-xl bg-[#1f2633] border border-white/15 text-xs font-medium text-white shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
};

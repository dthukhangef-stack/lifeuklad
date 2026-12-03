import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { api } from './api';
import { Book, Flashcard, ReadingStats } from './types';
import { LibraryView, SidebarSection } from './components/LibraryView';
import { ReaderView } from './components/ReaderView';
import { AgentDrawer } from './components/AgentDrawer';
import { HubView } from './components/HubView';
import { GlobalNav, LifeOsSection } from './components/GlobalNav';
import { QuickCaptureModal } from './components/QuickCaptureModal';
import { PlannerApp } from './components/PlannerApp';
import { BiohackingApp } from './components/biohacking/BiohackingApp';
import { ReflectionApp } from './components/reflection/ReflectionApp';
import { LearningApp } from './components/learning/LearningApp';
import { HouseholdApp } from './components/household/HouseholdApp';
import { FinanceApp } from './components/finance/FinanceApp';
import { WorkApp } from './components/WorkApp';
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

type ReaderJumpRequest = { bookId: string; paraIndex: number; highlightId?: string; seq: number };

export const App: React.FC = () => {
  const [activeApp, setActiveApp] = useState<LifeOsApp>('hub');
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

  // Shared toast used by all Life OS sections
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  useEffect(() => { saveLifeOsTheme(theme); }, [theme]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setShowQuickCapture((open) => !open);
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

  const navigate = useCallback((section: LifeOsSection) => {
    if (section === 'chitalka') setReaderJump(null);
    setActiveApp(section);
  }, []);

  const openReader = useCallback((bookId: string, paraIndex = 0, highlightId?: string) => {
    setReaderJump({ bookId, paraIndex, highlightId, seq: Date.now() });
    setActiveApp('chitalka');
  }, []);

  const openBioEntry = useCallback((entryId: string) => {
    setBioEntryJump({ entryId, seq: Date.now() });
    setActiveApp('bio');
  }, []);

  const openReflectionEntry = useCallback((entryId: string) => {
    setReflectionEntryJump({ entryId, seq: Date.now() });
    setActiveApp('reflection');
  }, []);
  const openHouseholdNote = useCallback((noteId: string) => {
    setHouseholdNoteJump({ noteId, seq: Date.now() });
    setActiveApp('household');
  }, []);
  const openHouseholdChore = useCallback((choreId: string) => {
    setHouseholdChoreJump({ choreId, seq: Date.now() });
    setActiveApp('household');
  }, []);
  const openLearningEntry = useCallback((topicId: string, entryId: string) => {
    setLearningEntryJump({ topicId, entryId, seq: Date.now() });
    setActiveApp('learning');
  }, []);

  const openWorkAction = useCallback((actionId: string) => {
    setWorkActionJump({ actionId, seq: Date.now() });
    setActiveApp('work');
  }, []);

  const openWorkProject = useCallback((projectId: string) => {
    setWorkProjectJump({ projectId, seq: Date.now() });
    setActiveApp('work');
  }, []);

  const isLegacySection = !['hub', 'planner', 'work'].includes(activeApp);

  return (
    <div className="lifeos-app-shell h-screen w-screen flex overflow-hidden bg-white text-slate-900" data-lifeos-theme={theme}>
      <GlobalNav active={activeApp} theme={theme} onThemeChange={setTheme} onNavigate={navigate} onQuickCapture={() => setShowQuickCapture(true)} />
      <main className={`lifeos-content min-w-0 flex-1 min-h-0 overflow-hidden ${isLegacySection ? 'legacy-light-skin' : ''}`}>
        {activeApp === 'hub' && <HubView onOpenApp={navigate} onOpenBook={openReader} onOpenProject={openWorkProject} onQuickCapture={() => setShowQuickCapture(true)} notify={notify} />}
        {activeApp === 'work' && <WorkApp notify={notify} onOpenPlanner={() => navigate('planner')} requestedAction={workActionJump} onRequestConsumed={() => setWorkActionJump(null)} requestedProject={workProjectJump} onProjectRequestConsumed={() => setWorkProjectJump(null)} />}
        {activeApp === 'planner' && <PlannerApp notify={notify} onOpenReader={openReader} onOpenBioEntry={openBioEntry} onOpenReflectionEntry={openReflectionEntry} onOpenHouseholdNote={openHouseholdNote} onOpenHouseholdChore={openHouseholdChore} onOpenLearningEntry={openLearningEntry} onOpenWorkAction={openWorkAction} />}
        {activeApp === 'chitalka' && (
          <ChitalkaApp
            onExit={() => navigate('hub')}
            requestedOpen={readerJump}
            onRequestConsumed={() => setReaderJump(null)}
          />
        )}
        {activeApp === 'bio' && (
          <BiohackingApp
            onExit={() => navigate('hub')}
            notify={notify}
            onOpenReader={openReader}
            requestedEntryId={bioEntryJump}
            onEntryRequestConsumed={() => setBioEntryJump(null)}
          />
        )}
        {activeApp === 'reflection' && <ReflectionApp onExit={() => navigate('hub')} notify={notify} requestedEntry={reflectionEntryJump} onEntryRequestConsumed={() => setReflectionEntryJump(null)} />}
        {activeApp === 'learning' && <LearningApp onExit={() => navigate('hub')} notify={notify} requestedEntry={learningEntryJump} onEntryRequestConsumed={() => setLearningEntryJump(null)} />}
        {activeApp === 'household' && <HouseholdApp onExit={() => navigate('hub')} notify={notify} requestedNote={householdNoteJump} requestedChore={householdChoreJump} onRequestConsumed={() => { setHouseholdNoteJump(null); setHouseholdChoreJump(null); }} />}
        {activeApp === 'finance' && <FinanceApp onExit={() => navigate('hub')} notify={notify} />}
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
  requestedOpen: ReaderJumpRequest | null;
  onRequestConsumed: () => void;
}> = ({ onExit, requestedOpen, onRequestConsumed }) => {
  const [books, setBooks] = useState<Book[]>([]);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [jumpPara, setJumpPara] = useState<number | undefined>(undefined);
  const [jumpHighlightId, setJumpHighlightId] = useState<string | undefined>(undefined);
  const [focusMode, setFocusMode] = useState(false);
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
      className={`h-screen w-screen flex flex-col overflow-hidden transition-colors duration-300 ${
        focusMode ? 'bg-[#090b0f] text-[#cfd6e2]' : 'bg-[#eef2ef] text-[#171b20]'
      }`}
    >
      <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
      {/* Top Shell Header with interactive navigation */}
      <header
        className={`px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 shrink-0 transition-colors ${
          focusMode ? 'bg-[#090b0f] text-[#677080]' : 'bg-[#eef2ef] text-[#181c22]'
        }`}
      >
        <div className="flex items-center gap-2 text-xs sm:text-[13px] min-w-0">
          <button
            onClick={onExit}
            title="Вернуться в Уклад — к списку разделов Life OS"
            className={`transition cursor-pointer ${
              focusMode ? 'text-[#6c7687] hover:text-[#cfd6e2]' : 'text-[#5b656e] hover:text-black'
            }`}
          >
            ← Уклад
          </button>
          <button
            onClick={() => handleTopNav('books')}
            title="Открыть библиотеку книг"
            className={`font-bold cursor-pointer transition ${
              focusMode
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
                    <span className={focusMode ? 'text-[#434b59]' : 'text-[#9aa3ac]'}>·</span>
                  )}
                  <button
                    type="button"
                    onClick={() => handleTopNav(nav.id)}
                    className={`cursor-pointer px-1.5 py-0.5 rounded-md transition ${
                      isActiveInLib
                        ? focusMode
                          ? 'text-white bg-white/[0.08] font-medium'
                          : 'text-[#11151b] bg-black/[0.07] font-semibold'
                        : focusMode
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
              focusMode ? 'text-[#5c6472]' : 'text-[#5a646e]'
            }`}
          >
            <span>
              Сегодня{' '}
              <strong className={focusMode ? 'text-[#828c9c]' : 'text-[#12161b]'}>
                {formatReadingMinutes(stats.today_seconds)}
              </strong>
            </span>
            <span>
              Неделя{' '}
              <strong className={focusMode ? 'text-[#828c9c]' : 'text-[#12161b]'}>
                {formatReadingMinutes(stats.week_seconds)}
              </strong>
            </span>
            <span>
              Месяц{' '}
              <strong className={focusMode ? 'text-[#828c9c]' : 'text-[#12161b]'}>
                {formatReadingMinutes(stats.month_seconds)}
              </strong>
            </span>
          </div>

          <div className="flex items-center gap-3">
            <span
              className={`hidden lg:inline text-[11px] ${
                focusMode ? 'text-[#444b57]' : 'text-[#859099]'
              }`}
            >
              Читалка v52
            </span>
            <button
              onClick={() => setFocusMode(!focusMode)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition shadow-sm ${
                focusMode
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

import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpenText,
  Bot,
  CalendarCheck2,
  CalendarDays,
  GraduationCap,
  Home,
  Lightbulb,
  Lock,
  Sparkles,
  Wallet2,
} from 'lucide-react';
import { api } from '../api';
import { bioApi } from '../bioApi';
import { reflectionApi } from '../reflectionApi';
import { learningApi } from '../learningApi';
import { householdApi } from '../householdApi';
import { financeApi } from '../financeApi';
import { Book } from '../types';
import { loadPlannerState, PlannerTask, plannerDurationLabel, seedPlannerDemoTasks, startFocusSession, subscribePlanner } from '../plannerStore';
import { parseReaderRef } from '../crossLinks';
import { SecurityModal } from './SecurityModal';
import { AssistantDrawer } from './AssistantDrawer';

type HubApp = 'planner' | 'chitalka' | 'bio' | 'reflection' | 'learning' | 'household' | 'finance';

type ModuleCardProps = {
  title: string;
  description: string;
  metric: string;
  icon: React.ElementType;
  onClick: () => void;
  accent?: string;
};

function ModuleCard({ title, description, metric, icon: Icon, onClick, accent }: ModuleCardProps) {
  return (
    <button type="button" onClick={onClick} className="lifeos-home-card group rounded-3xl border p-5 sm:p-6 text-left transition duration-200 hover:-translate-y-0.5">
      <div className="lifeos-home-card-icon flex h-11 w-11 items-center justify-center rounded-2xl border mb-4" style={accent ? { color: accent } : undefined}>
        <Icon className="h-5 w-5" strokeWidth={1.8} />
      </div>
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-[17px] font-bold tracking-tight text-slate-900">{title}</h3>
        <ArrowRight className="mt-0.5 h-4 w-4 shrink-0 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-emerald-800" />
      </div>
      <p className="mt-1.5 min-h-[48px] text-sm leading-relaxed text-slate-600">{description}</p>
      <div className="mt-4 text-[11px] font-semibold tracking-wide text-slate-500">{metric}</div>
    </button>
  );
}

export function HubView({ onOpenApp, onOpenBook }: {
  onOpenApp: (app: HubApp) => void;
  onOpenBook: (bookId: string, paraIndex: number) => void;
}) {
  const [booksCount, setBooksCount] = useState<number | null>(null);
  const [bookCatalog, setBookCatalog] = useState<Book[]>([]);
  const [continueBook, setContinueBook] = useState<Book | null>(null);
  const [bioEntries, setBioEntries] = useState<number | null>(null);
  const [bioSummary, setBioSummary] = useState<{ relations: number; mindmaps: number } | null>(null);
  const [reflCount, setReflCount] = useState<number | null>(null);
  const [learnTopics, setLearnTopics] = useState<number | null>(null);
  const [learnSummary, setLearnSummary] = useState<{ concepts: number; cards: number; mindmaps: number } | null>(null);
  const [householdAlerts, setHouseholdAlerts] = useState<number | null>(null);
  const [financeBalance, setFinanceBalance] = useState<number | null>(null);
  const [nextTask, setNextTask] = useState<PlannerTask | null>(null);
  const [showSecurity, setShowSecurity] = useState(false);
  const [showAssistant, setShowAssistant] = useState(false);

  useEffect(() => {
    seedPlannerDemoTasks();
    const syncPlanner = () => {
      const state = loadPlannerState();
      setNextTask(state.tasks.filter((task) => !task.done).sort((a, b) => `${a.dateKey} ${a.time || '99:99'}`.localeCompare(`${b.dateKey} ${b.time || '99:99'}`))[0] || null);
    };
    syncPlanner();
    const unsubscribePlanner = subscribePlanner(syncPlanner);
    api.listBooks().then((r) => {
      const active = r.books.find((book) => book.status === 'reading' && book.total_paragraphs > 0) || null;
      setBooksCount(r.books.length);
      setBookCatalog(r.books);
      setContinueBook(active);
    }).catch(() => {});
    bioApi.getStats().then((s) => {
      setBioEntries(s.entries);
      setBioSummary({ relations: s.relations, mindmaps: s.mindmaps });
    }).catch(() => {});
    reflectionApi.getStats().then((s) => setReflCount(s.total)).catch(() => {});
    learningApi.getStats().then((s) => {
      setLearnTopics(s.topics);
      setLearnSummary({ concepts: s.concepts, cards: s.cards, mindmaps: s.mindmaps });
    }).catch(() => {});
    householdApi.getStats().then((s) => setHouseholdAlerts(s.chores_overdue + s.chores_due_today)).catch(() => {});
    financeApi.getStats().then((s) => setFinanceBalance(s.current_balance)).catch(() => {});
    return unsubscribePlanner;
  }, []);

  const nextTaskBook = nextTask?.area === 'reading'
    ? bookCatalog.find((book) => `${nextTask.title} ${nextTask.sourceLabel}`.toLocaleLowerCase().includes(book.title.toLocaleLowerCase())) || continueBook
    : null;
  const nextTaskReader = nextTask
    ? parseReaderRef(nextTask.sourceRef) || (nextTaskBook ? { bookId: nextTaskBook.id, paraIndex: nextTaskBook.current_paragraph } : null)
    : null;
  const openNextTask = () => {
    if (nextTaskReader) onOpenBook(nextTaskReader.bookId, nextTaskReader.paraIndex);
    else onOpenApp('planner');
  };
  const startNextTask = () => {
    if (!nextTask) { onOpenApp('planner'); return; }
    startFocusSession(nextTask.id, Math.min(nextTask.minutes ?? 15, 240));
    if (nextTaskReader) onOpenBook(nextTaskReader.bookId, nextTaskReader.paraIndex);
    else onOpenApp('planner');
  };

  return (
    <div className="lifeos-home-shell legacy-light-skin relative flex h-screen w-screen flex-col overflow-hidden">
      <div className="lifeos-home-bg pointer-events-none absolute inset-0" />
      <div className="relative flex-1 overflow-y-auto">
        <div className="mx-auto max-w-6xl px-5 py-7 sm:px-8 sm:py-10">
          <header className="relative mb-0 flex min-h-[108px] items-start justify-end gap-3 sm:min-h-[96px] lg:min-h-[88px]">
            <h1 className="lifeos-home-brand lifeos-home-title absolute left-1/2 top-[69%] m-0 max-w-full -translate-x-1/2 -translate-y-1/2 whitespace-nowrap px-2 text-[26px] font-bold leading-none tracking-[.055em] sm:text-4xl lg:top-1/2 lg:text-5xl">
              УКЛАД ЖИЗНИ
            </h1>
            <div className="relative z-10 flex items-center gap-2">
              <button onClick={() => setShowAssistant(true)} title="Открыть Атлас" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 transition hover:bg-slate-50">
                <Bot className="h-4 w-4 text-emerald-800" /> Атлас
              </button>
              <button onClick={() => setShowSecurity(true)} title="Настроить защиту доступа" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-transparent px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-white">
                <Lock className="h-3.5 w-3.5" /> Доступ
              </button>
            </div>
          </header>

          <section className="py-2 text-center sm:py-3">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button type="button" onClick={() => onOpenApp('chitalka')} className="lifeos-chip inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition hover:brightness-95">
                <BookOpenText className="h-4 w-4 text-emerald-800" /> Библиотека <span className="text-slate-900">{booksCount ?? '—'}</span>
              </button>
              <button type="button" onClick={() => onOpenApp('planner')} className="lifeos-chip inline-flex items-center gap-2 rounded-xl px-3.5 py-2.5 text-xs font-semibold transition hover:brightness-95">
                <CalendarCheck2 className="h-4 w-4 text-emerald-800" /> План на сегодня
              </button>
            </div>
          </section>

          <section className="mt-7 grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(300px,.75fr)]">
            <button type="button" onClick={() => continueBook && onOpenBook(continueBook.id, continueBook.current_paragraph)} className="lifeos-home-card group relative overflow-hidden rounded-3xl border p-5 text-left transition sm:p-6" aria-label={continueBook ? `Продолжить чтение: ${continueBook.title}` : 'Открыть библиотеку'}>
              <div className="relative z-10 flex items-start justify-between gap-4">
                <div className="min-w-0 pr-2 sm:pr-4">
                  <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-emerald-800"><BookOpenText className="h-3.5 w-3.5" /> Продолжить чтение</div>
                  <h2 className="lifeos-home-title mt-3 max-w-[calc(100%-2.5rem)] text-2xl font-semibold leading-tight sm:max-w-2xl sm:text-[28px]">{continueBook?.title || 'Открыть библиотеку'}</h2>
                  <p className="lifeos-home-lede mt-1.5 text-sm">{continueBook ? `${continueBook.author} · ${continueBook.progress_pct}% прочитано` : 'Выбрать книгу, сохранить цитату или открыть заметки'}</p>
                </div>
                <span aria-hidden="true" className="lifeos-solid-action relative z-20 mt-1 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-sm transition group-hover:translate-x-0.5"><ArrowRight className="h-4 w-4" /></span>
              </div>
              <div className="relative mt-5 h-1.5 overflow-hidden rounded-full bg-emerald-900/10">
                <div className="h-full rounded-full bg-emerald-800 transition-all" style={{ width: `${continueBook?.progress_pct || 0}%` }} />
              </div>
              <div className="lifeos-home-lede relative mt-2 flex items-center justify-between text-[11px]">
                <span>{continueBook ? 'Продолжить с сохранённого места' : 'Открой Читалку'}</span>
                <span className="font-semibold text-emerald-800">{continueBook ? `${continueBook.progress_pct}%` : 'Перейти'}</span>
              </div>
            </button>

            <section className="lifeos-home-card group rounded-3xl border p-5 transition sm:p-6" aria-label="Следующая задача">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-emerald-800"><CalendarCheck2 className="h-3.5 w-3.5" /> Следующий шаг</div>
                <span className="text-[11px] text-slate-500">Планер <ArrowRight className="ml-1 inline h-3.5 w-3.5 transition group-hover:translate-x-0.5" /></span>
              </div>
              <button type="button" onClick={openNextTask} className="mt-4 block w-full rounded-xl text-left focus-visible:ring-2 focus-visible:ring-emerald-700" aria-label={nextTaskReader ? `Открыть книгу: ${nextTask?.title}` : 'Открыть Планер'}>
                <h2 className="line-clamp-2 text-lg font-bold tracking-tight text-slate-900 hover:text-emerald-800">{nextTask?.title || 'Выбрать небольшой шаг'}</h2>
                <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-slate-600">{nextTask?.sourceLabel || nextTask?.notes || 'Заметки и источники останутся рядом с действием, когда ты вернёшься к нему.'}</p>
              </button>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 text-[11px] text-slate-500">
                <span>{nextTask ? `${plannerDurationLabel(nextTask)} · ${new Date(`${nextTask.dateKey}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}` : 'Добавить в план'}</span>
                <div className="flex flex-wrap items-center gap-2">
                  {nextTask && <button type="button" onClick={startNextTask} className="lifeos-solid-action inline-flex items-center gap-1.5 rounded-lg bg-emerald-900 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-800"><CalendarCheck2 className="h-3.5 w-3.5" />{nextTaskReader ? 'Начать чтение' : 'Начать'} · {Math.min(nextTask.minutes ?? 15, 240)} мин</button>}
                  <button type="button" onClick={() => onOpenApp('planner')} className="font-semibold text-emerald-800 hover:underline">Открыть план</button>
                </div>
              </div>
            </section>
          </section>

          <section className="mt-9">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="lifeos-home-title text-2xl font-semibold">Рабочее пространство</h2>
                <p className="lifeos-home-lede mt-1 text-sm">Каждый раздел продолжает предыдущий, а не начинает всё заново.</p>
              </div>
              <div className="hidden items-center gap-2 text-[11px] font-semibold text-slate-500 sm:flex">
                <span className="rounded-full bg-emerald-900/10 px-2.5 py-1 text-emerald-900">Читать</span><span>→</span>
                <span className="rounded-full bg-emerald-900/10 px-2.5 py-1 text-emerald-900">Сохранить мысль</span><span>→</span>
                <span className="rounded-full bg-emerald-900/10 px-2.5 py-1 text-emerald-900">Связать</span><span>→</span>
                <span className="rounded-full bg-emerald-900/10 px-2.5 py-1 text-emerald-900">Запланировать</span>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              <ModuleCard title="Планер" description="Следующие действия, время, напоминания и контекст из заметок или книг." metric={`${nextTask ? 'Есть ближайший шаг' : 'План свободен'} · расписание и напоминания`} icon={CalendarCheck2} onClick={() => onOpenApp('planner')} />
              <ModuleCard title="Читалка" description="Книги с длинной подачей, цитаты, аудиозаметки и фокусное чтение." metric={`${booksCount ?? '—'} книг · выделения ведут к заметкам`} icon={BookOpenText} onClick={() => onOpenApp('chitalka')} />
              <ModuleCard title="База знаний" description="Атомарные заметки, темы и граф, который показывает происхождение связей." metric={`${bioEntries ?? '—'} заметок · ${bioSummary?.relations ?? '—'} связей`} icon={Sparkles} onClick={() => onOpenApp('bio')} />
              <ModuleCard title="Рефлексия" description="Идеи, планы и наблюдения, к которым можно вернуться отдельным действием." metric={`${reflCount ?? '—'} записей`} icon={Lightbulb} onClick={() => onOpenApp('reflection')} />
              <ModuleCard title="Обучение" description="Конспекты, понятия, карты, интервальное повторение и дневник занятий." metric={`${learnTopics ?? '—'} тем · ${learnSummary?.concepts ?? '—'} понятий · ${learnSummary?.cards ?? '—'} карточек`} icon={GraduationCap} onClick={() => onOpenApp('learning')} />
              <ModuleCard title="Быт" description="Повторяющиеся дела, идеи и планы, а также список покупок в одном потоке." metric={householdAlerts === null ? 'Открыть раздел' : householdAlerts ? `${householdAlerts} дел на сегодня` : 'Все дела распределены'} icon={Home} onClick={() => onOpenApp('household')} />
              <ModuleCard title="Финансы" description="Платежи, журнал операций и прогноз расходов к выбранной дате." metric={financeBalance === null ? 'Открыть раздел' : `Баланс · ${financeBalance.toLocaleString('ru-RU')} ₽`} icon={Wallet2} onClick={() => onOpenApp('finance')} />
            </div>
          </section>
        </div>
      </div>
      {showSecurity && <SecurityModal onClose={() => setShowSecurity(false)} />}
      {showAssistant && <AssistantDrawer scope="global" onClose={() => setShowAssistant(false)} />}
    </div>
  );
}

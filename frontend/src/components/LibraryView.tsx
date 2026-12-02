import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  BookOpen,
  Check,
  Clock,
  Download,
  FileText,
  Grid,
  Layers,
  List,
  Mic,
  MoreHorizontal,
  Pause,
  Play,
  Plus,
  Quote,
  Search,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { AudioNote, Book, BookStatus, Flashcard, Highlight } from '../types';
import { CardsView } from './CardsView';

export type SidebarSection =
  | 'all'
  | 'reading'
  | 'finished'
  | 'quotes'
  | 'cards'
  | 'reflections'
  | 'archived';

const STATUS_LABELS: Record<BookStatus, string> = {
  reading: 'Читаю',
  planned: 'В планах',
  finished: 'Прочитано',
  archived: 'В архиве',
};

const COLOR_BORDER: Record<string, string> = {
  yellow: 'border-l-[#e5dc7a]',
  green: 'border-l-[#81c995]',
  blue: 'border-l-[#8ab4f8]',
  pink: 'border-l-[#e38aa7]',
  orange: 'border-l-[#efa36a]',
  violet: 'border-l-[#b99af7]',
  teal: 'border-l-[#72c8bf]',
};
const COLOR_HEX: Record<string, string> = { yellow: '#e5dc7a', green: '#81c995', blue: '#8ab4f8', pink: '#e38aa7', orange: '#efa36a', violet: '#b99af7', teal: '#72c8bf' };
const COLOR_LABEL: Record<string, string> = { yellow: 'Жёлтый', green: 'Зелёный', blue: 'Синий', pink: 'Розовый', orange: 'Оранжевый', violet: 'Фиолетовый', teal: 'Бирюзовый' };

interface LibraryViewProps {
  books: Book[];
  onOpenBook: (bookId: string, jumpParaIndex?: number) => void;
  onBooksChanged: () => Promise<void>;
  notify: (msg: string) => void;
  requestedSection?: { section: SidebarSection; seq: number } | null;
  onSectionChange?: (section: SidebarSection) => void;
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  books,
  onOpenBook,
  onBooksChanged,
  notify,
  requestedSection,
  onSectionChange,
}) => {
  const [section, setSection] = useState<SidebarSection>('all');
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'progress' | 'quotes' | 'title'>('recent');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [menuBookId, setMenuBookId] = useState<string | null>(null);

  // Global quotes, cards & audio reflections when browsing tabs
  const [allHighlights, setAllHighlights] = useState<Highlight[]>([]);
  const [allCards, setAllCards] = useState<Flashcard[]>([]);
  const [allAudioNotes, setAllAudioNotes] = useState<AudioNote[]>([]);
  const [playingNoteId, setPlayingNoteId] = useState<string | null>(null);
  const [noteSpeeds, setNoteSpeeds] = useState<Record<string, number>>({});
  const noteAudioRef = React.useRef<HTMLAudioElement | null>(null);
  const [quoteColorFilter, setQuoteColorFilter] = useState<string>('all');

  const changeSection = (next: SidebarSection) => {
    setSection(next);
    onSectionChange?.(next);
  };

  useEffect(() => {
    if (requestedSection) {
      setSection(requestedSection.section);
    }
  }, [requestedSection?.seq]);

  // Import book modal
  const [showImport, setShowImport] = useState(false);
  const [importTab, setImportTab] = useState<'file' | 'text'>('file');
  const [importing, setImporting] = useState(false);
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteAuthor, setPasteAuthor] = useState('');
  const [pasteText, setPasteText] = useState('');

  useEffect(() => {
    if (section === 'quotes') {
      api.listAllHighlights().then((r) => setAllHighlights(r.highlights));
    } else if (section === 'cards') {
      api.listAllCards().then((r) => setAllCards(r.cards));
    } else if (section === 'reflections') {
      api.listAllAudioNotes().then((r) => setAllAudioNotes(r.audio_notes));
    }
    return () => {
      noteAudioRef.current?.pause();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    };
  }, [section]);

  const togglePlayGlobalNote = (note: AudioNote) => {
    if (playingNoteId === note.id) {
      noteAudioRef.current?.pause();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setPlayingNoteId(null);
      return;
    }
    noteAudioRef.current?.pause();
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();

    if (note.audio_url.startsWith('speech://') && 'speechSynthesis' in window) {
      const txt = decodeURIComponent(note.audio_url.slice('speech://'.length));
      const u = new SpeechSynthesisUtterance(txt || note.transcript);
      u.lang = 'ru-RU';
      u.rate = noteSpeeds[note.id] || 1;
      u.onend = () => setPlayingNoteId(null);
      u.onerror = () => setPlayingNoteId(null);
      setPlayingNoteId(note.id);
      window.speechSynthesis.speak(u);
      return;
    }

    const audio = new Audio(note.audio_url);
    audio.playbackRate = noteSpeeds[note.id] || 1;
    audio.onended = () => setPlayingNoteId(null);
    noteAudioRef.current = audio;
    setPlayingNoteId(note.id);
    audio.play().catch(() => setPlayingNoteId(null));
  };

  const fmtDur = (sec: number) => {
    const t = Math.max(1, Math.round(sec));
    return `${Math.floor(t / 60)}:${(t % 60).toString().padStart(2, '0')}`;
  };

  const filteredBooks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = books.filter((b) => {
      if (section === 'all' && b.status === 'archived') return false;
      if (section === 'reading' && b.status !== 'reading') return false;
      if (section === 'finished' && b.status !== 'finished') return false;
      if (section === 'archived' && b.status !== 'archived') return false;
      if (!q) return true;
      return (
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        (b.tags || []).some((t) => t.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'progress') return b.progress_pct - a.progress_pct;
      if (sortBy === 'quotes') return (b.highlights_count || 0) - (a.highlights_count || 0);
      if (sortBy === 'title') return a.title.localeCompare(b.title, 'ru');
      return (b.last_opened_at || '').localeCompare(a.last_opened_at || '');
    });
  }, [books, section, search, sortBy]);

  const handleFileUpload = async (file: File) => {
    setImporting(true);
    try {
      const res = await api.importBookFile(file);
      await onBooksChanged();
      setShowImport(false);
      notify(`Книга «${res.book.title}» добавлена в библиотеку`);
      onOpenBook(res.book.id);
    } catch (err: any) {
      notify(`Ошибка импорта: ${err.message}`);
    } finally {
      setImporting(false);
    }
  };

  const handleCreateTextBook = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteTitle.trim() || !pasteText.trim()) return;
    setImporting(true);
    try {
      const res = await api.createTextBook({
        title: pasteTitle.trim(),
        author: pasteAuthor.trim() || 'Собственный материал',
        text: pasteText,
        tags: [],
      });
      await onBooksChanged();
      setShowImport(false);
      setPasteTitle('');
      setPasteAuthor('');
      setPasteText('');
      notify(`Книга «${res.book.title}» создана`);
      onOpenBook(res.book.id);
    } catch (err: any) {
      notify(`Ошибка: ${err.message}`);
    } finally {
      setImporting(false);
    }
  };

  const handleStatusChange = async (bookId: string, status: BookStatus) => {
    await api.updateBook(bookId, {
      status,
      progress_pct: status === 'finished' ? 100 : undefined,
    });
    setMenuBookId(null);
    await onBooksChanged();
  };

  const handleDeleteBook = async (book: Book) => {
    await api.deleteBook(book.id);
    setMenuBookId(null);
    await onBooksChanged();
    notify(`Книга «${book.title}» удалена`);
  };

  const nonArchivedCount = books.filter((b) => b.status !== 'archived').length;

  return (
    <div className="flex flex-1 min-h-0 overflow-hidden">
      {/* Left Sidebar matching frame_002 */}
      <aside className="w-[225px] shrink-0 bg-[#13171e] border-r border-white/[0.07] flex flex-col justify-between p-3 select-none hidden md:flex">
        <nav className="space-y-1">
          {[
            { id: 'all', label: 'Все книги', icon: BookOpen, count: nonArchivedCount },
            { id: 'reading', label: 'Читаю сейчас', icon: Clock },
            { id: 'finished', label: 'Прочитано', icon: Check },
            { id: 'quotes', label: 'Все цитаты', icon: Quote },
            { id: 'cards', label: 'Карточки', icon: Layers },
            { id: 'reflections', label: 'Аудиоразмышления', icon: Mic },
            { id: 'archived', label: 'Архив', icon: Archive },
          ].map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                onClick={() => changeSection(item.id as SidebarSection)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13.5px] transition ${
                  active
                    ? 'bg-[#202733] text-white font-medium'
                    : 'text-[#9aa3b2] hover:text-white hover:bg-white/[0.04]'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <Icon className="w-4 h-4 opacity-80" />
                  {item.label}
                </span>
                {item.count !== undefined && (
                  <span className="text-xs text-[#cfd6e2] font-medium">{item.count}</span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="pt-3">
          <button
            onClick={() => setShowImport(true)}
            className="w-full py-2.5 px-4 rounded-xl bg-[#eef2f6] hover:bg-white text-[#101318] font-semibold text-sm flex items-center justify-center gap-1.5 shadow transition"
          >
            <Plus className="w-4 h-4" />
            Добавить книгу
          </button>
        </div>
      </aside>

      {/* Main Content */}
      {section === 'cards' ? (
        <CardsView
          cards={allCards}
          onCreateCard={async (payload) => {
            const targetBook = books[0];
            if (!targetBook) return;
            await api.createCard(targetBook.id, payload);
            const r = await api.listAllCards();
            setAllCards(r.cards);
          }}
          onUpdateCard={async (id, patch) => {
            await api.updateCard(id, patch);
            const r = await api.listAllCards();
            setAllCards(r.cards);
          }}
          onDeleteCard={async (id) => {
            await api.deleteCard(id);
            const r = await api.listAllCards();
            setAllCards(r.cards);
          }}
          onJumpToCardSource={(card) => {
            onOpenBook(card.book_id, card.para_index ?? undefined);
          }}
        />
      ) : section === 'quotes' ? (
        <div className="flex-1 overflow-y-auto p-6 bg-[#0e1116]">
          <div className="max-w-5xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-white">Все цитаты и заметки</h2>
                <p className="text-xs text-[#8a93a2] mt-0.5">
                  Единая база выделений по всем книгам ({allHighlights.length})
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {['all', 'yellow', 'green', 'blue', 'pink', 'orange', 'violet', 'teal'].map((col) => (
                  <button
                    key={col}
                    type="button"
                    onClick={() => setQuoteColorFilter(col)}
                    title={col === 'all' ? 'Все цвета' : COLOR_LABEL[col]}
                    aria-label={col === 'all' ? 'Все цвета' : COLOR_LABEL[col]}
                    className={`px-2.5 py-1.5 rounded-lg text-xs border transition ${quoteColorFilter === col ? 'border-white/40 bg-white/10 text-white' : 'border-white/10 bg-[#151921] text-[#9aa3b2]'}`}
                  >
                    {col === 'all' ? 'Все' : <span className="inline-block h-3.5 w-3.5 rounded-sm align-middle" style={{ backgroundColor: COLOR_HEX[col] }} />}
                  </button>
                ))}
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#6d7685] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по тексту цитаты, заметке, коду клиента или книге..."
                className="w-full bg-[#151921] border border-white/[0.08] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-[#6d7685] focus:outline-none focus:border-[#9ec0db]/50"
              />
            </div>

            <div className="space-y-3">
              {allHighlights
                .filter((h) => {
                  if (quoteColorFilter !== 'all' && h.color !== quoteColorFilter) return false;
                  const q = search.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    h.selected_text.toLowerCase().includes(q) ||
                    (h.note || '').toLowerCase().includes(q) ||
                    (h.client_code || '').toLowerCase().includes(q) ||
                    (h.book_title || '').toLowerCase().includes(q)
                  );
                })
                .map((h) => (
                  <div
                    key={h.id}
                    onClick={() => onOpenBook(h.book_id, h.para_index)}
                    className="cursor-pointer bg-[#151921] hover:bg-[#1a1f29] border border-white/[0.07] rounded-xl p-4 transition"
                  >
                    <div className="flex items-center justify-between text-xs text-[#8a93a2] mb-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[#9ec0db]">#{h.id}</span>
                        <span>·</span>
                        <span className="text-[#cfd6e2] font-medium">{h.book_title}</span>
                        {h.client_code && (
                          <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 font-medium">
                            Клиент {h.client_code}
                          </span>
                        )}
                        {Boolean(h.has_audio) && <span title="Есть аудиоразмышление">♫</span>}
                      </div>
                      <span className="text-[11px]">Открыть в книге →</span>
                    </div>
                    <blockquote
                      className={`border-l-[3px] ${
                        COLOR_BORDER[h.color] || 'border-l-[#8ab4f8]'
                      } pl-3.5 text-sm text-[#eef1f6] leading-relaxed`}
                    >
                      {h.selected_text}
                    </blockquote>
                    {h.note && <p className="mt-2.5 text-xs text-[#9aa3b2]">{h.note}</p>}
                  </div>
                ))}
            </div>
          </div>
        </div>
      ) : section === 'reflections' ? (
        <div className="flex-1 overflow-y-auto p-6 bg-[#0e1116]">
          <div className="max-w-5xl mx-auto space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-xl font-semibold text-white">Все аудиоразмышления</h2>
                <p className="text-xs text-[#8a93a2] mt-0.5">
                  Голосовые заметки и расшифровки Whisper по всем книгам ({allAudioNotes.length})
                </p>
              </div>
            </div>

            <div className="relative">
              <Search className="w-4 h-4 text-[#6d7685] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по тексту расшифровки, книге или цитате..."
                className="w-full bg-[#151921] border border-white/[0.08] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-[#6d7685] focus:outline-none focus:border-[#9ec0db]/50"
              />
            </div>

            <div className="space-y-3">
              {allAudioNotes
                .filter((n) => {
                  const q = search.trim().toLowerCase();
                  if (!q) return true;
                  return (
                    (n.transcript || '').toLowerCase().includes(q) ||
                    (n.book_title || '').toLowerCase().includes(q) ||
                    (n.highlight_text || '').toLowerCase().includes(q)
                  );
                })
                .map((note) => {
                  const isPlaying = playingNoteId === note.id;
                  const speed = noteSpeeds[note.id] || 1;
                  const dateLabel = note.created_at
                    ? new Date(note.created_at).toLocaleDateString('ru-RU')
                    : '';
                  return (
                    <div
                      key={note.id}
                      className="bg-[#151921] border border-white/[0.07] rounded-xl p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8a93a2]">
                        <div className="flex items-center gap-2">
                          <Mic className="w-3.5 h-3.5 text-rose-400" />
                          <span>Аудиозаметка · {dateLabel}</span>
                          <span>·</span>
                          <span className="text-[#cfd6e2] font-medium">{note.book_title}</span>
                          {note.highlight_id && (
                            <span className="px-2 py-0.5 rounded bg-white/[0.06] text-[#9ec0db] font-mono text-[11px]">
                              Цитата #{note.highlight_id}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-3">
                          <button
                            onClick={() => onOpenBook(note.book_id, note.para_index)}
                            className="text-[11.5px] text-[#9ec0db] hover:underline"
                          >
                            Открыть в книге →
                          </button>
                          <button
                            onClick={async () => {
                              await api.deleteAudioNote(note.id);
                              setAllAudioNotes((prev) => prev.filter((a) => a.id !== note.id));
                              notify('Аудиозаметка удалена');
                            }}
                            title="Удалить аудиозаметку"
                            className="p-1 rounded hover:bg-white/10 text-[#8a93a2] hover:text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {note.highlight_text && (
                        <blockquote className="border-l-2 border-[#9ec0db]/40 pl-3 text-xs italic text-[#9aa3b2] line-clamp-2">
                          «{note.highlight_text}»
                        </blockquote>
                      )}

                      <div className="flex items-center gap-2 max-w-sm">
                        <button
                          onClick={() => togglePlayGlobalNote(note)}
                          className="flex-1 flex items-center gap-3 px-3.5 py-2 rounded-lg bg-[#10131a] hover:bg-[#171c26] border border-white/[0.08] text-[#e6e9ef] transition"
                        >
                          {isPlaying ? (
                            <Pause className="w-3.5 h-3.5 text-[#9ec0db]" />
                          ) : (
                            <Play className="w-3.5 h-3.5 text-white" />
                          )}
                          <span className="text-xs font-mono text-[#cfd6e2]">
                            {fmtDur(note.duration_sec)}
                          </span>
                        </button>
                        <button
                          onClick={() => {
                            const order = [1, 1.25, 1.5, 2];
                            const next = order[(order.indexOf(speed) + 1) % order.length];
                            setNoteSpeeds((prev) => ({ ...prev, [note.id]: next }));
                            if (playingNoteId === note.id && noteAudioRef.current) {
                              noteAudioRef.current.playbackRate = next;
                            }
                          }}
                          className="px-3 py-2 rounded-lg bg-[#10131a] hover:bg-white/10 border border-white/[0.08] text-xs font-medium text-[#cfd6e2]"
                        >
                          {speed}x
                        </button>
                      </div>

                      <div className="bg-[#10131a] border border-white/[0.05] rounded-xl p-3 text-sm text-[#e3e8f2] leading-relaxed flex flex-col gap-2">
                        <p>{note.transcript || 'Без расшифровки'}</p>
                        <div>
                          <button
                            onClick={async () => {
                              notify('Рисуем ИИ-иллюстрацию для карточки...');
                              await api.createCard(note.book_id, {
                                highlight_id: note.highlight_id,
                                para_index: note.para_index,
                                text: note.transcript,
                                style: 'poster',
                                generate_ai_art: true,
                              });
                              notify('Размышление сохранено в Карточки');
                            }}
                            className="text-xs text-[#9ec0db] hover:underline inline-flex items-center gap-1"
                          >
                            <Wand2 className="w-3 h-3" />+ В карточку мысли
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              {allAudioNotes.length === 0 && (
                <div className="text-center py-12 text-sm text-[#7e8796]">
                  Пока нет записанных аудиоразмышлений. Откройте любую книгу и нажмите на микрофон, чтобы записать мысль!
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto p-6 bg-[#0e1116]">
          {/* Mobile top nav */}
          <div className="flex md:hidden items-center gap-2 overflow-x-auto pb-3 mb-3">
            {[
              { id: 'all', label: 'Все книги' },
              { id: 'reading', label: 'Читаю' },
              { id: 'quotes', label: 'Цитаты' },
              { id: 'cards', label: 'Карточки' },
              { id: 'reflections', label: 'Аудио' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => changeSection(t.id as SidebarSection)}
                className={`px-3 py-1.5 rounded-lg text-xs shrink-0 ${
                  section === t.id ? 'bg-[#202733] text-white' : 'bg-[#151921] text-[#8a93a2]'
                }`}
              >
                {t.label}
              </button>
            ))}
            <button
              onClick={() => setShowImport(true)}
              className="ml-auto px-3 py-1.5 rounded-lg text-xs bg-white text-black font-semibold shrink-0"
            >
              + Книга
            </button>
          </div>

          {/* Search + Sort + View toolbar matching frame_002 */}
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="w-4 h-4 text-[#6d7685] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Поиск по названию, автору, тегам..."
                className="w-full bg-[#151921] border border-white/[0.08] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-[#6d7685] focus:outline-none focus:border-white/25"
              />
            </div>

            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-[#151921] border border-white/[0.08] rounded-xl px-4 py-2.5 text-sm text-[#e6e9ef] focus:outline-none"
            >
              <option value="recent">Недавно добавленные</option>
              <option value="progress">По прогрессу чтения</option>
              <option value="quotes">По числу выделений</option>
              <option value="title">По алфавиту</option>
            </select>

            <button
              onClick={() => setViewMode(viewMode === 'grid' ? 'list' : 'grid')}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#151921] hover:bg-[#1b202b] border border-white/[0.08] text-sm text-[#e6e9ef] transition"
            >
              {viewMode === 'grid' ? <List className="w-4 h-4" /> : <Grid className="w-4 h-4" />}
              Вид
            </button>
          </div>

          {viewMode === 'grid' ? (
            /* Book Cards Grid matching frame_022 */
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-6 gap-4">
              {filteredBooks.map((book) => {
                const isGeneratedArt =
                  book.cover_url?.startsWith('/media/covers/cover_') ||
                  ['omuty_hollis', 'freud_beyond', 'marcus_aurelius'].includes(book.id);
                return (
                  <div
                    key={book.id}
                    className="group bg-[#151921] border border-white/[0.07] hover:border-white/[0.2] rounded-2xl p-2.5 flex flex-col transition shadow-sm"
                  >
                    {/* Cover Area */}
                    <div
                      onClick={() => onOpenBook(book.id)}
                      className="cursor-pointer aspect-[2/3] rounded-xl overflow-hidden bg-[#181c24] border border-white/[0.05] relative flex flex-col justify-between"
                    >
                      {book.cover_url ? (
                        <>
                          <img
                            src={book.cover_url}
                            alt={book.title}
                            className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-300"
                          />
                          {isGeneratedArt && (
                            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-black/50 p-3.5 flex flex-col justify-between text-center">
                              <div className="text-[10px] uppercase tracking-[0.14em] text-amber-200/80 font-medium">
                                {book.author}
                              </div>
                              <div>
                                <div className="font-serif font-bold text-[15px] leading-snug text-white drop-shadow">
                                  {book.title}
                                </div>
                              </div>
                            </div>
                          )}
                        </>
                      ) : (
                        /* Exact "Обложка отсутствует" dark editorial fallback from frame_022! */
                        <div className="flex-1 p-4 flex flex-col items-center justify-between text-center bg-[#181c24]">
                          <span className="text-[11px] text-[#7c8594] leading-tight mt-1">
                            Обложка
                            <br />
                            отсутствует
                          </span>
                          <div className="font-serif font-bold text-[16px] leading-[1.3] text-[#f1f3f7] line-clamp-5 my-auto">
                            {book.title}
                          </div>
                          <span className="text-[12px] text-[#9aa3b2] leading-snug mb-1">
                            {book.author}
                          </span>
                        </div>
                      )}
                    </div>

                    {/* Status + Menu */}
                    <div className="mt-3 px-0.5 flex items-center justify-between relative">
                      <span className="text-xs text-[#b5becd]">{STATUS_LABELS[book.status]}</span>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuBookId(menuBookId === book.id ? null : book.id);
                        }}
                        className="px-2 py-0.5 rounded-full bg-white/[0.04] hover:bg-white/[0.1] text-[#9aa3b2] hover:text-white transition"
                      >
                        <MoreHorizontal className="w-3.5 h-3.5" />
                      </button>

                      {menuBookId === book.id && (
                        <div
                          onMouseLeave={() => setMenuBookId(null)}
                          className="absolute right-0 top-7 w-48 bg-[#1c212b] border border-white/10 rounded-xl shadow-2xl py-1.5 z-30 text-xs"
                        >
                          {(['reading', 'planned', 'finished', 'archived'] as BookStatus[]).map(
                            (st) => (
                              <button
                                key={st}
                                onClick={() => handleStatusChange(book.id, st)}
                                className="w-full text-left px-3.5 py-1.5 hover:bg-white/5 flex items-center justify-between text-[#e6e9ef]"
                              >
                                <span>Статус: {STATUS_LABELS[st]}</span>
                                {book.status === st && <Check className="w-3.5 h-3.5 text-[#9ec0db]" />}
                              </button>
                            )
                          )}
                          <div className="my-1 border-t border-white/[0.07]" />
                          <button
                            onClick={() => {
                              setMenuBookId(null);
                              api.downloadBookMarkdown(book.id, book.title);
                            }}
                            className="w-full text-left px-3.5 py-1.5 hover:bg-white/5 flex items-center gap-2 text-[#e6e9ef]"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Экспорт конспекта (.md)
                          </button>
                          <button
                            onClick={() => handleDeleteBook(book)}
                            className="w-full text-left px-3.5 py-1.5 hover:bg-red-500/10 flex items-center gap-2 text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Удалить книгу
                          </button>
                        </div>
                      )}
                    </div>

                    {/* Progress bar */}
                    <div className="mt-2.5 mx-0.5 h-[3px] rounded-full bg-white/[0.08] overflow-hidden">
                      <div
                        style={{ width: `${Math.min(100, Math.max(0, book.progress_pct))}%` }}
                        className="h-full bg-[#87accf] rounded-full transition-all"
                      />
                    </div>

                    {/* Footer stats */}
                    <div className="mt-2 px-0.5 flex items-center justify-between text-[11.5px] text-[#8a93a2]">
                      <span>{book.progress_pct}% прочитано</span>
                      <span className="flex items-center gap-1">
                        ❞ {book.highlights_count || 0}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            /* Compact List View */
            <div className="space-y-2">
              {filteredBooks.map((book) => (
                <div
                  key={book.id}
                  onClick={() => onOpenBook(book.id)}
                  className="cursor-pointer bg-[#151921] hover:bg-[#1a202b] border border-white/[0.07] rounded-xl px-4 py-3 flex items-center justify-between gap-4 transition"
                >
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{book.title}</div>
                    <div className="text-xs text-[#8a93a2] truncate">{book.author}</div>
                  </div>
                  <div className="flex items-center gap-6 shrink-0 text-xs text-[#9aa3b2]">
                    <span>{STATUS_LABELS[book.status]}</span>
                    <span className="w-24 text-right">{book.progress_pct}% прочитано</span>
                    <span className="w-12 text-right">❞ {book.highlights_count || 0}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Import Book Modal */}
      {showImport && (
        <div className="fixed inset-0 z-[80] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg bg-[#171b22] border border-white/10 rounded-2xl p-6 shadow-2xl space-y-4 text-[#e6e9ef]">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Добавить книгу в читалку</h3>
              <button
                onClick={() => setShowImport(false)}
                className="p-1 text-[#8a93a2] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2 p-1 bg-[#11141a] rounded-xl">
              <button
                onClick={() => setImportTab('file')}
                className={`flex-1 py-2 rounded-lg text-xs font-medium transition ${
                  importTab === 'file' ? 'bg-[#202733] text-white' : 'text-[#8a93a2]'
                }`}
              >
                Загрузить файл (FB2, EPUB, PDF, TXT, MD)
              </button>
              <button
                onClick={() => setImportTab('text')}
                className={`flex-1 py-2 rounded-lg text-xs font-medium transition ${
                  importTab === 'text' ? 'bg-[#202733] text-white' : 'text-[#8a93a2]'
                }`}
              >
                Вставить текст / статью
              </button>
            </div>

            {importTab === 'file' ? (
              <label className="cursor-pointer border-2 border-dashed border-white/15 hover:border-[#9ec0db]/60 rounded-2xl p-10 flex flex-col items-center justify-center text-center transition bg-[#11141a]/60">
                <Upload className="w-9 h-9 text-[#9ec0db] mb-3" />
                <div className="text-sm font-medium text-white">
                  {importing ? 'Разбираем главы и обложку...' : 'Выберите файл книги или перетащите сюда'}
                </div>
                <div className="text-xs text-[#8a93a2] mt-1.5">
                  Поддерживаются .fb2, .fb2.zip, .epub, .pdf, .txt, .md (включая кириллицу Windows-1251 и UTF-8)
                </div>
                <input
                  type="file"
                  disabled={importing}
                  accept=".fb2,.zip,.epub,.pdf,.txt,.md"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFileUpload(f);
                  }}
                  className="hidden"
                />
              </label>
            ) : (
              <form onSubmit={handleCreateTextBook} className="space-y-3">
                <div className="grid grid-cols-2 gap-3">
                  <input
                    required
                    type="text"
                    value={pasteTitle}
                    onChange={(e) => setPasteTitle(e.target.value)}
                    placeholder="Название книги или статьи"
                    className="bg-[#11141a] border border-white/10 rounded-xl px-3 py-2 text-sm text-white"
                  />
                  <input
                    type="text"
                    value={pasteAuthor}
                    onChange={(e) => setPasteAuthor(e.target.value)}
                    placeholder="Автор"
                    className="bg-[#11141a] border border-white/10 rounded-xl px-3 py-2 text-sm text-white"
                  />
                </div>
                <textarea
                  required
                  rows={7}
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder="Вставьте текст книги, лекции или лонгрида (заголовки через # автоматически станут главами)..."
                  className="w-full bg-[#11141a] border border-white/10 rounded-xl p-3 text-sm text-white"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowImport(false)}
                    className="px-4 py-2 rounded-xl bg-white/5 text-sm"
                  >
                    Отмена
                  </button>
                  <button
                    type="submit"
                    disabled={importing}
                    className="px-5 py-2 rounded-xl bg-[#9ec0db] text-[#0e131a] font-semibold text-sm"
                  >
                    {importing ? 'Создание...' : 'Открыть в читалке'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

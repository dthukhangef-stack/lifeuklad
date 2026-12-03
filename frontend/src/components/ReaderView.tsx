import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Columns,
  Cpu,
  Download,
  Headphones,
  Layers,
  PanelLeftClose,
  PanelLeftOpen,
  ListTodo,
  Maximize,
  Mic,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react';
import { api } from '../api';
import { bioApi } from '../bioApi';
import { addPlannerTask, localDayKey } from '../plannerStore';
import { makeReaderRef } from '../crossLinks';
import { BioEntity } from '../bioTypes';
import { convertBlobToWav16k } from '../audioUtils';
import {
  findSpreadForPosition,
  getReaderFontStack,
  paginateParagraphsExact,
  ParagraphSlice,
  PixelSpreadPage,
} from '../pixelPaginator';
import {
  AudioNote,
  Book,
  Chapter,
  Flashcard,
  Highlight,
  HighlightColor,
  Paragraph,
  ReaderAppearance,
  TTSWord,
  VoiceOption,
} from '../types';
import { CardsView } from './CardsView';
import { VoiceRecorderModal } from './VoiceRecorderModal';

type LeftTab = 'highlights' | 'toc' | 'reflections';

function renderJiffyText(text: string, keyPrefix: string): React.ReactNode {
  return (text.match(/\s+|[^\s]+/gu) || [text]).map((token, index) => {
    if (!token.trim()) return token;
    const chars = Array.from(token);
    const wordEnd = chars.findIndex((char) => !/[\p{L}\p{N}’'-]/u.test(char));
    const end = wordEnd < 0 ? chars.length : wordEnd;
    if (!end) return token;
    const focusCount = Math.max(1, Math.min(end, Math.ceil(end * 0.42)));
    return (
      <React.Fragment key={`${keyPrefix}-${index}`}>
        <strong className="reader-jiffy-prefix">{chars.slice(0, focusCount).join('')}</strong>
        {chars.slice(focusCount).join('')}
      </React.Fragment>
    );
  });
}

interface BookSearchMatch {
  paraIndex: number;
  charStart: number;
  charEnd: number;
  chapterTitle: string;
  snippetBefore: string;
  snippetMatch: string;
  snippetAfter: string;
}

const HIGHLIGHT_BG: Record<HighlightColor, string> = {
  yellow: 'reader-mark reader-mark-yellow',
  green: 'reader-mark reader-mark-green',
  blue: 'reader-mark reader-mark-blue',
  pink: 'reader-mark reader-mark-pink',
  orange: 'reader-mark reader-mark-orange',
  violet: 'reader-mark reader-mark-violet',
  teal: 'reader-mark reader-mark-teal',
};

const HIGHLIGHT_BAR: Record<HighlightColor, string> = {
  yellow: 'border-l-[#e5dc7a]',
  green: 'border-l-[#81c995]',
  blue: 'border-l-[#8ab4f8]',
  pink: 'border-l-[#e38aa7]',
  orange: 'border-l-[#efa36a]',
  violet: 'border-l-[#b99af7]',
  teal: 'border-l-[#72c8bf]',
};

const COLOR_DOTS: { color: HighlightColor; hex: string; label: string }[] = [
  { color: 'yellow', hex: '#e5dc7a', label: 'Жёлтый' },
  { color: 'green', hex: '#81c995', label: 'Зелёный' },
  { color: 'blue', hex: '#8ab4f8', label: 'Синий' },
  { color: 'pink', hex: '#e38aa7', label: 'Розовый' },
  { color: 'orange', hex: '#efa36a', label: 'Оранжевый' },
  { color: 'violet', hex: '#b99af7', label: 'Фиолетовый' },
  { color: 'teal', hex: '#72c8bf', label: 'Бирюзовый' },
];

interface ReaderViewProps {
  bookId: string;
  initialJumpPara?: number;
  initialHighlightId?: string;
  onBackToLibrary: () => void;
  onContextUpdate: (ctx: {
    book: Book | null;
    currentPara: number;
    highlightsCount: number;
    audioNotesCount: number;
    cardsCount: number;
  }) => void;
  externalCreatedCard?: Flashcard | null;
  requestedNav?: { target: 'highlights' | 'cards' | 'reflections'; seq: number } | null;
  notify: (msg: string) => void;
}

export const ReaderView: React.FC<ReaderViewProps> = ({
  bookId,
  initialJumpPara,
  initialHighlightId,
  onBackToLibrary,
  onContextUpdate,
  externalCreatedCard,
  requestedNav,
  notify,
}) => {
  const [loading, setLoading] = useState(true);
  const [book, setBook] = useState<Book | null>(null);
  const [chapters, setChapters] = useState<Chapter[]>([]);
  const [paragraphs, setParagraphs] = useState<Paragraph[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [audioNotes, setAudioNotes] = useState<AudioNote[]>([]);
  const [cards, setCards] = useState<Flashcard[]>([]);
  const [voices, setVoices] = useState<VoiceOption[]>([]);

  // UI panels state
  const [leftOpen, setLeftOpen] = useState(false);
  const [leftTab, setLeftTab] = useState<LeftTab>('toc');
  const [showCardsScreen, setShowCardsScreen] = useState(false);
  const [expandedChapterSubs, setExpandedChapterSubs] = useState<Record<string, boolean>>({});
  const [chapterNotes, setChapterNotes] = useState<Record<string, string>>({});
  const [chapterNoteDraft, setChapterNoteDraft] = useState('');
  const [hlColorFilter, setHlColorFilter] = useState<'all' | HighlightColor>('all');
  const [hlMenuId, setHlMenuId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [clientDraftId, setClientDraftId] = useState<string | null>(null);
  const [clientDraft, setClientDraft] = useState('');
  const [creatingCardBusy, setCreatingCardBusy] = useState(false);
  const [retranscribingId, setRetranscribingId] = useState<string | null>(null);

  // Appearance settings
  const [appearance, setAppearance] = useState<ReaderAppearance>(() => {
    const fallback: ReaderAppearance = {
      fontFamily: 'serif',
      fontSize: 19,
      lineHeight: 1.68,
      columns: 2,
      theme: 'global',
      justify: false,
      jiffy: false,
    };
    try {
      const saved = localStorage.getItem('reader_appearance_v1');
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<ReaderAppearance>;
        return {
          ...fallback,
          ...parsed,
          theme: parsed.theme === 'light' || !parsed.theme ? 'global' : parsed.theme,
          jiffy: parsed.jiffy ?? false,
        };
      }
    } catch {}
    return fallback;
  });
  const [showAaPopover, setShowAaPopover] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(window.innerWidth < 960);

  // Pixel canvas measurement state (for exact zero-scroll Apple Books column pagination!)
  const canvasRef = useRef<HTMLElement | null>(null);
  const leftSidebarRef = useRef<HTMLElement | null>(null);
  const [canvasDims, setCanvasDims] = useState<{ width: number; height: number }>(() => ({
    width: Math.max(320, window.innerWidth - (window.innerWidth >= 960 ? 72 : 24)),
    height: Math.max(320, window.innerHeight - 115),
  }));

  // Pagination state + exact reading anchor preserved across window resizes
  const [pageIndex, setPageIndex] = useState(0);
  const [pageInput, setPageInput] = useState('1');
  const [flashedPara, setFlashedPara] = useState<number | null>(null);
  const anchorPosRef = useRef<{ para: number; char: number }>({ para: 0, char: 0 });
  const wheelCooldownRef = useRef<number>(0);

  // In-Book Full-Text Search state (🔍 + Ctrl+F)
  const [showSearchPopover, setShowSearchPopover] = useState(false);
  const [bookSearchQuery, setBookSearchQuery] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Interactive Footnote Popover state ([84])
  const [footnotePopup, setFootnotePopup] = useState<{
    x: number;
    y: number;
    label: string;
    text: string;
    paraIndex: number;
  } | null>(null);

  // Text selection popover
  const [selectionPopup, setSelectionPopup] = useState<{
    x: number;
    y: number;
    paraIndex: number;
    startOffset: number;
    endOffset: number;
    text: string;
  } | null>(null);
  const [knowledgeSaveHighlight, setKnowledgeSaveHighlight] = useState<Highlight | null>(null);
  const [knowledgeEntities, setKnowledgeEntities] = useState<BioEntity[]>([]);
  const [knowledgeEntityId, setKnowledgeEntityId] = useState('');
  const [knowledgeSaving, setKnowledgeSaving] = useState(false);

  // Voice Note Recorder & Player state
  const [recorderTarget, setRecorderTarget] = useState<{
    open: boolean;
    highlight: Highlight | null;
    paraIndex: number;
  }>({ open: false, highlight: null, paraIndex: 0 });
  const [playingNoteId, setPlayingNoteId] = useState<string | null>(null);
  const [noteSpeeds, setNoteSpeeds] = useState<Record<string, number>>({});
  const [expandedTranscripts, setExpandedTranscripts] = useState<Record<string, boolean>>({});
  const noteAudioRef = useRef<HTMLAudioElement | null>(null);

  // TTS Engine state
  const [showTTSPopover, setShowTTSPopover] = useState(false);
  const [ttsEngine, setTtsEngine] = useState<'edge' | 'browser'>('edge');
  const [ttsVoice, setTtsVoice] = useState('ru-RU-SvetlanaNeural');
  const [ttsSpeed, setTtsSpeed] = useState(1.25);
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const [ttsLoading, setTtsLoading] = useState(false);
  const [ttsParaIndex, setTtsParaIndex] = useState<number | null>(null);
  const [activeWord, setActiveWord] = useState<{
    paraIndex: number;
    charStart: number;
    charEnd: number;
  } | null>(null);
  const [chapterCacheStat, setChapterCacheStat] = useState<{ ready: number; total: number }>({
    ready: 0,
    total: 0,
  });
  const [preparingChapter, setPreparingChapter] = useState(false);

  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const speechUtteranceRef = useRef<SpeechSynthesisUtterance | null>(null);
  const ttsWordsRef = useRef<TTSWord[]>([]);
  const ttsRafRef = useRef<number | null>(null);
  const ttsEndWatchdogRef = useRef<number | null>(null);
  const ttsSessionRef = useRef(0);
  const prefetchCacheRef = useRef<Map<string, Promise<any>>>(new Map());

  // Responsive listener
  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 960);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const sidebar = leftSidebarRef.current;
    if (!sidebar) return;
    if (leftOpen) sidebar.removeAttribute('inert');
    else sidebar.setAttribute('inert', '');
  }, [leftOpen]);

  // Exact pixel ResizeObserver on reading canvas (<main>)
  useEffect(() => {
    const el = canvasRef.current;
    if (!el || showCardsScreen) return;
    let timer: number | null = null;

    const updateDims = () => {
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w > 80 && h > 80) {
        setCanvasDims((prev) =>
          Math.abs(prev.width - w) > 2 || Math.abs(prev.height - h) > 2
            ? { width: w, height: h }
            : prev
        );
      }
    };

    updateDims();
    const ro = new ResizeObserver(() => {
      if (timer) window.clearTimeout(timer);
      timer = window.setTimeout(updateDims, 80);
    });
    ro.observe(el);
    return () => {
      ro.disconnect();
      if (timer) window.clearTimeout(timer);
    };
  }, [loading, showCardsScreen, leftOpen]);

  useEffect(() => {
    try {
      localStorage.setItem('reader_appearance_v1', JSON.stringify(appearance));
    } catch {}
  }, [appearance]);

  useEffect(() => {
    if (!knowledgeSaveHighlight) return;
    let alive = true;
    bioApi.listEntities().then(({ entities }) => {
      if (!alive) return;
      setKnowledgeEntities(entities);
      const preferred = entities.find((entity) => entity.name === 'Чтение и заметки') || entities.find((entity) => entity.kind === 'topic') || entities[0];
      setKnowledgeEntityId(preferred?.id || '');
    }).catch(() => {
      if (alive) setKnowledgeEntities([]);
    });
    return () => { alive = false; };
  }, [knowledgeSaveHighlight?.id]);

  // Respond to top header navigation clicks (цитаты / карточки / аудиоразмышления)
  useEffect(() => {
    if (!requestedNav) return;
    if (requestedNav.target === 'cards') {
      setShowCardsScreen(true);
    } else if (requestedNav.target === 'highlights') {
      setShowCardsScreen(false);
      setLeftTab('highlights');
      setLeftOpen(true);
    } else if (requestedNav.target === 'reflections') {
      setShowCardsScreen(false);
      setLeftTab('reflections');
      setLeftOpen(true);
    }
  }, [requestedNav?.seq]);

  // Append externally created card from Agent
  useEffect(() => {
    if (externalCreatedCard && externalCreatedCard.book_id === bookId) {
      setCards((prev) =>
        prev.some((c) => c.id === externalCreatedCard.id) ? prev : [externalCreatedCard, ...prev]
      );
    }
  }, [externalCreatedCard, bookId]);

  // Load book details
  const didInitJumpRef = useRef<string | null>(null);
  useEffect(() => {
    let mounted = true;
    setLoading(true);
    stopTTS();
    setBookSearchQuery('');
    setShowSearchPopover(false);
    setFootnotePopup(null);

    api.getBookDetail(bookId).then((data) => {
      if (!mounted) return;
      setBook(data.book);
      setChapters(data.chapters);
      setParagraphs(data.paragraphs);
      setHighlights(data.highlights);
      setAudioNotes(data.audio_notes);
      setCards(data.cards);
      setVoices(data.voices);

      const targetPara =
        initialJumpPara !== undefined ? initialJumpPara : data.book.current_paragraph || 0;
      anchorPosRef.current = { para: targetPara, char: 0 };

      const activeSub = data.chapters.find(
        (c) => c.level > 0 && targetPara >= c.start_paragraph && targetPara <= c.end_paragraph
      );
      if (activeSub?.parent_id) {
        setExpandedChapterSubs({ [activeSub.parent_id]: true });
      }
      setLoading(false);
    });

    return () => {
      mounted = false;
      stopTTS();
    };
  }, [bookId]);

  const effectiveCols: 1 | 2 = isMobileViewport ? 1 : appearance.columns;

  // Compute exact pixel column dimensions inside <main>
  const layoutMetrics = useMemo(() => {
    const padX = canvasDims.width < 640 ? 14 : canvasDims.width < 1024 ? 28 : 44;
    const padY = canvasDims.height < 640 ? 12 : 24;
    const pagePadX = canvasDims.width < 640 ? 20 : canvasDims.width < 1024 ? 34 : 48;
    const pagePadY = canvasDims.height < 640 ? 18 : 30;
    const colGap = effectiveCols === 2 ? (canvasDims.width >= 1280 ? 60 : 44) : 0;
    const maxSpreadW = effectiveCols === 2 ? 1240 : 680;
    const paperW = Math.max(220, Math.min(maxSpreadW, canvasDims.width - padX * 2));
    const paperH = Math.max(200, Math.floor(canvasDims.height - padY * 2 - 4));
    const usableW = Math.max(160, paperW - pagePadX * 2 - 2);
    const colWidth =
      effectiveCols === 2 ? Math.floor((usableW - colGap) / 2) : Math.floor(usableW);
    // 4px descender safety margin guarantees zero vertical clipping inside overflow-hidden!
    const colHeight = Math.max(140, paperH - pagePadY * 2 - 2);
    const blockGap = Math.round(appearance.fontSize * 0.78);
    return { padX, padY, pagePadX, pagePadY, paperW, paperH, colGap, usableW, colWidth, colHeight, blockGap };
  }, [canvasDims.width, canvasDims.height, effectiveCols, appearance.fontSize]);

  // Exact Pixel Multi-Column Paginator (splits long paragraphs across columns & pages!)
  const { spreads, paraToFirstPage } = useMemo(() => {
    if (!paragraphs.length) {
      return {
        spreads: [] as PixelSpreadPage[],
        paraToFirstPage: {} as Record<number, number>,
      };
    }
    return paginateParagraphsExact(paragraphs, {
      colWidth: layoutMetrics.colWidth,
      colHeight: layoutMetrics.colHeight,
      effectiveCols,
      blockGap: layoutMetrics.blockGap,
      appearance,
    });
  }, [
    paragraphs,
    layoutMetrics.colWidth,
    layoutMetrics.colHeight,
    layoutMetrics.blockGap,
    effectiveCols,
    appearance.fontFamily,
    appearance.fontSize,
    appearance.lineHeight,
    appearance.justify,
  ]);

  // Keep user anchored on exact (para, char) when book opens OR when window resize recalculates spreads!
  useEffect(() => {
    if (!book || !spreads.length) return;
    const targetHighlight = initialHighlightId ? highlights.find((item) => item.id === initialHighlightId) : undefined;
    const initKey = `${book.id}:${initialJumpPara ?? 'saved'}:${initialHighlightId ? `${initialHighlightId}:${targetHighlight?.start_offset ?? 'pending'}` : ''}`;
    if (didInitJumpRef.current !== initKey) {
      didInitJumpRef.current = initKey;
      const targetPara = targetHighlight?.para_index ?? (initialJumpPara !== undefined ? initialJumpPara : book.current_paragraph || 0);
      const targetChar = targetHighlight?.start_offset ?? 0;
      anchorPosRef.current = { para: targetPara, char: targetChar };
      const pg = findSpreadForPosition(spreads, paraToFirstPage, targetPara, targetChar);
      setPageIndex(pg);
      setPageInput(String(pg + 1));
      if (initialJumpPara !== undefined || targetHighlight) {
        setFlashedPara(targetPara);
        setTimeout(() => setFlashedPara(null), 2600);
      }
      return;
    }

    // Window resized or font/columns changed -> re-anchor to exact paragraph & character!
    const { para, char } = anchorPosRef.current;
    const newPg = findSpreadForPosition(spreads, paraToFirstPage, para, char);
    setPageIndex(newPg);
    setPageInput(String(newPg + 1));
  }, [book, spreads, paraToFirstPage, initialJumpPara, initialHighlightId, highlights]);

  const goToSpread = useCallback(
    (nextIdx: number) => {
      if (!spreads.length) return;
      const clamped = Math.max(0, Math.min(spreads.length - 1, nextIdx));
      setPageIndex(clamped);
      const sp = spreads[clamped];
      if (sp) {
        anchorPosRef.current = { para: sp.startPara, char: sp.startChar };
      }
      setFootnotePopup(null);
    },
    [spreads]
  );

  const currentSpread = spreads[pageIndex] || spreads[0];
  const currentAnchorPara = ttsParaIndex ?? currentSpread?.startPara ?? 0;

  // Auto-turn page mid-paragraph when Edge TTS / Browser TTS crosses onto next page!
  useEffect(() => {
    if (!ttsPlaying || !activeWord || !spreads.length) return;
    const wordPage = findSpreadForPosition(
      spreads,
      paraToFirstPage,
      activeWord.paraIndex,
      activeWord.charStart
    );
    if (wordPage !== pageIndex) {
      setPageIndex(wordPage);
      anchorPosRef.current = { para: activeWord.paraIndex, char: activeWord.charStart };
    }
  }, [activeWord, ttsPlaying, spreads, paraToFirstPage, pageIndex]);

  // Report context up to App/AgentDrawer
  useEffect(() => {
    onContextUpdate({
      book,
      currentPara: currentAnchorPara,
      highlightsCount: highlights.length,
      audioNotesCount: audioNotes.length,
      cardsCount: cards.length,
    });
  }, [book, currentAnchorPara, highlights.length, audioNotes.length, cards.length]);

  // Save reading progress on page change
  useEffect(() => {
    if (!book || !spreads.length || !currentSpread) return;
    setPageInput(String(pageIndex + 1));
    anchorPosRef.current = { para: currentSpread.startPara, char: currentSpread.startChar };

    const pct =
      paragraphs.length > 1
        ? Math.min(100, Math.round((currentSpread.endPara / (paragraphs.length - 1)) * 100))
        : 100;

    const timer = window.setTimeout(() => {
      api.updateBook(book.id, {
        current_paragraph: currentSpread.startPara,
        progress_pct: pct,
      });
      setBook((prev) =>
        prev ? { ...prev, current_paragraph: currentSpread.startPara, progress_pct: pct } : prev
      );
    }, 550);
    return () => window.clearTimeout(timer);
  }, [pageIndex, spreads.length]);

  // Chapter map for fast lookup
  const chapterTitleById = useMemo(() => {
    const m: Record<string, string> = {};
    for (const c of chapters) m[c.id] = c.title;
    return m;
  }, [chapters]);

  // Active chapter & metrics ("7/15 · 28 мин. чтения · 4 стр. до конца главы")
  const activeChapterInfo = useMemo(() => {
    if (!chapters.length || !currentSpread) {
      return {
        activeCh: null as Chapter | null,
        topIdx: 1,
        topTotal: 1,
        minsLeftBook: 1,
        pagesLeftCh: 0,
      };
    }
    const pIdx = currentSpread.startPara;
    let activeCh = chapters[0];
    for (const ch of chapters) {
      if (pIdx >= ch.start_paragraph && pIdx <= ch.end_paragraph) {
        activeCh = ch;
      }
    }
    const topChapters = chapters.filter((c) => c.level === 0);
    const parentId = activeCh.level === 0 ? activeCh.id : activeCh.parent_id;
    const topIdx = Math.max(1, topChapters.findIndex((c) => c.id === parentId) + 1);

    const remainingWords = paragraphs
      .slice(pIdx)
      .reduce((acc, p) => acc + p.text.split(/\s+/).length, 0);
    const minsLeftBook = Math.max(1, Math.round(remainingWords / 190));

    const endParaLen = paragraphs[activeCh.end_paragraph]?.text.length ?? 0;
    const endPageOfCh = findSpreadForPosition(
      spreads,
      paraToFirstPage,
      activeCh.end_paragraph,
      Math.max(0, endParaLen - 1)
    );
    const pagesLeftCh = Math.max(0, endPageOfCh - pageIndex);

    return {
      activeCh,
      topIdx,
      topTotal: Math.max(1, topChapters.length),
      minsLeftBook,
      pagesLeftCh,
    };
  }, [chapters, currentSpread, paragraphs, spreads, paraToFirstPage, pageIndex]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(`lifeos-reader-chapter-notes-v1:${bookId}`);
      const parsed = raw ? JSON.parse(raw) : {};
      setChapterNotes(parsed && typeof parsed === 'object' ? parsed as Record<string, string> : {});
    } catch {
      setChapterNotes({});
    }
  }, [bookId]);

  useEffect(() => {
    const chapterId = activeChapterInfo.activeCh?.id;
    if (chapterId) setChapterNoteDraft(chapterNotes[chapterId] || '');
  }, [activeChapterInfo.activeCh?.id, chapterNotes]);

  // Check TTS cache status for current chapter
  useEffect(() => {
    const ch = activeChapterInfo.activeCh;
    if (!book || !ch) return;
    api
      .getChapterTTSStatus(book.id, ch.start_paragraph, ch.end_paragraph, ttsVoice)
      .then((st) => setChapterCacheStat(st))
      .catch(() => {});
  }, [book?.id, activeChapterInfo.activeCh?.id, ttsVoice]);

  const jumpToPosition = useCallback(
    (paraIdx: number, charOffset = 0, flash = true) => {
      setShowCardsScreen(false);
      setFootnotePopup(null);
      if (window.innerWidth < 960) setLeftOpen(false);
      const pg = findSpreadForPosition(spreads, paraToFirstPage, paraIdx, charOffset);
      anchorPosRef.current = { para: paraIdx, char: charOffset };
      setPageIndex(pg);
      if (flash) {
        setFlashedPara(paraIdx);
        window.setTimeout(() => setFlashedPara(null), 2600);
      }
    },
    [spreads, paraToFirstPage]
  );

  // ---------- Full-Text In-Book Search (Instant <2ms across all paragraphs!) ----------

  const bookSearchMatches = useMemo<BookSearchMatch[]>(() => {
    const q = bookSearchQuery.trim();
    if (q.length < 2) return [];
    const qLow = q.toLowerCase();
    const out: BookSearchMatch[] = [];

    for (const p of paragraphs) {
      const low = p.text.toLowerCase();
      let pos = 0;
      while (true) {
        const idx = low.indexOf(qLow, pos);
        if (idx === -1) break;
        const endIdx = idx + q.length;
        const ctxS = Math.max(0, idx - 42);
        const ctxE = Math.min(p.text.length, endIdx + 55);
        out.push({
          paraIndex: p.para_index,
          charStart: idx,
          charEnd: endIdx,
          chapterTitle: p.chapter_id ? chapterTitleById[p.chapter_id] || '' : '',
          snippetBefore: (ctxS > 0 ? '…' : '') + p.text.slice(ctxS, idx),
          snippetMatch: p.text.slice(idx, endIdx),
          snippetAfter: p.text.slice(endIdx, ctxE) + (ctxE < p.text.length ? '…' : ''),
        });
        pos = endIdx;
        if (out.length >= 300) break;
      }
      if (out.length >= 300) break;
    }
    return out;
  }, [bookSearchQuery, paragraphs, chapterTitleById]);

  useEffect(() => {
    setActiveMatchIdx(0);
    if (bookSearchMatches.length > 0) {
      const first = bookSearchMatches[0];
      jumpToPosition(first.paraIndex, first.charStart, false);
    }
  }, [bookSearchQuery]);

  const stepSearchMatch = useCallback(
    (delta: number) => {
      if (!bookSearchMatches.length) return;
      const next =
        (activeMatchIdx + delta + bookSearchMatches.length) % bookSearchMatches.length;
      setActiveMatchIdx(next);
      const m = bookSearchMatches[next];
      jumpToPosition(m.paraIndex, m.charStart, false);
    },
    [bookSearchMatches, activeMatchIdx, jumpToPosition]
  );

  // ---------- Edge TTS + Word-by-Word Real-Time Highlight Engine ----------

  const prefetchParagraphTTS = useCallback(
    (pIdx: number, voice: string) => {
      const p = paragraphs[pIdx];
      if (!p || !p.text.trim()) return null;
      const cacheKey = `${voice}::${p.para_index}`;
      if (!prefetchCacheRef.current.has(cacheKey)) {
        const prom = api.synthesizeTTS(p.text, voice).catch((err) => {
          prefetchCacheRef.current.delete(cacheKey);
          throw err;
        });
        prefetchCacheRef.current.set(cacheKey, prom);
      }
      return prefetchCacheRef.current.get(cacheKey)!;
    },
    [paragraphs]
  );

  const stopTTS = useCallback(() => {
    ttsSessionRef.current += 1;
    if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
    if (ttsEndWatchdogRef.current) window.clearTimeout(ttsEndWatchdogRef.current);
    ttsEndWatchdogRef.current = null;
    if (ttsAudioRef.current) {
      ttsAudioRef.current.pause();
      ttsAudioRef.current.onended = null;
      ttsAudioRef.current = null;
    }
    speechUtteranceRef.current = null;
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setTtsPlaying(false);
    setTtsLoading(false);
    setActiveWord(null);
  }, []);

  const playParagraphTTS = useCallback(
    async (requestedParaIdx: number) => {
      let targetParaIdx = requestedParaIdx;
      if (targetParaIdx < 0) {
        stopTTS();
        return;
      }
      while (
        targetParaIdx < paragraphs.length &&
        !/[a-zа-яё0-9]/i.test(paragraphs[targetParaIdx]?.text.replace(/\[\d+(?:\.\d+)?\]/g, ' ') || '')
      ) {
        targetParaIdx += 1;
      }
      if (targetParaIdx >= paragraphs.length) {
        stopTTS();
        return;
      }

      const session = ++ttsSessionRef.current;
      if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
      if (ttsEndWatchdogRef.current) window.clearTimeout(ttsEndWatchdogRef.current);
      ttsEndWatchdogRef.current = null;
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.onended = null;
        ttsAudioRef.current = null;
      }
      speechUtteranceRef.current = null;
      if ('speechSynthesis' in window) {
        window.speechSynthesis.cancel();
      }
      ttsWordsRef.current = [];
      setActiveWord(null);
      setTtsLoading(false);

      const para = paragraphs[targetParaIdx];
      setTtsParaIndex(targetParaIdx);
      setTtsPlaying(true);

      const targetSpread = findSpreadForPosition(spreads, paraToFirstPage, targetParaIdx, 0);
      setPageIndex((cur) => (cur !== targetSpread ? targetSpread : cur));

      const useBrowserSpeech = ttsEngine === 'browser' || !api.isServerMode();
      if (useBrowserSpeech && 'speechSynthesis' in window) {
        setTtsLoading(false);
        const cleanSpeak = para.text.replace(/\[\d+(?:\.\d+)?\]/g, ' ');
        const utter = new SpeechSynthesisUtterance(cleanSpeak);
        speechUtteranceRef.current = utter;
        utter.lang = ttsVoice.includes('en-') ? 'en-US' : 'ru-RU';
        utter.rate = ttsSpeed;

        const wordTokens: { startChar: number; endChar: number; tStart: number; tEnd: number }[] =
          [];
        const regex = /[\wа-яёА-ЯЁ-]+/g;
        let m: RegExpExecArray | null;
        let cumSec = 0.08;
        const cps = 13.8 * ttsSpeed;
        while ((m = regex.exec(para.text)) !== null) {
          const wStr = m[0];
          const sChar = m.index;
          const eChar = sChar + wStr.length;
          const afterChar = para.text[eChar] || '';
          const pause = /[.!?…]/.test(afterChar)
            ? 0.28 / ttsSpeed
            : /[,;:—–]/.test(afterChar)
            ? 0.14 / ttsSpeed
            : 0.03 / ttsSpeed;
          const dur = Math.max(0.11 / ttsSpeed, wStr.length / cps);
          wordTokens.push({ startChar: sChar, endChar: eChar, tStart: cumSec, tEnd: cumSec + dur });
          cumSec += dur + pause;
        }

        let gotNativeBoundary = false;
        let startedAt = performance.now();
        let pauseStartedAt = 0;
        let pausedMs = 0;
        let browserSpeechStarted = false;
        let browserSpeechQuietSince: number | null = null;

        const tickFallback = () => {
          if (ttsSessionRef.current !== session) return;
          if (!gotNativeBoundary && wordTokens.length > 0) {
            const clockNow = pauseStartedAt || performance.now();
            const elapsedSec = Math.max(0, (clockNow - startedAt - pausedMs) / 1000);
            const tok =
              wordTokens.find((wt) => elapsedSec >= wt.tStart && elapsedSec <= wt.tEnd + 0.08) ||
              wordTokens.filter((wt) => wt.tStart <= elapsedSec).pop();
            if (tok) {
              setActiveWord((prev) =>
                prev &&
                prev.paraIndex === targetParaIdx &&
                prev.charStart === tok.startChar &&
                prev.charEnd === tok.endChar
                  ? prev
                  : { paraIndex: targetParaIdx, charStart: tok.startChar, charEnd: tok.endChar }
              );
            }
          }
          if (!pauseStartedAt) ttsRafRef.current = requestAnimationFrame(tickFallback);
        };

        utter.onstart = () => {
          startedAt = performance.now();
          pauseStartedAt = 0;
          pausedMs = 0;
          browserSpeechStarted = true;
          browserSpeechQuietSince = null;
          ttsRafRef.current = requestAnimationFrame(tickFallback);
        };
        utter.onpause = () => {
          pauseStartedAt = performance.now();
          browserSpeechQuietSince = null;
          if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
        };
        utter.onresume = () => {
          if (pauseStartedAt) {
            pausedMs += performance.now() - pauseStartedAt;
            pauseStartedAt = 0;
          }
          browserSpeechStarted = true;
          browserSpeechQuietSince = null;
          if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
          ttsRafRef.current = requestAnimationFrame(tickFallback);
        };

        utter.onboundary = (ev) => {
          if (ttsSessionRef.current !== session) return;
          if (ev.name === 'word' || ev.charIndex !== undefined) {
            gotNativeBoundary = true;
            const start = ev.charIndex;
            const rest = para.text.slice(start);
            const mw = rest.match(/^[\wа-яёА-ЯЁ-]+/);
            const len = mw ? mw[0].length : ev.charLength || 4;
            setActiveWord({
              paraIndex: targetParaIdx,
              charStart: start,
              charEnd: start + len,
            });
          }
        };
        const completeBrowserUtterance = () => {
          if (ttsSessionRef.current !== session) return;
          if (ttsEndWatchdogRef.current) window.clearTimeout(ttsEndWatchdogRef.current);
          ttsEndWatchdogRef.current = null;
          if (speechUtteranceRef.current === utter) speechUtteranceRef.current = null;
          if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
          setActiveWord(null);
          if (targetParaIdx + 1 < paragraphs.length) playParagraphTTS(targetParaIdx + 1);
          else stopTTS();
        };
        const checkBrowserSpeechEnd = () => {
          if (ttsSessionRef.current !== session) return;
          const synthesis = window.speechSynthesis;
          if (synthesis.paused) {
            browserSpeechQuietSince = null;
          } else if (synthesis.speaking || synthesis.pending) {
            browserSpeechStarted = true;
            browserSpeechQuietSince = null;
          } else if (browserSpeechStarted) {
            if (browserSpeechQuietSince === null) browserSpeechQuietSince = performance.now();
            else if (performance.now() - browserSpeechQuietSince >= 1200) {
              // Some browser speech engines drop `end`; advance only after synthesis has gone quiet.
              completeBrowserUtterance();
              return;
            }
          }
          ttsEndWatchdogRef.current = window.setTimeout(checkBrowserSpeechEnd, 350);
        };

        utter.onend = completeBrowserUtterance;
        utter.onerror = () => {
          if (ttsSessionRef.current !== session) return;
          if (ttsEndWatchdogRef.current) window.clearTimeout(ttsEndWatchdogRef.current);
          ttsEndWatchdogRef.current = null;
          if (speechUtteranceRef.current === utter) speechUtteranceRef.current = null;
          if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
          setTtsPlaying(false);
          setTtsLoading(false);
          setActiveWord(null);
        };
        window.speechSynthesis.speak(utter);
        checkBrowserSpeechEnd();
        return;
      }

      // Edge Neural TTS with exact WordBoundary sync!
      setTtsLoading(true);
      try {
        const res = await prefetchParagraphTTS(targetParaIdx, ttsVoice);
        if (ttsSessionRef.current !== session || !res) return;

        if (targetParaIdx + 1 < paragraphs.length) {
          prefetchParagraphTTS(targetParaIdx + 1, ttsVoice);
        }
        if (targetParaIdx + 2 < paragraphs.length) {
          prefetchParagraphTTS(targetParaIdx + 2, ttsVoice);
        }

        ttsWordsRef.current = res.words || [];
        const audio = new Audio(res.audio_url);
        audio.preservesPitch = true;
        audio.playbackRate = ttsSpeed;
        ttsAudioRef.current = audio;

        const syncHighlight = () => {
          if (ttsSessionRef.current !== session || !ttsAudioRef.current) return;
          const t = ttsAudioRef.current.currentTime;
          const words = ttsWordsRef.current;
          let matched: TTSWord | null = null;
          for (let i = 0; i < words.length; i++) {
            const w = words[i];
            if (t >= w.start - 0.03 && t <= w.end + 0.08) {
              matched = w;
              break;
            }
          }
          if (matched) {
            setActiveWord((prev) =>
              prev &&
              prev.paraIndex === targetParaIdx &&
              prev.charStart === matched!.char_start &&
              prev.charEnd === matched!.char_end
                ? prev
                : {
                    paraIndex: targetParaIdx,
                    charStart: matched.char_start,
                    charEnd: matched.char_end,
                  }
            );
          }
          if (!ttsAudioRef.current.paused) {
            ttsRafRef.current = requestAnimationFrame(syncHighlight);
          }
        };

        audio.onplay = () => {
          if (ttsSessionRef.current !== session || ttsAudioRef.current !== audio) return;
          setTtsLoading(false);
          ttsRafRef.current = requestAnimationFrame(syncHighlight);
        };

        audio.onended = () => {
          if (ttsSessionRef.current !== session) return;
          if (ttsAudioRef.current === audio) ttsAudioRef.current = null;
          setActiveWord(null);
          setChapterCacheStat((st) => ({
            ...st,
            ready: Math.min(st.total, st.ready + (res.cached ? 0 : 1)),
          }));
          if (targetParaIdx + 1 < paragraphs.length) playParagraphTTS(targetParaIdx + 1);
          else stopTTS();
        };

        await audio.play();
      } catch (err: any) {
        if (ttsSessionRef.current === session) {
          if (ttsAudioRef.current) {
            ttsAudioRef.current.pause();
            ttsAudioRef.current.onended = null;
            ttsAudioRef.current = null;
          }
          setTtsLoading(false);
          setTtsPlaying(false);
          notify(`Озвучка: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    },
    [
      paragraphs,
      spreads,
      paraToFirstPage,
      ttsEngine,
      ttsVoice,
      ttsSpeed,
      prefetchParagraphTTS,
      stopTTS,
      notify,
    ]
  );

  useEffect(() => {
    if (ttsAudioRef.current) {
      ttsAudioRef.current.playbackRate = ttsSpeed;
    }
  }, [ttsSpeed]);

  const togglePlayPauseTTS = useCallback(() => {
    if (ttsPlaying) {
      if (ttsAudioRef.current) {
        ttsAudioRef.current.pause();
      } else if (speechUtteranceRef.current && 'speechSynthesis' in window) {
        window.speechSynthesis.pause();
      } else {
        // Cancel a pending Edge TTS fetch. A stale response must not restart playback later.
        stopTTS();
        return;
      }
      if (ttsRafRef.current) cancelAnimationFrame(ttsRafRef.current);
      setTtsPlaying(false);
      return;
    }

    if (ttsAudioRef.current) {
      void ttsAudioRef.current.play().then(() => setTtsPlaying(true)).catch((error) => {
        setTtsPlaying(false);
        notify(`Озвучка: ${error instanceof Error ? error.message : 'не удалось продолжить воспроизведение'}`);
      });
      return;
    }
    if (speechUtteranceRef.current && 'speechSynthesis' in window) {
      window.speechSynthesis.resume();
      setTtsPlaying(true);
      return;
    }

    const startFrom = ttsParaIndex ?? currentSpread?.startPara ?? 0;
    playParagraphTTS(startFrom);
  }, [ttsPlaying, ttsParaIndex, currentSpread, playParagraphTTS, stopTTS, notify]);

  const handlePrepareChapter = async () => {
    const ch = activeChapterInfo.activeCh;
    if (!book || !ch || preparingChapter) return;
    setPreparingChapter(true);
    try {
      let done = false;
      while (!done) {
        const res = await api.prepareChapterTTS(
          book.id,
          ch.start_paragraph,
          ch.end_paragraph,
          ttsVoice,
          6
        );
        setChapterCacheStat({ ready: res.ready, total: res.total });
        done = res.done;
      }
      notify('Глава полностью подготовлена для мгновенной озвучки');
    } catch {
      notify('Не удалось предзагрузить все абзацы главы');
    } finally {
      setPreparingChapter(false);
    }
  };

  const highlightActiveParagraph = useCallback(async () => {
    if (!book) return;
    const pIdx = ttsParaIndex ?? currentSpread?.startPara ?? 0;
    const para = paragraphs[pIdx];
    if (!para) return;
    const res = await api.createHighlight(book.id, {
      para_index: pIdx,
      start_offset: 0,
      end_offset: para.text.length,
      selected_text: para.text,
      color: 'blue',
    });
    setHighlights((prev) => [res.highlight, ...prev]);
    setLeftTab('highlights');
    setLeftOpen(true);
    notify(`Абзац выделен (#${res.highlight.id})`);
  }, [book, ttsParaIndex, currentSpread, paragraphs, notify]);

  // Keyboard shortcuts (Ctrl+F search, Esc close popovers, ← / → pages, Space TTS, H highlight, R audio note)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF' && !showCardsScreen) {
        e.preventDefault();
        setShowSearchPopover(true);
        setShowAaPopover(false);
        setShowTTSPopover(false);
        setShowMoreMenu(false);
        setTimeout(() => searchInputRef.current?.focus(), 30);
        return;
      }

      if (e.key === 'Escape') {
        setFootnotePopup(null);
        setSelectionPopup(null);
        if (showSearchPopover) setShowSearchPopover(false);
        return;
      }

      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (showCardsScreen || recorderTarget.open) return;

      if (e.key === 'ArrowRight' || e.key === 'PageDown') {
        e.preventDefault();
        goToSpread(pageIndex + 1);
      } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') {
        e.preventDefault();
        goToSpread(pageIndex - 1);
      } else if (e.code === 'Space') {
        e.preventDefault();
        togglePlayPauseTTS();
      } else if (e.code === 'KeyH') {
        e.preventDefault();
        highlightActiveParagraph();
      } else if (e.code === 'KeyR') {
        e.preventDefault();
        setRecorderTarget({
          open: true,
          highlight: null,
          paraIndex: ttsParaIndex ?? currentSpread?.startPara ?? 0,
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showCardsScreen,
    showSearchPopover,
    recorderTarget.open,
    pageIndex,
    goToSpread,
    togglePlayPauseTTS,
    highlightActiveParagraph,
    ttsParaIndex,
    currentSpread,
  ]);

  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  // Android touch-handle text selection via selectionchange
  useEffect(() => {
    let debounce: number | null = null;
    const onSelChange = () => {
      if (debounce) window.clearTimeout(debounce);
      debounce = window.setTimeout(() => {
        const sel = window.getSelection();
        if (sel && !sel.isCollapsed && sel.toString().trim().length >= 2) {
          handleTextMouseUp();
        }
      }, 220);
    };
    document.addEventListener('selectionchange', onSelChange);
    return () => {
      document.removeEventListener('selectionchange', onSelChange);
      if (debounce) window.clearTimeout(debounce);
    };
  }, [paragraphs]);

  const handleTextMouseUp = () => {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      setSelectionPopup(null);
      return;
    }
    const rawSelected = sel.toString().trim();
    if (rawSelected.length < 2) {
      setSelectionPopup(null);
      return;
    }

    const range = sel.getRangeAt(0);
    const findParaEl = (node: Node | null): HTMLElement | null => {
      let cur: Node | null = node;
      while (cur && cur !== document.body) {
        if (cur instanceof HTMLElement && cur.dataset.paraIndex !== undefined) {
          return cur;
        }
        cur = cur.parentNode;
      }
      return null;
    };

    const findSegOffset = (container: Node, innerOffset: number): number => {
      let cur: Node | null = container;
      while (cur && cur !== document.body) {
        if (cur instanceof HTMLElement && cur.dataset.segStart !== undefined) {
          return Number(cur.dataset.segStart) + innerOffset;
        }
        cur = cur.parentNode;
      }
      return innerOffset;
    };

    const paraEl = findParaEl(range.startContainer);
    if (!paraEl) return;
    const paraIdx = Number(paraEl.dataset.paraIndex);
    const endParaEl = findParaEl(range.endContainer);

    let startOff = findSegOffset(range.startContainer, range.startOffset);
    let endOff =
      endParaEl && Number(endParaEl.dataset.paraIndex) === paraIdx
        ? findSegOffset(range.endContainer, range.endOffset)
        : paragraphs[paraIdx]?.text.length ?? rawSelected.length;

    if (endOff < startOff) {
      [startOff, endOff] = [endOff, startOff];
    }

    const rect = range.getBoundingClientRect();
    setSelectionPopup({
      x: Math.max(150, Math.min(window.innerWidth - 180, rect.left + rect.width / 2)),
      y: Math.max(70, rect.top - 10),
      paraIndex: paraIdx,
      startOffset: startOff,
      endOffset: Math.max(startOff + 1, endOff),
      text: rawSelected,
    });
  };

  const createHighlightFromSelection = async (
    color: HighlightColor,
    opts?: { openComment?: boolean; openAudioRecorder?: boolean }
  ) => {
    if (!book || !selectionPopup) return;
    const snap = selectionPopup;
    setSelectionPopup(null);
    window.getSelection()?.removeAllRanges();

    const res = await api.createHighlight(book.id, {
      para_index: snap.paraIndex,
      start_offset: snap.startOffset,
      end_offset: snap.endOffset,
      selected_text: snap.text,
      color,
    });
    setHighlights((prev) => [res.highlight, ...prev]);

    if (opts?.openAudioRecorder) {
      setRecorderTarget({
        open: true,
        highlight: res.highlight,
        paraIndex: snap.paraIndex,
      });
    } else {
      setLeftOpen(true);
      setLeftTab('highlights');
      if (opts?.openComment) {
        setEditingCommentId(res.highlight.id);
        setCommentDraft('');
      }
    }
  };

  const createCardFromSelection = async () => {
    if (!book || !selectionPopup || creatingCardBusy) return;
    const snap = selectionPopup;
    setSelectionPopup(null);
    window.getSelection()?.removeAllRanges();
    setCreatingCardBusy(true);
    notify('Рисуем уникальную ИИ-иллюстрацию для карточки...');
    try {
      const res = await api.createCard(book.id, {
        para_index: snap.paraIndex,
        text: snap.text,
        style: 'poster',
        generate_ai_art: true,
      });
      setCards((prev) => [res.card, ...prev]);
      notify('Мысль и ИИ-иллюстрация добавлены в Карточки');
    } finally {
      setCreatingCardBusy(false);
    }
  };

  const addHighlightToPlan = (hl: Highlight) => {
    if (!book) return;
    const dueAt = new Date(Date.now() + 30 * 60_000);
    addPlannerTask({
      title: `Вернуться к мысли: ${hl.selected_text.trim().slice(0, 58)}${hl.selected_text.trim().length > 58 ? '…' : ''}`,
      notes: [`Цитата: «${hl.selected_text.trim()}»`, hl.note ? `Пометка: ${hl.note}` : ''].filter(Boolean).join('\n\n'),
      dateKey: localDayKey(dueAt),
      time: `${String(dueAt.getHours()).padStart(2, '0')}:${String(dueAt.getMinutes()).padStart(2, '0')}`,
      area: 'reading',
      minutes: 15,
      energy: 'light',
      sourceRef: makeReaderRef(book.id, hl.para_index, hl.id),
      sourceLabel: `Цитата · ${book.title}`,
    });
    setHlMenuId(null);
    notify('Цитата добавлена в план — источник сохранён');
  };

  const saveHighlightToKnowledge = async () => {
    if (!book || !knowledgeSaveHighlight || !knowledgeEntityId || knowledgeSaving) return;
    const hl = knowledgeSaveHighlight;
    setKnowledgeSaving(true);
    try {
      await bioApi.createEntry({
        type: 'note',
        title: `Мысль из «${book.title}»: ${hl.selected_text.trim().slice(0, 58)}${hl.selected_text.trim().length > 58 ? '…' : ''}`,
        content: [
          `Цитата:\n${hl.selected_text.trim()}`,
          hl.note.trim() ? `Пометка при чтении:\n${hl.note.trim()}` : '',
          'Связь с практикой и следующий вопрос можно дописать здесь.',
        ].filter(Boolean).join('\n\n'),
        source_url: makeReaderRef(book.id, hl.para_index, hl.id),
        source_name: `${book.title} · абзац ${hl.para_index + 1}`,
        tags: ['чтение', book.title],
        entity_ids: [knowledgeEntityId],
      });
      setKnowledgeSaveHighlight(null);
      setLeftOpen(true);
      setLeftTab('highlights');
      notify('Заметка добавлена в базу знаний и связана с темой');
    } catch (error: any) {
      notify(`Не удалось сохранить заметку: ${error?.message || error}`);
    } finally {
      setKnowledgeSaving(false);
    }
  };

  // ---------- Render Paragraph Slice with Highlights + TTS Word + Search Matches + Footnotes [84] ----------

  const activeFocusedMatch = bookSearchMatches[activeMatchIdx] || null;

  const renderSliceSpans = (slice: ParagraphSlice) => {
    const { fullText, sliceStart, sliceEnd, para_index } = slice;
    const pHighlights = highlights.filter(
      (h) => h.para_index === para_index && h.end_offset > sliceStart && h.start_offset < sliceEnd
    );
    const wordSpan =
      activeWord &&
      activeWord.paraIndex === para_index &&
      activeWord.charEnd > sliceStart &&
      activeWord.charStart < sliceEnd
        ? activeWord
        : null;

    // Collect search matches overlapping this slice
    const sliceSearchSpans: { start: number; end: number; isFocused: boolean }[] = [];
    if (bookSearchQuery.trim().length >= 2) {
      for (let mi = 0; mi < bookSearchMatches.length; mi++) {
        const m = bookSearchMatches[mi];
        if (m.paraIndex === para_index && m.charEnd > sliceStart && m.charStart < sliceEnd) {
          sliceSearchSpans.push({
            start: Math.max(sliceStart, m.charStart),
            end: Math.min(sliceEnd, m.charEnd),
            isFocused:
              !!activeFocusedMatch &&
              activeFocusedMatch.paraIndex === m.paraIndex &&
              activeFocusedMatch.charStart === m.charStart,
          });
        }
      }
    }

    // Collect footnote markers [84], [1], [*] inside [sliceStart, sliceEnd]
    const footnoteSpans: { start: number; end: number; label: string }[] = [];
    const fnRegex = /\[(\d+(?:\.\d+)?|\*+)\]/g;
    const subText = fullText.slice(sliceStart, sliceEnd);
    let fm: RegExpExecArray | null;
    while ((fm = fnRegex.exec(subText)) !== null) {
      const absS = sliceStart + fm.index;
      const absE = absS + fm[0].length;
      footnoteSpans.push({ start: absS, end: absE, label: fm[1] });
    }

    const bounds = new Set<number>([sliceStart, sliceEnd]);
    for (const h of pHighlights) {
      bounds.add(Math.max(sliceStart, Math.min(sliceEnd, h.start_offset)));
      bounds.add(Math.max(sliceStart, Math.min(sliceEnd, h.end_offset)));
    }
    if (wordSpan) {
      bounds.add(Math.max(sliceStart, Math.min(sliceEnd, wordSpan.charStart)));
      bounds.add(Math.max(sliceStart, Math.min(sliceEnd, wordSpan.charEnd)));
    }
    for (const sm of sliceSearchSpans) {
      bounds.add(sm.start);
      bounds.add(sm.end);
    }
    for (const fn of footnoteSpans) {
      bounds.add(fn.start);
      bounds.add(fn.end);
    }

    const sorted = Array.from(bounds).sort((a, b) => a - b);
    const nodes: React.ReactNode[] = [];

    for (let i = 0; i < sorted.length - 1; i++) {
      const s = sorted[i];
      const e = sorted[i + 1];
      if (e <= s) continue;
      const piece = fullText.slice(s, e);

      // Check if this exact segment is a footnote badge [84]
      const fnMatch = footnoteSpans.find((fn) => fn.start === s && fn.end === e);
      if (fnMatch) {
        const fnBody =
          book?.footnotes?.[fnMatch.label] ||
          book?.footnotes?.[`${para_index}:${fnMatch.label}`] ||
          `Примечание [${fnMatch.label}] из текста книги «${book?.title || ''}».`;
        nodes.push(
          <span
            key={s}
            data-seg-start={s}
            role="button"
            tabIndex={0}
            title={`Открыть сноску [${fnMatch.label}]`}
            onClick={(ev) => {
              ev.stopPropagation();
              const rect = (ev.currentTarget as HTMLElement).getBoundingClientRect();
              setFootnotePopup({
                x: Math.max(170, Math.min(window.innerWidth - 190, rect.left + rect.width / 2)),
                y: rect.top,
                label: fnMatch.label,
                text: fnBody,
                paraIndex: para_index,
              });
            }}
            className="reader-footnote-marker inline-block text-[0.73em] -translate-y-[0.25em] leading-none px-1 py-0.5 mx-[1px] rounded bg-[#9ec0db]/18 hover:bg-[#9ec0db]/35 text-[#9ec0db] font-sans font-semibold cursor-pointer transition select-text"
          >
            {piece}
          </span>
        );
        continue;
      }

      const isSpoken = wordSpan && s >= wordSpan.charStart && e <= wordSpan.charEnd;
      const searchHit = sliceSearchSpans.find((sm) => s >= sm.start && e <= sm.end);
      const matchingHl = pHighlights.find((h) => s >= h.start_offset && e <= h.end_offset);

      let cls = '';
      if (isSpoken) {
        cls = 'reader-tts-word transition-colors duration-75';
      } else if (searchHit) {
        cls = searchHit.isFocused ? 'reader-search-hit reader-search-hit--current' : 'reader-search-hit';
      } else if (matchingHl) {
        cls = HIGHLIGHT_BG[matchingHl.color];
      }

      nodes.push(
        <span
          key={s}
          data-seg-start={s}
          onClick={
            matchingHl
              ? (ev) => {
                  ev.stopPropagation();
                  setLeftOpen(true);
                  setLeftTab('highlights');
                }
              : undefined
          }
          className={cls || undefined}
        >
          {appearance.jiffy ? renderJiffyText(piece, `${para_index}-${s}`) : piece}
        </span>
      );
    }

    return nodes;
  };

  // ---------- Play Audio Reflection in Sidebar ----------

  const togglePlayAudioNote = (note: AudioNote) => {
    if (playingNoteId === note.id) {
      noteAudioRef.current?.pause();
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
      setPlayingNoteId(null);
      return;
    }
    if (noteAudioRef.current) {
      noteAudioRef.current.pause();
    }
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

  const cycleNoteSpeed = (noteId: string) => {
    const order = [1, 1.25, 1.5, 2];
    const cur = noteSpeeds[noteId] || 1;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    setNoteSpeeds((prev) => ({ ...prev, [noteId]: next }));
    if (playingNoteId === noteId && noteAudioRef.current) {
      noteAudioRef.current.playbackRate = next;
    }
  };

  const handleRetranscribeNote = async (noteId: string) => {
    if (retranscribingId) return;
    setRetranscribingId(noteId);
    try {
      let wavBlob: Blob | undefined;
      const target = audioNotes.find((a) => a.id === noteId);
      if (target?.audio_url && target.audio_url.startsWith('/media/')) {
        try {
          const r = await fetch(target.audio_url);
          if (r.ok) {
            const rawBlob = await r.blob();
            const conv = await convertBlobToWav16k(rawBlob);
            wavBlob = conv.wavBlob;
          }
        } catch {}
      }
      const res = await api.retranscribeAudioNote(noteId, wavBlob);
      setAudioNotes((prev) => prev.map((a) => (a.id === noteId ? res.audio_note : a)));
      notify(`Расшифровка обновлена (${res.engine})`);
    } catch (err: any) {
      notify(`Расшифровка: ${err.message}`);
    } finally {
      setRetranscribingId(null);
    }
  };

  const fmtDuration = (sec: number) => {
    const total = Math.max(1, Math.round(sec));
    const m = Math.floor(total / 60);
    const s = total % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  const themeCanvas = `reader-canvas reader-canvas--${appearance.theme === 'light' ? 'global' : appearance.theme}`;

  if (loading || !book) {
    return (
      <div className="flex-1 flex items-center justify-center bg-[#101318] text-[#8a93a2] text-sm">
        Открываем книгу...
      </div>
    );
  }

  const chStart = activeChapterInfo.activeCh?.start_paragraph ?? 0;
  const chEnd = activeChapterInfo.activeCh?.end_paragraph ?? paragraphs.length - 1;
  const chTotalParas = Math.max(1, chEnd - chStart + 1);
  const activeParaInCh = Math.min(
    chTotalParas,
    Math.max(1, (ttsParaIndex ?? currentSpread?.startPara ?? 0) - chStart + 1)
  );

  const noteHighlightIds = new Set(audioNotes.map((a) => a.highlight_id).filter(Boolean));
  const topLevelChapters = chapters.filter((c) => c.level === 0);
  const activeChapterNoteKey = activeChapterInfo.activeCh?.id || '';
  const saveChapterNote = () => {
    if (!activeChapterNoteKey) return;
    const next = { ...chapterNotes, [activeChapterNoteKey]: chapterNoteDraft.trim() };
    setChapterNotes(next);
    try {
      localStorage.setItem(`lifeos-reader-chapter-notes-v1:${book.id}`, JSON.stringify(next));
      notify('Конспект главы сохранён на этом устройстве');
    } catch {
      notify('Не удалось сохранить конспект главы: хранилище браузера заполнено');
    }
  };
  const clearChapterNote = () => {
    if (!activeChapterNoteKey) return;
    const next = { ...chapterNotes };
    delete next[activeChapterNoteKey];
    setChapterNotes(next);
    setChapterNoteDraft('');
    try { localStorage.setItem(`lifeos-reader-chapter-notes-v1:${book.id}`, JSON.stringify(next)); } catch {}
    notify('Конспект главы удалён');
  };

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden bg-[#101318] select-none">
      {/* Top Reader Toolbar */}
      <div className="relative z-50 px-4 py-2.5 bg-[#12161d] border-b border-white/[0.07] flex flex-wrap items-center justify-between gap-2">
        {/* Left toolbar group */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => {
              stopTTS();
              onBackToLibrary();
            }}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] border border-white/[0.08] text-xs font-medium text-[#e6e9ef] transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Библиотека
          </button>

          <button
            type="button"
            onClick={() => setLeftOpen((open) => !open)}
            aria-expanded={leftOpen}
            aria-controls="reader-book-sidebar"
            title={leftOpen ? 'Скрыть панель книги' : 'Показать оглавление и заметки'}
            className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2 py-1.5 transition ${
              leftOpen
                ? 'bg-[#202733] border-white/15 text-white'
                : 'bg-[#191e27] border-white/[0.08] text-[#cfd6e2] hover:text-white'
            }`}
          >
            {leftOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
            <span className="hidden sm:inline text-[11px] font-medium">{leftOpen ? 'Скрыть панель' : 'Оглавление'}</span>
          </button>

          <button
            onClick={() => setShowCardsScreen(!showCardsScreen)}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition ${
              showCardsScreen
                ? 'bg-[#9ec0db] text-[#0e131a] border-[#9ec0db] font-semibold'
                : 'bg-[#191e27] hover:bg-[#222834] border-white/[0.08] text-[#e6e9ef]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Карточки
          </button>

          {!showCardsScreen && (
            <button
              type="button"
              onClick={() => {
                const paraIndex = ttsParaIndex ?? currentSpread?.startPara ?? book.current_paragraph ?? 0;
                const chapterTitle = activeChapterInfo.activeCh?.title;
                const dueAt = new Date(Date.now() + 30 * 60_000);
                addPlannerTask({
                  title: `Читать: ${book.title}`,
                  notes: chapterTitle ? `Продолжить с главы «${chapterTitle}».` : 'Продолжить чтение с сохранённого места.',
                  area: 'reading',
                  minutes: 15,
                  dateKey: localDayKey(dueAt),
                  time: `${String(dueAt.getHours()).padStart(2, '0')}:${String(dueAt.getMinutes()).padStart(2, '0')}`,
                  sourceRef: makeReaderRef(book.id, paraIndex),
                  sourceLabel: chapterTitle ? `${book.title} · ${chapterTitle}` : `Книга: ${book.title}`,
                });
                notify('Отрезок чтения добавлен в план');
              }}
              title="Добавить следующий отрезок чтения в план"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 border border-sky-200 text-xs font-semibold text-sky-800 transition"
            >
              <ListTodo className="w-3.5 h-3.5" /> В план
            </button>
          )}

          {/* Page jumper < 205 / 434 > (pixel-exact page count!) */}
          {!showCardsScreen && spreads.length > 0 && (
            <div className="flex items-center gap-1 ml-1">
              <button
                disabled={pageIndex <= 0}
                onClick={() => goToSpread(pageIndex - 1)}
                className="p-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] disabled:opacity-35 border border-white/[0.08] text-[#cfd6e2]"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const num = parseInt(pageInput, 10);
                  if (!isNaN(num)) {
                    goToSpread(num - 1);
                  }
                }}
                className="flex items-center gap-1 text-xs text-[#8a93a2]"
              >
                <input
                  type="text"
                  value={pageInput}
                  onChange={(e) => setPageInput(e.target.value)}
                  className="w-11 text-center py-1 rounded-lg bg-[#191e27] border border-white/[0.08] text-white font-medium focus:outline-none focus:border-[#9ec0db]"
                />
                <span>/ {spreads.length}</span>
              </form>
              <button
                disabled={pageIndex >= spreads.length - 1}
                onClick={() => goToSpread(pageIndex + 1)}
                className="p-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] disabled:opacity-35 border border-white/[0.08] text-[#cfd6e2]"
              >
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {!showCardsScreen && (
            <>
              <span className="hidden xl:inline text-xs text-[#8a93a2] ml-2">
                {activeChapterInfo.topIdx}/{activeChapterInfo.topTotal} ·{' '}
                {activeChapterInfo.minsLeftBook} мин. чтения · {activeChapterInfo.pagesLeftCh} стр.
                до конца главы
              </span>

              <button
                onClick={handlePrepareChapter}
                disabled={preparingChapter}
                title="Предварительно озвучить и закешировать все абзацы текущей главы через Edge TTS"
                className="hidden lg:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] border border-white/[0.08] text-xs text-[#cfd6e2] transition"
              >
                {preparingChapter ? 'Подготовка...' : 'Подготовить главу'} ·{' '}
                {chapterCacheStat.ready}/{chapterCacheStat.total}
              </button>
            </>
          )}
        </div>

        {/* Right toolbar group */}
        <div className="flex items-center gap-1.5 relative">
          {/* 🔍 In-Book Full-Text Search Popover */}
          {!showCardsScreen && (
            <div className="relative">
              <button
                onClick={() => {
                  const next = !showSearchPopover;
                  setShowSearchPopover(next);
                  setShowAaPopover(false);
                  setShowTTSPopover(false);
                  setShowMoreMenu(false);
                  if (next) setTimeout(() => searchInputRef.current?.focus(), 40);
                }}
                title="Поиск по тексту книги (Ctrl+F)"
                className={`p-1.5 rounded-lg border transition ${
                  showSearchPopover || bookSearchQuery.trim().length >= 2
                    ? 'bg-[#222a38] border-[#9ec0db]/50 text-[#9ec0db]'
                    : 'bg-[#191e27] hover:bg-[#222834] border-white/[0.08] text-[#e6e9ef]'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
              </button>

              {showSearchPopover && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-[#1a1f29] border border-white/15 rounded-2xl p-3.5 shadow-2xl z-40 space-y-2.5 text-xs text-[#e6e9ef]">
                  <div className="flex items-center gap-1.5">
                    <div className="relative flex-1">
                      <Search className="w-3.5 h-3.5 text-[#7e8796] absolute left-2.5 top-1/2 -translate-y-1/2" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={bookSearchQuery}
                        onChange={(e) => setBookSearchQuery(e.target.value)}
                        onKeyDown={(ev) => {
                          if (ev.key === 'Enter') {
                            ev.preventDefault();
                            stepSearchMatch(ev.shiftKey ? -1 : 1);
                          } else if (ev.key === 'Escape') {
                            setShowSearchPopover(false);
                          }
                        }}
                        placeholder="Поиск по тексту книги..."
                        className="w-full bg-[#11151d] border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder-[#6d7685] focus:outline-none focus:border-[#9ec0db]"
                      />
                    </div>
                    <button
                      disabled={!bookSearchMatches.length}
                      onClick={() => stepSearchMatch(-1)}
                      title="Предыдущее совпадение (Shift+Enter)"
                      className="p-1.5 rounded-lg bg-[#12161e] hover:bg-white/10 disabled:opacity-35 border border-white/10"
                    >
                      <ChevronUp className="w-3.5 h-3.5" />
                    </button>
                    <button
                      disabled={!bookSearchMatches.length}
                      onClick={() => stepSearchMatch(1)}
                      title="Следующее совпадение (Enter)"
                      className="p-1.5 rounded-lg bg-[#12161e] hover:bg-white/10 disabled:opacity-35 border border-white/10"
                    >
                      <ChevronDown className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={() => {
                        setBookSearchQuery('');
                        setShowSearchPopover(false);
                      }}
                      title="Закрыть поиск"
                      className="p-1.5 rounded-lg hover:bg-white/10 text-[#8a93a2]"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  {bookSearchQuery.trim().length >= 2 && (
                    <>
                      <div className="flex items-center justify-between text-[11px] text-[#8a93a2] px-0.5">
                        <span>
                          {bookSearchMatches.length > 0
                            ? `Совпадение ${activeMatchIdx + 1} из ${bookSearchMatches.length}`
                            : 'Ничего не найдено'}
                        </span>
                        {bookSearchMatches.length > 0 && (
                          <button
                            onClick={() => setBookSearchQuery('')}
                            className="text-[#9ec0db] hover:underline"
                          >
                            Сбросить
                          </button>
                        )}
                      </div>

                      {bookSearchMatches.length > 0 && (
                        <div className="max-h-64 overflow-y-auto space-y-1.5 pr-0.5">
                          {bookSearchMatches.slice(0, 80).map((m, idx) => {
                            const pgNum =
                              findSpreadForPosition(
                                spreads,
                                paraToFirstPage,
                                m.paraIndex,
                                m.charStart
                              ) + 1;
                            const isCur = idx === activeMatchIdx;
                            return (
                              <button
                                key={`${m.paraIndex}-${m.charStart}`}
                                onClick={() => {
                                  setActiveMatchIdx(idx);
                                  jumpToPosition(m.paraIndex, m.charStart, false);
                                }}
                                className={`w-full text-left p-2.5 rounded-xl border transition ${
                                  isCur
                                    ? 'bg-[#232b3a] border-[#9ec0db]/50 text-white'
                                    : 'bg-[#131720] hover:bg-[#191f2b] border-white/[0.06] text-[#cfd6e2]'
                                }`}
                              >
                                <div className="flex items-center justify-between gap-2 text-[10.5px] text-[#8a93a2] mb-1">
                                  <span className="truncate">{m.chapterTitle || 'Текст книги'}</span>
                                  <span className="shrink-0 font-mono text-[#9ec0db]">
                                    Стр. {pgNum}
                                  </span>
                                </div>
                                <div className="text-[11.5px] leading-snug line-clamp-2">
                                  <span className="text-[#9aa3b2]">{m.snippetBefore}</span>
                                  <span className="bg-amber-300/30 text-amber-200 font-semibold px-0.5 rounded">
                                    {m.snippetMatch}
                                  </span>
                                  <span className="text-[#9aa3b2]">{m.snippetAfter}</span>
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Aa Typography Popover */}
          <div className="relative">
            <button
              onClick={() => {
                setShowAaPopover(!showAaPopover);
                setShowTTSPopover(false);
                setShowSearchPopover(false);
                setShowMoreMenu(false);
              }}
              className="px-2.5 py-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] border border-white/[0.08] text-xs font-semibold text-[#e6e9ef]"
            >
              Aa
            </button>
            {showAaPopover && (
              <div className="absolute left-0 mt-2 w-72 bg-[#1a1f29] border border-white/10 rounded-2xl p-4 shadow-2xl z-40 space-y-4 text-xs text-[#e6e9ef]">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">Вид страницы и шрифт</span>
                  <button onClick={() => setShowAaPopover(false)}>
                    <X className="w-3.5 h-3.5 text-[#8a93a2]" />
                  </button>
                </div>

                <div>
                  <div className="text-[#8a93a2] mb-1.5">Страница</div>
                  <div className="grid grid-cols-2 gap-1.5">
                    {[
                      { id: 'global', label: 'Тема приложения' },
                      { id: 'sepia', label: 'Тёплая бумага' },
                      { id: 'graphite', label: 'Графит' },
                      { id: 'oled', label: 'Чёрная' },
                    ].map((t) => (
                      <button
                        key={t.id}
                        onClick={() => setAppearance((a) => ({ ...a, theme: t.id as ReaderAppearance['theme'] }))}
                        className={`py-2 rounded-lg border text-[11px] font-semibold transition ${
                          appearance.theme === t.id || (t.id === 'global' && appearance.theme === 'light')
                            ? 'bg-[#262f3f] border-[#9ec0db]/60 text-white'
                            : 'bg-[#12161d] border-white/10 text-[#9aa3b2] hover:bg-white/5'
                        }`}
                      >
                        {t.label}
                      </button>
                    ))}
                  </div>
                </div>

                <button
                  type="button"
                  aria-pressed={appearance.jiffy}
                  onClick={() => setAppearance((a) => ({ ...a, jiffy: !a.jiffy }))}
                  className={`w-full flex items-center justify-between gap-3 rounded-xl border px-3 py-2.5 text-left transition ${appearance.jiffy ? 'bg-[#262f3f] border-[#9ec0db]/50 text-white' : 'bg-[#12161d] border-white/10 text-[#cfd6e2]'}`}
                >
                  <span>
                    <span className="block text-[11px] font-semibold">Акцентирование слов · Jiffy</span>
                    <span className="block text-[10px] text-[#8a93a2] mt-0.5">Усиливает начало слов для фокуса</span>
                  </span>
                  <span className="text-[10px] font-bold">{appearance.jiffy ? 'Вкл' : 'Выкл'}</span>
                </button>

                <div>
                  <div className="text-[#8a93a2] mb-1.5">Гарнитура</div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { id: 'serif', label: 'Антиква' },
                      { id: 'sans', label: 'Гротеск' },
                      { id: 'mono', label: 'Моно' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setAppearance((a) => ({ ...a, fontFamily: f.id as any }))}
                        className={`py-1.5 rounded-lg border text-[11px] ${
                          appearance.fontFamily === f.id
                            ? 'bg-[#262f3f] border-[#9ec0db]/60 text-white'
                            : 'bg-[#12161d] border-white/10 text-[#9aa3b2]'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#8a93a2]">Размер шрифта: {appearance.fontSize}px</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        setAppearance((a) => ({ ...a, fontSize: Math.max(14, a.fontSize - 1) }))
                      }
                      className="w-7 h-7 rounded-lg bg-[#12161d] border border-white/10 hover:bg-white/10"
                    >
                      −
                    </button>
                    <button
                      onClick={() =>
                        setAppearance((a) => ({ ...a, fontSize: Math.min(28, a.fontSize + 1) }))
                      }
                      className="w-7 h-7 rounded-lg bg-[#12161d] border border-white/10 hover:bg-white/10"
                    >
                      +
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-[#8a93a2]">Интервал: {appearance.lineHeight.toFixed(2)}</span>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() =>
                        setAppearance((a) => ({
                          ...a,
                          lineHeight: Math.max(1.35, +(a.lineHeight - 0.08).toFixed(2)),
                        }))
                      }
                      className="w-7 h-7 rounded-lg bg-[#12161d] border border-white/10 hover:bg-white/10"
                    >
                      −
                    </button>
                    <button
                      onClick={() =>
                        setAppearance((a) => ({
                          ...a,
                          lineHeight: Math.min(2.1, +(a.lineHeight + 0.08).toFixed(2)),
                        }))
                      }
                      className="w-7 h-7 rounded-lg bg-[#12161d] border border-white/10 hover:bg-white/10"
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 1 / 2 Columns Toggle */}
          {!isMobileViewport && (
            <button
              onClick={() =>
                setAppearance((a) => ({ ...a, columns: a.columns === 2 ? 1 : 2 }))
              }
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] border border-white/[0.08] text-xs text-[#e6e9ef]"
            >
              <Columns className="w-3.5 h-3.5" />
              {appearance.columns === 2 ? 'Одна колонка' : 'Две колонки'}
            </button>
          )}

          {/* Quick Audio Reflection Mic button */}
          <button
            onClick={() =>
              setRecorderTarget({
                open: true,
                highlight: null,
                paraIndex: ttsParaIndex ?? currentSpread?.startPara ?? 0,
              })
            }
            title="Записать голосовое размышление (R)"
            className="p-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] border border-white/[0.08] text-[#e6e9ef]"
          >
            <Mic className="w-3.5 h-3.5" />
          </button>

          {/* ♫ Озвучка Popover */}
          <div className="relative">
            <button
              onClick={() => {
                setShowTTSPopover(!showTTSPopover);
                setShowAaPopover(false);
                setShowSearchPopover(false);
                setShowMoreMenu(false);
              }}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-medium transition ${
                showTTSPopover || ttsPlaying
                  ? 'bg-[#222a38] border-[#9ec0db]/40 text-white'
                  : 'bg-[#191e27] hover:bg-[#222834] border-white/[0.08] text-[#e6e9ef]'
              }`}
            >
              <Music className="w-3.5 h-3.5" />
              Озвучка
            </button>

            {showTTSPopover && (
              <div className="absolute right-0 mt-2 w-72 bg-[#1c212b] border border-white/10 rounded-2xl p-4 shadow-2xl z-40 space-y-3.5 text-xs text-[#e6e9ef]">
                <div className="flex items-center justify-between gap-1 pb-2 border-b border-white/[0.07]">
                  <div className="flex items-center gap-1">
                    <button
                      onClick={() =>
                        playParagraphTTS(
                          Math.max(0, (ttsParaIndex ?? currentSpread?.startPara ?? 0) - 1)
                        )
                      }
                      className="p-1.5 rounded-lg hover:bg-white/10 text-[#cfd6e2]"
                      title="Предыдущий абзац"
                    >
                      <SkipBack className="w-3.5 h-3.5" />
                    </button>
                    <button
                      onClick={togglePlayPauseTTS}
                      className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white"
                      title="Старт / Пауза"
                    >
                      {ttsPlaying ? (
                        <Pause className="w-3.5 h-3.5" />
                      ) : (
                        <Play className="w-3.5 h-3.5" />
                      )}
                    </button>
                    <button
                      onClick={() =>
                        playParagraphTTS(
                          Math.min(
                            paragraphs.length - 1,
                            (ttsParaIndex ?? currentSpread?.startPara ?? 0) + 1
                          )
                        )
                      }
                      className="p-1.5 rounded-lg hover:bg-white/10 text-[#cfd6e2]"
                      title="Следующий абзац"
                    >
                      <SkipForward className="w-3.5 h-3.5" />
                    </button>
                  </div>

                  <button
                    onClick={highlightActiveParagraph}
                    className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#262e3d] hover:bg-[#313b4e] text-[#e6e9ef] font-medium"
                  >
                    <Sparkles className="w-3 h-3 text-[#9ec0db]" />
                    Выделить
                  </button>

                  <button
                    onClick={() => setShowTTSPopover(false)}
                    className="p-1 rounded-lg hover:bg-white/10 text-[#8a93a2]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[#9aa3b2]">Скорость</span>
                    <span className="font-semibold text-white">{ttsSpeed}x</span>
                  </div>
                  <input
                    type="range"
                    min="0.75"
                    max="2.25"
                    step="0.15"
                    value={ttsSpeed}
                    onChange={(e) => setTtsSpeed(parseFloat(e.target.value))}
                    className="w-full accent-[#9ec0db] cursor-pointer"
                  />
                </div>

                <div>
                  <div className="text-[#9aa3b2] mb-1">Движок</div>
                  <select
                    value={ttsEngine}
                    onChange={(e) => setTtsEngine(e.target.value as 'edge' | 'browser')}
                    className="w-full bg-[#13171f] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none"
                  >
                    <option value="edge">Edge · онлайн</option>
                    <option value="browser">Браузер · локально</option>
                  </select>
                </div>

                <div>
                  <div className="text-[#9aa3b2] mb-1">Голос</div>
                  <select
                    value={ttsVoice}
                    onChange={(e) => {
                      const nextV = e.target.value;
                      setTtsVoice(nextV);
                      if (ttsPlaying && ttsParaIndex !== null) {
                        setTimeout(() => playParagraphTTS(ttsParaIndex), 50);
                      }
                    }}
                    className="w-full bg-[#13171f] border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none"
                  >
                    {voices.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="pt-1 text-[11px] text-[#8a93a2] flex items-center justify-between">
                  <span>
                    Абзац {activeParaInCh} / {chTotalParas} · H — выделить
                  </span>
                  {ttsLoading && <span className="text-[#9ec0db] animate-pulse">синтез...</span>}
                </div>
              </div>
            )}
          </div>

          {/* Direct Play/Pause button */}
          <button
            onClick={togglePlayPauseTTS}
            title="Запустить / остановить озвучку (Пробел)"
            className={`p-1.5 rounded-lg border transition ${
              ttsPlaying
                ? 'bg-[#9ec0db] text-[#0e131a] border-[#9ec0db]'
                : 'bg-[#191e27] hover:bg-[#222834] border-white/[0.08] text-[#e6e9ef]'
            }`}
          >
            {ttsPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
          </button>

          {/* Fullscreen */}
          <button
            onClick={() => {
              if (!document.fullscreenElement) {
                document.documentElement.requestFullscreen().catch(() => {});
              } else {
                document.exitFullscreen().catch(() => {});
              }
            }}
            title="На весь экран"
            className="p-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] border border-white/[0.08] text-[#e6e9ef]"
          >
            <Maximize className="w-3.5 h-3.5" />
          </button>

          {/* More menu */}
          <div className="relative">
            <button
              onClick={() => setShowMoreMenu(!showMoreMenu)}
              className="p-1.5 rounded-lg bg-[#191e27] hover:bg-[#222834] border border-white/[0.08] text-[#e6e9ef]"
            >
              <MoreHorizontal className="w-3.5 h-3.5" />
            </button>
            {showMoreMenu && (
              <div
                onMouseLeave={() => setShowMoreMenu(false)}
                className="absolute right-0 mt-2 w-64 bg-[#1c212b] border border-white/10 rounded-xl shadow-2xl py-2 z-40 text-xs text-[#e6e9ef]"
              >
                <button
                  onClick={() => {
                    setShowMoreMenu(false);
                    api.downloadBookMarkdown(book.id, book.title);
                  }}
                  className="w-full text-left px-3.5 py-2 hover:bg-white/5 flex items-center gap-2"
                >
                  <Download className="w-3.5 h-3.5 text-[#9ec0db]" />
                  Экспорт цитат и заметок (.md)
                </button>
                <button
                  onClick={() => {
                    setShowMoreMenu(false);
                    setShowSearchPopover(true);
                    setTimeout(() => searchInputRef.current?.focus(), 40);
                  }}
                  className="w-full text-left px-3.5 py-2 hover:bg-white/5 flex items-center gap-2"
                >
                  <Search className="w-3.5 h-3.5 text-[#9ec0db]" />
                  Поиск по тексту книги (Ctrl+F)
                </button>
                <div className="my-1.5 border-t border-white/[0.07]" />
                <div className="px-3.5 py-1.5 text-[11px] text-[#8a93a2] space-y-1">
                  <div className="font-medium text-[#cfd6e2] mb-1">Горячие клавиши:</div>
                  <div>← / → / колесо — Листать страницы</div>
                  <div>Ctrl+F — Поиск внутри книги</div>
                  <div>Пробел — Озвучка старт / пауза</div>
                  <div>H — Выделить текущий абзац</div>
                  <div>R — Записать аудиомысль</div>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Reader Body */}
      {showCardsScreen ? (
        <CardsView
          cards={cards}
          bookTitle={book.title}
          bookSubtitle={book.subtitle}
          onBackToText={() => setShowCardsScreen(false)}
          onCreateCard={async (payload) => {
            const res = await api.createCard(book.id, payload);
            setCards((prev) => [res.card, ...prev]);
            notify('Карточка с уникальной ИИ-иллюстрацией создана');
          }}
          onUpdateCard={async (id, patch) => {
            const res = await api.updateCard(id, patch);
            setCards((prev) => prev.map((c) => (c.id === id ? res.card : c)));
          }}
          onRegenerateCardArt={async (id) => {
            const res = await api.regenerateCardArt(id);
            setCards((prev) => prev.map((c) => (c.id === id ? res.card : c)));
            notify('Нарисована новая ИИ-иллюстрация');
          }}
          onDeleteCard={async (id) => {
            await api.deleteCard(id);
            setCards((prev) => prev.filter((c) => c.id !== id));
          }}
          onJumpToCardSource={(card) => {
            if (card.para_index !== null) jumpToPosition(card.para_index, 0);
          }}
        />
      ) : (
        <div className="flex-1 flex min-h-0 overflow-hidden relative">
          {leftOpen && isMobileViewport && (
            <button
              type="button"
              aria-label="Закрыть панель книги"
              onClick={() => setLeftOpen(false)}
              className="reader-left-overlay"
            />
          )}

          {/* Collapsible book panel: hidden on entry; its width animates instead of jumping. */}
          <aside
            id="reader-book-sidebar"
            ref={leftSidebarRef}
            aria-hidden={!leftOpen}
            className={`reader-left-sidebar ${isMobileViewport ? 'is-mobile' : ''} ${leftOpen ? 'is-open' : 'is-closed'}`}
          >
            <div className="reader-left-sidebar-content">
              <div className="p-2.5 border-b border-white/[0.06] flex items-center gap-1">
                {[
                  { id: 'highlights', label: 'Выделения' },
                  { id: 'toc', label: 'Оглавление' },
                  { id: 'reflections', label: 'Размышления' },
                ].map((tb) => {
                  const active = leftTab === tb.id;
                  return (
                    <button
                      key={tb.id}
                      onClick={() => setLeftTab(tb.id as LeftTab)}
                      className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-medium transition truncate ${
                        active
                          ? 'bg-[#252d3b] text-white'
                          : 'text-[#8a93a2] hover:text-[#cfd6e2] hover:bg-white/[0.04]'
                      }`}
                    >
                      {tb.label}
                    </button>
                  );
                })}
              </div>

              <div className="px-3 py-2 border-b border-white/[0.05]">
                <div className="h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
                  <div
                    style={{ width: `${book.progress_pct}%` }}
                    className="h-full bg-[#7f8b9c] rounded-full transition-all"
                  />
                </div>
              </div>

              {/* Tab 1: Выделения */}
              {leftTab === 'highlights' && (
                <>
                  <div className="px-3.5 py-2 flex items-center justify-between text-[11px] uppercase tracking-wider text-[#7e8796]">
                    <span>Выделения</span>
                    <span>{highlights.length}</span>
                  </div>

                  <div className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-2.5">
                    {highlights
                      .filter((h) => hlColorFilter === 'all' || h.color === hlColorFilter)
                      .map((hl) => (
                        <div
                          key={hl.id}
                          onClick={() => jumpToPosition(hl.para_index, hl.start_offset)}
                          className="cursor-pointer bg-[#181c24] hover:bg-[#1d222c] border border-white/[0.07] rounded-xl p-3 space-y-2 transition relative"
                        >
                          <div className="flex items-center justify-between text-[11px] text-[#8a93a2]">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="w-4 h-4 rounded bg-white/[0.06] border border-white/10 inline-flex items-center justify-center text-[10px] font-semibold text-[#cfd6e2]">
                                A
                              </span>
                              <span className="font-mono text-[#7e8796]">#{hl.id}</span>
                              {hl.client_code && (
                                <span className="px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-300 text-[10px] font-medium">
                                  {hl.client_code}
                                </span>
                              )}
                            </div>

                            <div
                              className="flex items-center gap-1.5"
                              onClick={(e) => e.stopPropagation()}
                            >
                              {noteHighlightIds.has(hl.id) && (
                                <button
                                  onClick={() => setLeftTab('reflections')}
                                  title="Открыть аудиоразмышление"
                                  className="text-[#cfd6e2] hover:text-white"
                                >
                                  ♫
                                </button>
                              )}
                              <button
                                onClick={() => setHlMenuId(hlMenuId === hl.id ? null : hl.id)}
                                className="p-0.5 rounded hover:bg-white/10 text-[#9aa3b2]"
                              >
                                <MoreHorizontal className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {hlMenuId === hl.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              onMouseLeave={() => setHlMenuId(null)}
                              className="absolute right-2 top-8 w-52 bg-[#202632] border border-white/15 rounded-xl shadow-2xl py-1.5 z-30 text-xs text-[#e6e9ef]"
                            >
                              <button
                                onClick={() => {
                                  setHlMenuId(null);
                                  setRecorderTarget({
                                    open: true,
                                    highlight: hl,
                                    paraIndex: hl.para_index,
                                  });
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-white/5"
                              >
                                🎙 Записать аудиозаметку
                              </button>
                              <button
                                onClick={async () => {
                                  setHlMenuId(null);
                                  notify('Рисуем ИИ-иллюстрацию для карточки...');
                                  const res = await api.createCard(book.id, {
                                    highlight_id: hl.id,
                                    para_index: hl.para_index,
                                    text: hl.selected_text,
                                    back_note: hl.note,
                                    style: 'poster',
                                    generate_ai_art: true,
                                  });
                                  setCards((prev) => [res.card, ...prev]);
                                  notify('Создана карточка с уникальной ИИ-иллюстрацией');
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-white/5"
                              >
                                ✨ Сделать ИИ-карточкой
                              </button>
                              <button
                                onClick={() => {
                                  setHlMenuId(null);
                                  setKnowledgeSaveHighlight(hl);
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-white/5"
                              >
                                ↗ Связать с темой в базе знаний
                              </button>
                              <button
                                onClick={() => addHighlightToPlan(hl)}
                                className="w-full text-left px-3 py-1.5 hover:bg-white/5"
                              >
                                ◷ Добавить возвращение в план
                              </button>
                              <button
                                onClick={() => {
                                  setHlMenuId(null);
                                  setClientDraftId(hl.id);
                                  setClientDraft(hl.client_code || '');
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-white/5"
                              >
                                🏷 Привязать код клиента
                              </button>
                              <button
                                onClick={async () => {
                                  setHlMenuId(null);
                                  await api.deleteHighlight(hl.id);
                                  setHighlights((prev) => prev.filter((x) => x.id !== hl.id));
                                }}
                                className="w-full text-left px-3 py-1.5 hover:bg-red-500/10 text-red-400"
                              >
                                Удалить выделение
                              </button>
                            </div>
                          )}

                          <div
                            className={`border-l-[3px] ${HIGHLIGHT_BAR[hl.color]} pl-2.5 text-xs leading-relaxed text-[#dfe4ee] line-clamp-3`}
                          >
                            {hl.selected_text}
                          </div>

                          {clientDraftId === hl.id && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              className="flex items-center gap-1.5 pt-1"
                            >
                              <input
                                autoFocus
                                type="text"
                                value={clientDraft}
                                onChange={(e) => setClientDraft(e.target.value)}
                                placeholder="Код клиента (напр. К-14)"
                                className="flex-1 bg-[#11141a] border border-white/15 rounded-lg px-2 py-1 text-xs text-white"
                              />
                              <button
                                onClick={async () => {
                                  const res = await api.updateHighlight(hl.id, {
                                    client_code: clientDraft.trim(),
                                  });
                                  setHighlights((prev) =>
                                    prev.map((x) => (x.id === hl.id ? res.highlight : x))
                                  );
                                  setClientDraftId(null);
                                }}
                                className="px-2 py-1 rounded-lg bg-[#9ec0db] text-[#0e131a] text-[11px] font-semibold"
                              >
                                ОК
                              </button>
                            </div>
                          )}

                          <div onClick={(e) => e.stopPropagation()}>
                            {editingCommentId === hl.id ? (
                              <input
                                autoFocus
                                type="text"
                                value={commentDraft}
                                onChange={(e) => setCommentDraft(e.target.value)}
                                onBlur={async () => {
                                  const res = await api.updateHighlight(hl.id, {
                                    note: commentDraft.trim(),
                                  });
                                  setHighlights((prev) =>
                                    prev.map((x) => (x.id === hl.id ? res.highlight : x))
                                  );
                                  setEditingCommentId(null);
                                }}
                                onKeyDown={(ev) => {
                                  if (ev.key === 'Enter') {
                                    (ev.target as HTMLInputElement).blur();
                                  }
                                }}
                                placeholder="Напишите комментарий и нажмите Enter..."
                                className="w-full bg-[#11141a] border border-[#9ec0db]/50 rounded-lg px-2 py-1 text-xs text-white focus:outline-none"
                              />
                            ) : (
                              <div
                                onClick={() => {
                                  setEditingCommentId(hl.id);
                                  setCommentDraft(hl.note || '');
                                }}
                                className={`text-xs ${
                                  hl.note ? 'text-[#cfd6e2]' : 'text-[#6d7685] hover:text-[#9aa3b2]'
                                }`}
                              >
                                {hl.note || 'Добавить комментарий...'}
                              </div>
                            )}
                          </div>
                        </div>
                      ))}
                  </div>

                  <div className="p-2.5 border-t border-white/[0.07] bg-[#12161d] flex items-center gap-2">
                    <button
                      onClick={() => setHlColorFilter('all')}
                      className={`px-3 py-1 rounded-full text-xs border transition ${
                        hlColorFilter === 'all'
                          ? 'border-white/50 bg-white/10 text-white font-medium'
                          : 'border-white/15 text-[#9aa3b2]'
                      }`}
                    >
                      Все
                    </button>
                    {COLOR_DOTS.map((d) => (
                      <button
                        key={d.color}
                        onClick={() =>
                          setHlColorFilter(hlColorFilter === d.color ? 'all' : d.color)
                        }
                        style={{ backgroundColor: d.hex }}
                        className={`w-5 h-5 rounded-[5px] transition ${
                          hlColorFilter === d.color
                            ? 'ring-2 ring-white scale-110'
                            : 'opacity-85 hover:opacity-100'
                        }`}
                        title={d.label}
                      />
                    ))}
                  </div>
                </>
              )}

              {/* Tab 2: Оглавление */}
              {leftTab === 'toc' && (
                <div className="flex-1 overflow-y-auto p-3 space-y-3 text-xs">
                  {activeChapterInfo.activeCh && (
                    <section className="lifeos-reader-note-panel rounded-xl border p-3">
                      <div className="mb-2 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="lifeos-reader-note-label text-[10px] font-bold uppercase tracking-[.14em]">Конспект текущей главы</div>
                          <div className="lifeos-reader-note-title mt-1 line-clamp-2 text-xs font-semibold">{activeChapterInfo.activeCh.title}</div>
                        </div>
                        <span className="lifeos-reader-note-status shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-semibold">{chapterNotes[activeChapterNoteKey]?.trim() ? 'Есть заметка' : 'Пусто'}</span>
                      </div>
                      <textarea
                        value={chapterNoteDraft}
                        onChange={(event) => setChapterNoteDraft(event.target.value)}
                        rows={5}
                        placeholder="Ключевые мысли, вопросы и выводы по этой главе…"
                        aria-label={`Конспект главы: ${activeChapterInfo.activeCh.title}`}
                        className="lifeos-reader-note-input w-full resize-y rounded-lg border px-2.5 py-2 text-xs leading-relaxed focus:outline-none"
                      />
                      <div className="mt-2 flex items-center justify-between gap-2">
                        <span className="lifeos-reader-note-caption text-[10px]">Сохраняется в этом браузере</span>
                        <div className="flex items-center gap-1.5">
                          {chapterNotes[activeChapterNoteKey]?.trim() && <button type="button" onClick={clearChapterNote} className="lifeos-reader-note-clear rounded-lg px-2 py-1 text-[10px] font-medium hover:bg-black/5">Очистить</button>}
                          <button type="button" onClick={saveChapterNote} disabled={chapterNoteDraft.trim() === (chapterNotes[activeChapterNoteKey] || '').trim()} className="lifeos-reader-note-save rounded-lg border border-transparent px-3 py-1.5 text-[11px] font-bold transition disabled:cursor-not-allowed">Сохранить</button>
                        </div>
                      </div>
                    </section>
                  )}
                  <div className="space-y-1">
                  {topLevelChapters.map((ch) => {
                    const subs = chapters.filter((s) => s.parent_id === ch.id);
                    const hasChapterNote = !!chapterNotes[ch.id]?.trim() || subs.some((sub) => !!chapterNotes[sub.id]?.trim());
                    const isActiveCh = activeChapterInfo.activeCh?.id === ch.id;
                    const isSubExpanded = !!expandedChapterSubs[ch.id];

                    return (
                      <div key={ch.id} className="space-y-0.5">
                        <button
                          onClick={() => jumpToPosition(ch.start_paragraph, 0, false)}
                          className={`w-full text-left px-2.5 py-2 rounded-lg leading-snug transition flex items-start gap-2 ${
                            isActiveCh
                              ? 'bg-white/[0.07] text-white font-semibold'
                              : 'text-[#b5becd] hover:text-white hover:bg-white/[0.04]'
                          }`}
                        >
                          <span className="opacity-50 mt-0.5">•</span>
                          <span className="min-w-0 flex-1">{ch.title}</span>
                          {hasChapterNote && <span title="Есть конспект главы" className="shrink-0 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[9px] text-emerald-300">✎</span>}
                        </button>

                        {subs.length > 0 && (
                          <div className="pl-3">
                            <button
                              onClick={() =>
                                setExpandedChapterSubs((prev) => ({
                                  ...prev,
                                  [ch.id]: !prev[ch.id],
                                }))
                              }
                              className="px-2 py-1 text-[11px] text-[#7e8796] hover:text-[#cfd6e2] flex items-center gap-1"
                            >
                              <span>{isSubExpanded ? '▾' : '▸'}</span>
                              <span>Подразделы · {subs.length}</span>
                            </button>

                            {isSubExpanded && (
                              <div className="pl-2 space-y-0.5 border-l border-white/[0.06] ml-2 my-1">
                                {subs.map((sub) => {
                                  const subActive = activeChapterInfo.activeCh?.id === sub.id;
                                  return (
                                    <button
                                      key={sub.id}
                                      onClick={() => jumpToPosition(sub.start_paragraph, 0, false)}
                                      className={`w-full text-left px-2.5 py-1.5 rounded-lg leading-snug transition flex items-start gap-1.5 ${
                                        subActive
                                          ? 'text-white font-semibold bg-white/[0.06]'
                                          : 'text-[#9aa3b2] hover:text-white'
                                      }`}
                                    >
                                      <span className="opacity-50">•</span>
                                      <span className="min-w-0 flex-1">{sub.title}</span>
                                      {chapterNotes[sub.id]?.trim() && <span title="Есть конспект подраздела" className="shrink-0 text-[9px] text-emerald-300">✎</span>}
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  </div>
                </div>
              )}

              {/* Tab 3: Размышления (Audio Notes + Local Whisper Re-transcription) */}
              {leftTab === 'reflections' && (
                <div className="flex-1 overflow-y-auto p-2.5 space-y-2.5">
                  <button
                    onClick={() =>
                      setRecorderTarget({
                        open: true,
                        highlight: null,
                        paraIndex: ttsParaIndex ?? currentSpread?.startPara ?? 0,
                      })
                    }
                    className="w-full py-2 px-3 rounded-xl bg-[#1d232f] hover:bg-[#252d3c] border border-white/10 text-xs font-medium text-[#e6e9ef] flex items-center justify-center gap-2 transition"
                  >
                    <Mic className="w-3.5 h-3.5 text-rose-400" />
                    Записать аудиоразмышление
                  </button>

                  {audioNotes.map((note) => {
                    const isPlaying = playingNoteId === note.id;
                    const speed = noteSpeeds[note.id] || 1;
                    const isExpanded = !!expandedTranscripts[note.id];
                    const dateLabel = note.created_at
                      ? new Date(note.created_at).toLocaleDateString('ru-RU')
                      : '';

                    return (
                      <div
                        key={note.id}
                        className="bg-[#181c24] border border-white/[0.07] rounded-xl p-3 space-y-2.5 text-xs"
                      >
                        <div className="flex items-center justify-between text-[11px] text-[#8a93a2]">
                          <span>Аудиозаметка · {dateLabel}</span>
                          <button
                            onClick={async () => {
                              await api.deleteAudioNote(note.id);
                              setAudioNotes((prev) => prev.filter((a) => a.id !== note.id));
                            }}
                            title="Удалить аудиозаметку"
                            className="p-1 rounded hover:bg-white/10 text-[#8a93a2] hover:text-red-400"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>

                        {note.highlight_id && (
                          <button
                            onClick={() => jumpToPosition(note.para_index, 0)}
                            className="inline-block px-2 py-0.5 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[11px] text-[#b8c1d1] font-mono transition"
                          >
                            Цитата #{note.highlight_id}
                          </button>
                        )}

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => togglePlayAudioNote(note)}
                            className="flex-1 flex items-center gap-3 px-3 py-2 rounded-lg bg-[#12151c] hover:bg-[#151923] border border-white/[0.07] text-[#e6e9ef] transition"
                          >
                            {isPlaying ? (
                              <Pause className="w-3.5 h-3.5 text-[#9ec0db] shrink-0" />
                            ) : (
                              <Play className="w-3.5 h-3.5 text-white shrink-0" />
                            )}
                            <span className="text-xs font-mono text-[#cfd6e2]">
                              {fmtDuration(note.duration_sec)}
                            </span>
                          </button>

                          <button
                            onClick={() => cycleNoteSpeed(note.id)}
                            className="px-2.5 py-2 rounded-lg bg-[#12151c] hover:bg-white/10 border border-white/[0.07] text-[11px] font-medium text-[#cfd6e2]"
                          >
                            {speed}x
                          </button>
                        </div>

                        <div>
                          <button
                            onClick={() =>
                              setExpandedTranscripts((prev) => ({
                                ...prev,
                                [note.id]: !prev[note.id],
                              }))
                            }
                            className="text-[11px] text-[#8a93a2] hover:text-white flex items-center gap-1"
                          >
                            <span>{isExpanded ? '▾' : '▸'}</span>
                            <span>Расшифровка</span>
                          </button>

                          {isExpanded && (
                            <div className="mt-2 p-2.5 rounded-lg bg-[#12151c] border border-white/[0.05] text-xs text-[#dbe2ee] leading-relaxed space-y-2">
                              <p>{note.transcript || 'Без расшифровки'}</p>
                              <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/[0.05]">
                                <button
                                  onClick={async () => {
                                    notify('Рисуем ИИ-иллюстрацию для карточки...');
                                    const res = await api.createCard(book.id, {
                                      highlight_id: note.highlight_id,
                                      para_index: note.para_index,
                                      text: note.transcript,
                                      style: 'poster',
                                      generate_ai_art: true,
                                    });
                                    setCards((prev) => [res.card, ...prev]);
                                    notify('Размышление сохранено в Карточки');
                                  }}
                                  className="text-[11px] text-[#9ec0db] hover:underline inline-flex items-center gap-1"
                                >
                                  <Wand2 className="w-3 h-3" />+ В карточку
                                </button>

                                {api.isServerMode() && note.audio_url.startsWith('/media/') && (
                                  <button
                                    disabled={retranscribingId === note.id}
                                    onClick={() => handleRetranscribeNote(note.id)}
                                    title="Заново расшифровать аудио через локальный faster-whisper"
                                    className="text-[11px] text-[#8a93a2] hover:text-[#9ec0db] inline-flex items-center gap-1 disabled:opacity-40"
                                  >
                                    <Cpu className="w-3 h-3" />
                                    {retranscribingId === note.id ? 'Whisper...' : 'Whisper'}
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </aside>

          {/* Pixel-Exact Zero-Scroll Book Reading Sheet (Apple Books / Readium column layout!) */}
          <main
            ref={canvasRef}
            onMouseUp={handleTextMouseUp}
            onWheel={(e) => {
              // Turn pages smoothly with mouse wheel since sheets never scroll vertically
              if (Math.abs(e.deltaY) < 18 && Math.abs(e.deltaX) < 18) return;
              const now = performance.now();
              if (now - wheelCooldownRef.current < 260) return;
              wheelCooldownRef.current = now;
              const dir = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
              if (dir > 0) goToSpread(pageIndex + 1);
              else if (dir < 0) goToSpread(pageIndex - 1);
            }}
            onTouchStart={(e) => {
              const t = e.touches[0];
              if (t) touchStartRef.current = { x: t.clientX, y: t.clientY };
            }}
            onTouchEnd={(e) => {
              const start = touchStartRef.current;
              touchStartRef.current = null;
              const sel = window.getSelection();
              if (sel && !sel.isCollapsed && sel.toString().trim().length >= 2) {
                handleTextMouseUp();
                return;
              }
              const end = e.changedTouches[0];
              if (start && end) {
                const dx = end.clientX - start.x;
                const dy = end.clientY - start.y;
                if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
                  if (dx < 0) goToSpread(pageIndex + 1);
                  else goToSpread(pageIndex - 1);
                }
              }
            }}
            onClick={() => {
              if (window.getSelection()?.isCollapsed) {
                setSelectionPopup(null);
              }
              setFootnotePopup(null);
            }}
            style={{
              fontFamily: getReaderFontStack(appearance.fontFamily),
              paddingLeft: `${layoutMetrics.padX}px`,
              paddingRight: `${layoutMetrics.padX}px`,
              paddingTop: `${layoutMetrics.padY}px`,
              paddingBottom: `${layoutMetrics.padY}px`,
            }}
            className={`flex-1 overflow-hidden select-text transition-colors flex items-start justify-center ${themeCanvas}`}
          >
            {currentSpread && (
              <div
                style={{
                  width: `${layoutMetrics.paperW}px`,
                  height: `${layoutMetrics.paperH}px`,
                  padding: `${layoutMetrics.pagePadY}px ${layoutMetrics.pagePadX}px`,
                }}
                className="reader-paper shrink-0"
              >
                <div
                  style={{
                    width: `${layoutMetrics.usableW}px`,
                    height: `${layoutMetrics.colHeight}px`,
                    columnGap: `${layoutMetrics.colGap}px`,
                    fontSize: `${appearance.fontSize}px`,
                    lineHeight: appearance.lineHeight,
                  }}
                  className="flex items-start justify-between overflow-hidden"
                >
                {[currentSpread.col1, ...(effectiveCols === 2 ? [currentSpread.col2] : [])].map(
                  (colSlices, cIdx) => (
                    <div
                      key={cIdx}
                      style={{
                        width: `${layoutMetrics.colWidth}px`,
                        height: `${layoutMetrics.colHeight}px`,
                      }}
                      className="overflow-visible relative shrink-0"
                    >
                      {colSlices.map((slice, sIdx) => {
                        const isLast = sIdx === colSlices.length - 1;
                        const mb = isLast ? 0 : layoutMetrics.blockGap;
                        const isBeingSpoken = ttsParaIndex === slice.para_index && ttsPlaying;
                        const isFlashed = flashedPara === slice.para_index;
                        const sliceKey = `${slice.para_index}:${slice.sliceStart}`;

                        if (slice.kind === 'h1') {
                          return (
                            <h2
                              key={sliceKey}
                              data-para-index={slice.para_index}
                              style={{
                                margin: 0,
                                marginBottom: `${mb}px`,
                                fontSize: `${appearance.fontSize * 1.32}px`,
                                lineHeight: 1.32,
                                paddingTop: '6px',
                                paddingBottom: '4px',
                              }}
                              className={`font-bold tracking-tight ${
                                isFlashed ? 'para-flash' : ''
                              }`}
                            >
                              {renderSliceSpans(slice)}
                            </h2>
                          );
                        }

                        if (slice.kind === 'h2') {
                          return (
                            <h3
                              key={sliceKey}
                              data-para-index={slice.para_index}
                              style={{
                                margin: 0,
                                marginBottom: `${mb}px`,
                                fontSize: `${appearance.fontSize * 1.12}px`,
                                lineHeight: 1.32,
                                paddingTop: '6px',
                              }}
                              className={`font-semibold opacity-90 ${
                                isFlashed ? 'para-flash' : ''
                              }`}
                            >
                              {renderSliceSpans(slice)}
                            </h3>
                          );
                        }

                        if (slice.kind === 'verse') {
                          return (
                            <div
                              key={sliceKey}
                              data-para-index={slice.para_index}
                              style={{
                                margin: 0,
                                marginBottom: `${mb}px`,
                                paddingLeft: '24px',
                                whiteSpace: 'pre-line',
                              }}
                              className={`group relative italic opacity-95 ${
                                isFlashed ? 'para-flash' : ''
                              }`}
                            >
                              {!slice.isContinuation && (
                                <button
                                  onClick={() => playParagraphTTS(slice.para_index)}
                                  title="Озвучить с этого места"
                                  className={`select-none absolute -left-2 top-1 p-1 rounded-md transition ${
                                    isBeingSpoken
                                      ? 'opacity-100 text-[#9ec0db]'
                                      : 'opacity-0 group-hover:opacity-70 hover:!opacity-100 text-[#8a93a2]'
                                  }`}
                                >
                                  <Headphones className="w-3.5 h-3.5" />
                                </button>
                              )}
                              {renderSliceSpans(slice)}
                            </div>
                          );
                        }

                        if (slice.kind === 'quote' || slice.kind === 'epigraph') {
                          return (
                            <blockquote
                              key={sliceKey}
                              data-para-index={slice.para_index}
                              style={{
                                margin: 0,
                                marginBottom: `${mb}px`,
                                paddingLeft: '20px',
                              }}
                              className={`group relative border-l-2 border-current/25 italic opacity-90 ${
                                isFlashed ? 'para-flash' : ''
                              }`}
                            >
                              {renderSliceSpans(slice)}
                            </blockquote>
                          );
                        }

                        return (
                          <p
                            key={sliceKey}
                            data-para-index={slice.para_index}
                            style={{
                              margin: 0,
                              marginBottom: `${mb}px`,
                              textIndent: slice.isContinuation ? '0px' : '1.35em',
                              textAlign: appearance.justify ? 'justify' : 'left',
                            }}
                            className={`group relative ${isFlashed ? 'para-flash' : ''}`}
                          >
                            {!slice.isContinuation && (
                              <button
                                onClick={() => playParagraphTTS(slice.para_index)}
                                title="Озвучить с этого абзаца"
                                style={{ textIndent: 0 }}
                                className={`select-none absolute -left-7 top-1 p-1 rounded-md transition ${
                                  isBeingSpoken
                                    ? 'opacity-100 text-[#9ec0db]'
                                    : 'opacity-25 group-hover:opacity-80 hover:!opacity-100 text-[#8a93a2]'
                                }`}
                              >
                                <Headphones className="w-3.5 h-3.5" />
                              </button>
                            )}
                            {renderSliceSpans(slice)}
                          </p>
                        );
                      })}
                    </div>
                  )
                  )}
                </div>
              </div>
            )}
          </main>

          {/* Interactive Footnote Popover ([84]) */}
          {footnotePopup && (
            <div
              style={{
                left: `${footnotePopup.x}px`,
                top:
                  footnotePopup.y > 220
                    ? `${footnotePopup.y - 12}px`
                    : `${footnotePopup.y + 28}px`,
                transform:
                  footnotePopup.y > 220 ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
              }}
              onClick={(e) => e.stopPropagation()}
              className="fixed z-50 w-80 sm:w-96 max-w-[92vw] bg-[#1a202c] border border-[#9ec0db]/35 rounded-2xl p-4 shadow-2xl space-y-2.5 text-xs text-[#e6e9ef]"
            >
              <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-white/10">
                <div className="flex items-center gap-1.5 font-semibold text-[#9ec0db]">
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Примечание [{footnotePopup.label}]</span>
                </div>
                <button
                  onClick={() => setFootnotePopup(null)}
                  className="p-0.5 rounded hover:bg-white/10 text-[#8a93a2] hover:text-white"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
              <p className="text-[12.5px] leading-relaxed text-[#dbe2ee] max-h-48 overflow-y-auto select-text">
                {footnotePopup.text}
              </p>
              <div className="pt-1 flex justify-end">
                <button
                  onClick={async () => {
                    const snap = footnotePopup;
                    setFootnotePopup(null);
                    const res = await api.createHighlight(book.id, {
                      para_index: snap.paraIndex,
                      start_offset: 0,
                      end_offset: 0,
                      selected_text: `[Примечание ${snap.label}]: ${snap.text}`,
                      color: 'yellow',
                    });
                    setHighlights((prev) => [res.highlight, ...prev]);
                    notify(`Примечание [${snap.label}] сохранено в Выделения`);
                  }}
                  className="text-[11px] text-[#9ec0db] hover:underline"
                >
                  ❞ Сохранить примечание в Выделения
                </button>
              </div>
            </div>
          )}

          {/* Floating Text Selection Popover */}
          {selectionPopup && (
            <div
              style={
                isMobileViewport
                  ? { left: '50%', bottom: '16px', transform: 'translateX(-50%)' }
                  : {
                      left: `${selectionPopup.x}px`,
                      top: `${selectionPopup.y}px`,
                      transform: 'translate(-50%, -100%)',
                    }
              }
              onMouseDown={(e) => e.stopPropagation()}
              className="fixed z-[80] bg-[#1e232e] border border-white/15 rounded-2xl px-3.5 py-2.5 shadow-2xl space-y-2 text-xs text-[#e6e9ef] max-w-[94vw]"
            >
              <div className="flex items-center gap-2.5">
                <div className="flex items-center gap-1.5 pr-2 border-r border-white/10">
                  {COLOR_DOTS.map((d) => (
                    <button
                      key={d.color}
                      onClick={() => createHighlightFromSelection(d.color)}
                      style={{ backgroundColor: d.hex }}
                      className="w-5 h-5 rounded-full hover:scale-110 transition shadow"
                      title={`Выделить (${d.label})`}
                    />
                  ))}
                </div>

                <button
                  onClick={() => createHighlightFromSelection('blue', { openComment: true })}
                  className="px-2 py-1 rounded-lg hover:bg-white/10 font-medium whitespace-nowrap"
                >
                  ❞ Цитата и заметка
                </button>

                <button
                  onClick={createCardFromSelection}
                  disabled={creatingCardBusy}
                  className="px-2 py-1 rounded-lg hover:bg-white/10 text-[#9ec0db] font-medium whitespace-nowrap flex items-center gap-1"
                >
                  <Wand2 className="w-3 h-3" />+ Карточка
                </button>
              </div>

              <div className="pt-1 border-t border-white/[0.08]">
                <button
                  onClick={() => createHighlightFromSelection('blue', { openAudioRecorder: true })}
                  className="w-full text-left px-1.5 py-1 rounded-lg hover:bg-white/10 text-[#dfe4ee] font-medium flex items-center gap-2"
                >
                  <Mic className="w-3.5 h-3.5 text-rose-400" />
                  Записать аудиозаметку
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {knowledgeSaveHighlight && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/35 backdrop-blur-sm p-4" role="dialog" aria-modal="true" aria-labelledby="knowledge-link-title">
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] uppercase tracking-[.16em] text-slate-500">Из Читалки · {book.title}</div>
                <h2 id="knowledge-link-title" className="text-lg font-bold mt-1">Связать цитату с темой</h2>
              </div>
              <button type="button" onClick={() => setKnowledgeSaveHighlight(null)} aria-label="Закрыть" className="p-2 rounded-xl hover:bg-slate-100 text-slate-500"><X className="w-4 h-4" /></button>
            </div>
            <blockquote className="border-l-2 border-emerald-600 pl-3 py-1 text-sm leading-relaxed text-slate-700 max-h-32 overflow-y-auto">{knowledgeSaveHighlight.selected_text}</blockquote>
            <label className="block space-y-1.5">
              <span className="text-xs font-semibold text-slate-600">Тема для графа</span>
              <select value={knowledgeEntityId} onChange={(event) => setKnowledgeEntityId(event.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-200 bg-white text-sm text-slate-800" disabled={!knowledgeEntities.length}>
                {!knowledgeEntities.length && <option value="">Темы не найдены</option>}
                {knowledgeEntities.map((entity) => <option key={entity.id} value={entity.id}>{entity.icon} {entity.name}</option>)}
              </select>
            </label>
            <p className="text-xs leading-relaxed text-slate-500">Цитата и комментарий станут заметкой. В графе будет видно, с какой темой она связана, а из заметки можно вернуться к книге.</p>
            <div className="flex justify-end gap-2 pt-1">
              <button type="button" onClick={() => setKnowledgeSaveHighlight(null)} className="px-3.5 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-600 hover:bg-slate-50">Отмена</button>
              <button type="button" onClick={() => void saveHighlightToKnowledge()} disabled={!knowledgeEntityId || knowledgeSaving} className="px-4 py-2 rounded-xl bg-emerald-800 text-white text-sm font-semibold hover:bg-emerald-900 disabled:opacity-50">{knowledgeSaving ? 'Сохраняю…' : 'Сохранить заметку'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Voice Note Recorder Modal */}
      {recorderTarget.open && (
        <VoiceRecorderModal
          linkedHighlight={recorderTarget.highlight}
          paraIndex={recorderTarget.paraIndex}
          onClose={() => setRecorderTarget({ open: false, highlight: null, paraIndex: 0 })}
          onSave={async (opts) => {
            const res = await api.createAudioNote(book.id, opts);
            setAudioNotes((prev) => [res.audio_note, ...prev]);
            setLeftOpen(true);
            setLeftTab('reflections');
            setExpandedTranscripts((prev) => ({ ...prev, [res.audio_note.id]: true }));
            notify('Аудиоразмышление и расшифровка сохранены');
          }}
        />
      )}
    </div>
  );
};

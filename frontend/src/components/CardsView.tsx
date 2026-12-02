import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  MoreHorizontal,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  X,
  Maximize2,
  BookOpen,
  Wand2,
} from 'lucide-react';
import { api } from '../api';
import { OFFLINE_SEED } from '../offlineSeed';
import { Flashcard } from '../types';

const ART_OPTIONS = [
  { label: '✨ Уникальная ИИ-иллюстрация по смыслу', url: '__AI_UNIQUE__' },
  { label: 'Странствие и золотая нить (шаблон)', url: OFFLINE_SEED?.artPool?.[0] || '/media/card_art/card_journey.png' },
  { label: 'Встреча с Тенью (шаблон)', url: OFFLINE_SEED?.artPool?.[1] || '/media/card_art/card_shadow.png' },
  { label: 'Разрушение «ложного Я» (шаблон)', url: OFFLINE_SEED?.artPool?.[2] || '/media/card_art/card_persona.png' },
];

interface CardsViewProps {
  cards: Flashcard[];
  bookTitle?: string;
  bookSubtitle?: string;
  onBackToText?: () => void;
  onCreateCard: (payload: {
    text: string;
    back_note: string;
    style: 'poster' | 'dark';
    artwork_url: string | null;
    generate_ai_art?: boolean;
    custom_art_prompt?: string;
    tags: string[];
  }) => Promise<void>;
  onUpdateCard: (cardId: string, patch: Partial<Flashcard>) => Promise<void>;
  onRegenerateCardArt?: (cardId: string) => Promise<void>;
  onDeleteCard: (cardId: string) => Promise<void>;
  onJumpToCardSource?: (card: Flashcard) => void;
}

export const CardsView: React.FC<CardsViewProps> = ({
  cards,
  bookTitle,
  bookSubtitle,
  onBackToText,
  onCreateCard,
  onUpdateCard,
  onRegenerateCardArt,
  onDeleteCard,
  onJumpToCardSource,
}) => {
  const [query, setQuery] = useState('');
  const [flippedIds, setFlippedIds] = useState<Record<string, boolean>>({});
  const [menuOpenId, setMenuOpenId] = useState<string | null>(null);
  const [regeneratingIds, setRegeneratingIds] = useState<Record<string, boolean>>({});
  const [zoomedCard, setZoomedCard] = useState<Flashcard | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [reviewMode, setReviewMode] = useState(false);
  const [reviewIndex, setReviewIndex] = useState(0);
  const [reviewShowBack, setReviewShowBack] = useState(false);

  // Create form state
  const [newText, setNewText] = useState('');
  const [newBackNote, setNewBackNote] = useState('');
  const [newStyle, setNewStyle] = useState<'poster' | 'dark'>('poster');
  const [newArt, setNewArt] = useState<string>('__AI_UNIQUE__');
  const [customArtPrompt, setCustomArtPrompt] = useState('');
  const [previewGeneratedArt, setPreviewGeneratedArt] = useState<string | null>(null);
  const [generatingPreview, setGeneratingPreview] = useState(false);
  const [creatingCard, setCreatingCard] = useState(false);
  const [newTags, setNewTags] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return cards;
    return cards.filter(
      (c) =>
        c.text.toLowerCase().includes(q) ||
        (c.back_note || '').toLowerCase().includes(q) ||
        (c.book_title || '').toLowerCase().includes(q) ||
        (c.tags || []).some((t) => t.toLowerCase().includes(q))
    );
  }, [cards, query]);

  const toggleFlip = (id: string) => {
    setFlippedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handlePreviewArt = async () => {
    if (!newText.trim() && !customArtPrompt.trim()) return;
    setGeneratingPreview(true);
    try {
      const res = await api.generateCardArt(newText.trim(), customArtPrompt.trim());
      setPreviewGeneratedArt(res.artwork_url);
    } finally {
      setGeneratingPreview(false);
    }
  };

  const handleRegenerateExisting = async (card: Flashcard) => {
    setMenuOpenId(null);
    setRegeneratingIds((prev) => ({ ...prev, [card.id]: true }));
    try {
      if (onRegenerateCardArt) {
        await onRegenerateCardArt(card.id);
      } else {
        const res = await api.regenerateCardArt(card.id);
        await onUpdateCard(card.id, { artwork_url: res.card.artwork_url, style: 'poster' });
      }
    } finally {
      setRegeneratingIds((prev) => ({ ...prev, [card.id]: false }));
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim() || creatingCard) return;
    setCreatingCard(true);
    try {
      const useAi = newStyle === 'poster' && newArt === '__AI_UNIQUE__' && !previewGeneratedArt;
      const chosenArt =
        newStyle === 'dark'
          ? null
          : previewGeneratedArt
          ? previewGeneratedArt
          : newArt === '__AI_UNIQUE__'
          ? null
          : newArt;

      await onCreateCard({
        text: newText.trim(),
        back_note: newBackNote.trim(),
        style: newStyle,
        artwork_url: chosenArt,
        generate_ai_art: useAi,
        custom_art_prompt: customArtPrompt.trim(),
        tags: newTags
          .split(',')
          .map((t) => t.trim())
          .filter(Boolean),
      });
      setNewText('');
      setNewBackNote('');
      setCustomArtPrompt('');
      setPreviewGeneratedArt(null);
      setNewTags('');
      setShowCreateModal(false);
    } finally {
      setCreatingCard(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto px-6 py-6 bg-[#101318] text-[#e6e9ef]">
      <div className="max-w-[1440px] mx-auto">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-white">Карточки</h1>
            {(bookTitle || bookSubtitle) && (
              <p className="text-sm text-[#8a93a2] mt-1">
                {bookTitle}
                {bookSubtitle ? `. ${bookSubtitle}` : ''}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2.5">
            {filtered.length > 0 && (
              <button
                onClick={() => {
                  setReviewMode(!reviewMode);
                  setReviewIndex(0);
                  setReviewShowBack(false);
                }}
                className={`px-3.5 py-2 rounded-lg text-sm font-medium border transition ${
                  reviewMode
                    ? 'bg-[#9ec0db] text-[#0e131a] border-[#9ec0db]'
                    : 'bg-[#171b22] text-[#cfd6e2] border-white/10 hover:bg-[#1e242d]'
                }`}
              >
                {reviewMode ? 'Выйти из обхода' : 'Пробежаться по мыслям'}
              </button>
            )}
            {onBackToText && (
              <button
                onClick={onBackToText}
                className="flex items-center gap-2 px-4 py-2 rounded-lg bg-[#171b22] hover:bg-[#1f2530] border border-white/10 text-sm font-medium text-[#e6e9ef] transition"
              >
                <ArrowLeft className="w-4 h-4" />К тексту
              </button>
            )}
          </div>
        </div>

        {/* Search + Add Card button */}
        <div className="flex items-center gap-3 mb-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#6d7685] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Поиск по мыслям..."
              className="w-full bg-[#151921] border border-white/[0.08] rounded-xl pl-10 pr-4 py-2.5 text-sm text-white placeholder-[#6d7685] focus:outline-none focus:border-[#9ec0db]/50"
            />
          </div>
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#9ec0db] hover:bg-[#b0cfe7] text-[#0f141c] font-semibold text-sm transition shrink-0"
          >
            <Plus className="w-4 h-4" />
            Карточка
          </button>
        </div>

        <div className="text-xs text-[#8a93a2] mb-5">Карточек: {filtered.length}</div>

        {/* Spaced review / deck walkthrough mode */}
        {reviewMode && filtered.length > 0 ? (
          <div className="max-w-xl mx-auto my-6 bg-[#151921] border border-white/10 rounded-2xl p-6 shadow-2xl">
            <div className="flex items-center justify-between text-xs text-[#8a93a2] mb-4">
              <span>
                Мысль {reviewIndex + 1} из {filtered.length}
              </span>
              <span>Нажмите на карточку для разворота</span>
            </div>
            <div
              onClick={() => setReviewShowBack(!reviewShowBack)}
              className="cursor-pointer min-h-[320px] flex flex-col justify-center rounded-xl p-6 border border-white/[0.07] bg-[#11141b] transition hover:border-white/20"
            >
              {!reviewShowBack ? (
                <>
                  {filtered[reviewIndex].artwork_url && (
                    <img
                      src={filtered[reviewIndex].artwork_url!}
                      alt=""
                      className="w-full h-48 object-cover rounded-lg mb-5"
                    />
                  )}
                  <p className="font-serif text-lg leading-relaxed text-white whitespace-pre-line">
                    {filtered[reviewIndex].text}
                  </p>
                </>
              ) : (
                <div className="space-y-4">
                  <div className="text-xs uppercase tracking-wider text-[#9ec0db]">
                    Комментарий / рефлексия
                  </div>
                  <p className="text-base leading-relaxed text-[#dbe2ee]">
                    {filtered[reviewIndex].back_note ||
                      'К этой карточке пока не добавлено дополнительное примечание.'}
                  </p>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between mt-5">
              <button
                onClick={() => {
                  setReviewIndex((i) => (i - 1 + filtered.length) % filtered.length);
                  setReviewShowBack(false);
                }}
                className="px-4 py-2 rounded-lg bg-[#1c222d] hover:bg-[#252d3b] text-sm"
              >
                ← Предыдущая
              </button>
              <button
                onClick={() => setReviewShowBack(!reviewShowBack)}
                className="px-4 py-2 rounded-lg bg-[#1c222d] hover:bg-[#252d3b] text-sm text-[#9ec0db]"
              >
                ↻ Перевернуть
              </button>
              <button
                onClick={() => {
                  setReviewIndex((i) => (i + 1) % filtered.length);
                  setReviewShowBack(false);
                }}
                className="px-4 py-2 rounded-lg bg-[#9ec0db] text-[#0e131a] font-medium text-sm"
              >
                Следующая →
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filtered.map((card) => {
              const isFlipped = !!flippedIds[card.id];
              const showPoster = card.style === 'poster' && !isFlipped;
              const artUrl = card.artwork_url || ART_OPTIONS[1].url;
              const isRegen = !!regeneratingIds[card.id];
              const footerBook =
                card.book_title ||
                bookTitle ||
                'Душевные омуты. Возвращение к жизни после тяжелых потрясений';

              return (
                <div
                  key={card.id}
                  className="group relative flex flex-col justify-between bg-[#151921] border border-white/[0.08] hover:border-white/[0.18] rounded-2xl p-5 min-h-[420px] transition"
                >
                  {/* Top right menu */}
                  <div className="flex items-center justify-end gap-1 mb-2">
                    {showPoster && (
                      <button
                        onClick={() => setZoomedCard(card)}
                        title="Открыть крупно"
                        className="p-1.5 rounded-lg text-[#8a93a2] hover:text-white hover:bg-white/5 opacity-0 group-hover:opacity-100 transition"
                      >
                        <Maximize2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <div className="relative">
                      <button
                        onClick={() => setMenuOpenId(menuOpenId === card.id ? null : card.id)}
                        className="p-1.5 rounded-lg text-[#8a93a2] hover:text-white hover:bg-white/5"
                      >
                        <MoreHorizontal className="w-4 h-4" />
                      </button>
                      {menuOpenId === card.id && (
                        <div
                          onMouseLeave={() => setMenuOpenId(null)}
                          className="absolute right-0 mt-1 w-60 bg-[#1c212b] border border-white/10 rounded-xl shadow-2xl py-1.5 z-30 text-xs"
                        >
                          <button
                            onClick={() => handleRegenerateExisting(card)}
                            className="w-full text-left px-3.5 py-2 hover:bg-white/5 flex items-center gap-2 text-[#9ec0db] font-medium"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                            Сгенерировать ИИ-иллюстрацию
                          </button>
                          <button
                            onClick={() => {
                              onUpdateCard(card.id, {
                                style: card.style === 'poster' ? 'dark' : 'poster',
                              });
                              setMenuOpenId(null);
                            }}
                            className="w-full text-left px-3.5 py-2 hover:bg-white/5 flex items-center gap-2 text-[#e6e9ef]"
                          >
                            <Sparkles className="w-3.5 h-3.5 text-[#9ec0db]" />
                            {card.style === 'poster' ? 'Сделать текстовой' : 'Сделать постер-карточкой'}
                          </button>
                          {onJumpToCardSource && card.para_index !== null && (
                            <button
                              onClick={() => {
                                setMenuOpenId(null);
                                onJumpToCardSource(card);
                              }}
                              className="w-full text-left px-3.5 py-2 hover:bg-white/5 flex items-center gap-2 text-[#e6e9ef]"
                            >
                              <BookOpen className="w-3.5 h-3.5" />К месту в книге
                            </button>
                          )}
                          <button
                            onClick={() => {
                              setMenuOpenId(null);
                              onDeleteCard(card.id);
                            }}
                            className="w-full text-left px-3.5 py-2 hover:bg-red-500/10 flex items-center gap-2 text-red-400"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            Удалить карточку
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="flex-1 flex flex-col justify-between">
                    {showPoster ? (
                      <div>
                        <div
                          onClick={() => !isRegen && setZoomedCard(card)}
                          className="relative cursor-zoom-in rounded-sm overflow-hidden bg-[#f4efe6] text-[#1d1c1a] shadow-md transition transform hover:scale-[1.01]"
                        >
                          <img
                            src={artUrl}
                            alt=""
                            className={`w-full h-44 object-cover border-b border-black/5 transition ${
                              isRegen ? 'opacity-40 blur-[2px]' : ''
                            }`}
                          />
                          {isRegen && (
                            <div className="absolute inset-x-0 top-0 h-44 flex items-center justify-center bg-black/45 text-white text-xs font-medium gap-1.5">
                              <Wand2 className="w-4 h-4 animate-spin text-[#9ec0db]" />
                              Рисуем ИИ-иллюстрацию...
                            </div>
                          )}
                          <div className="p-4">
                            <p className="font-serif text-[13px] leading-[1.48] text-[#1d1b18] whitespace-pre-line">
                              {card.text}
                            </p>
                          </div>
                        </div>
                        <div className="mt-3 flex items-center justify-between">
                          <button
                            onClick={() => toggleFlip(card.id)}
                            className="inline-flex items-center gap-1.5 text-xs text-[#9aa3b2] hover:text-white transition"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Текст
                          </button>
                          <button
                            onClick={() => handleRegenerateExisting(card)}
                            disabled={isRegen}
                            title="Нарисовать новую уникальную ИИ-иллюстрацию к этой мысли"
                            className="inline-flex items-center gap-1 text-[11px] text-[#8a93a2] hover:text-[#9ec0db] transition disabled:opacity-40"
                          >
                            <Wand2 className="w-3 h-3" />
                            Перерисовать
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex-1 flex flex-col justify-between py-2">
                        <div className="space-y-3">
                          <p className="text-[16px] leading-[1.55] font-normal text-[#eef1f6] whitespace-pre-line">
                            {card.text}
                          </p>
                          {card.back_note && (
                            <p className="text-xs leading-relaxed text-[#8d97a8] border-l-2 border-[#9ec0db]/40 pl-3">
                              {card.back_note}
                            </p>
                          )}
                        </div>
                        {card.style === 'poster' && (
                          <button
                            onClick={() => toggleFlip(card.id)}
                            className="mt-3 inline-flex items-center gap-1.5 text-xs text-[#9ec0db] hover:underline self-start"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Постер
                          </button>
                        )}
                      </div>
                    )}

                    <div className="mt-4 pt-3 border-t border-white/[0.06] text-[11.5px] leading-snug text-[#7e8796]">
                      {footerBook}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Fullscreen Poster Zoom Lightbox */}
      {zoomedCard && (
        <div
          onClick={() => setZoomedCard(null)}
          className="fixed inset-0 z-[80] bg-black/85 backdrop-blur-sm flex items-center justify-center p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-w-lg w-full bg-[#f4efe6] text-[#1b1917] rounded-md shadow-2xl overflow-hidden"
          >
            <button
              onClick={() => setZoomedCard(null)}
              className="absolute top-3 right-3 p-2 rounded-full bg-black/50 text-white hover:bg-black/75 transition"
            >
              <X className="w-4 h-4" />
            </button>
            {zoomedCard.artwork_url && (
              <img
                src={zoomedCard.artwork_url}
                alt=""
                className="w-full max-h-[360px] object-cover"
              />
            )}
            <div className="px-8 py-7">
              <p className="font-serif text-[21px] leading-[1.45] text-[#1a1815] whitespace-pre-line">
                {zoomedCard.text}
              </p>
              {zoomedCard.back_note && (
                <p className="mt-4 pt-4 border-t border-black/10 text-sm text-[#57524a]">
                  {zoomedCard.back_note}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Card Modal with Unique AI Art Generator */}
      {showCreateModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg bg-[#171b22] border border-white/10 rounded-2xl p-6 shadow-2xl space-y-4 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-semibold text-white">Новая карточка мысли</h3>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="p-1 text-[#8a93a2] hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div>
              <label className="block text-xs text-[#9aa3b2] mb-1.5">Ключевая мысль или цитата</label>
              <textarea
                required
                rows={4}
                value={newText}
                onChange={(e) => {
                  setNewText(e.target.value);
                  setPreviewGeneratedArt(null);
                }}
                placeholder="Например: Самая большая потеря — это ощущение утраты собственного странствия..."
                className="w-full bg-[#11141a] border border-white/10 rounded-xl p-3 text-sm text-white focus:outline-none focus:border-[#9ec0db]"
              />
            </div>

            <div>
              <label className="block text-xs text-[#9aa3b2] mb-1.5">
                Личное примечание / вопрос на обороте (необязательно)
              </label>
              <input
                type="text"
                value={newBackNote}
                onChange={(e) => setNewBackNote(e.target.value)}
                placeholder="Связь с практикой, кейсом или идеей поста..."
                className="w-full bg-[#11141a] border border-white/10 rounded-xl px-3 py-2 text-sm text-white focus:outline-none focus:border-[#9ec0db]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#9aa3b2] mb-1.5">Оформление</label>
                <select
                  value={newStyle}
                  onChange={(e) => setNewStyle(e.target.value as 'poster' | 'dark')}
                  className="w-full bg-[#11141a] border border-white/10 rounded-xl px-3 py-2 text-sm text-white"
                >
                  <option value="poster">Иллюстрированный постер</option>
                  <option value="dark">Минималистичная тёмная</option>
                </select>
              </div>
              {newStyle === 'poster' && (
                <div>
                  <label className="block text-xs text-[#9aa3b2] mb-1.5">Источник иллюстрации</label>
                  <select
                    value={newArt}
                    onChange={(e) => {
                      setNewArt(e.target.value);
                      setPreviewGeneratedArt(null);
                    }}
                    className="w-full bg-[#11141a] border border-white/10 rounded-xl px-3 py-2 text-sm text-white"
                  >
                    {ART_OPTIONS.map((opt) => (
                      <option key={opt.url} value={opt.url}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {newStyle === 'poster' && newArt === '__AI_UNIQUE__' && (
              <div className="bg-[#11151d] border border-[#9ec0db]/20 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-[#9ec0db] font-medium flex items-center gap-1.5">
                    <Wand2 className="w-3.5 h-3.5" />
                    ИИ-иллюстрация (тушь суми-э + золотая нить)
                  </span>
                  <button
                    type="button"
                    disabled={generatingPreview || (!newText.trim() && !customArtPrompt.trim())}
                    onClick={handlePreviewArt}
                    className="px-2.5 py-1 rounded-lg bg-[#1d2534] hover:bg-[#273145] text-[11px] text-[#e6e9ef] border border-white/10 disabled:opacity-40 transition"
                  >
                    {generatingPreview ? 'Генерация...' : previewGeneratedArt ? '↻ Ещё вариант' : 'Предпросмотр'}
                  </button>
                </div>
                <input
                  type="text"
                  value={customArtPrompt}
                  onChange={(e) => setCustomArtPrompt(e.target.value)}
                  placeholder="Пожелание к образу (необязательно: напр. «маяк в тумане», «мост над пропастью»)"
                  className="w-full bg-[#0d1016] border border-white/10 rounded-lg px-2.5 py-1.5 text-xs text-white placeholder-[#687282] focus:outline-none focus:border-[#9ec0db]"
                />
                {previewGeneratedArt && (
                  <img
                    src={previewGeneratedArt}
                    alt="AI preview"
                    className="w-full h-40 object-cover rounded-lg border border-white/10"
                  />
                )}
              </div>
            )}

            <div>
              <label className="block text-xs text-[#9aa3b2] mb-1.5">Теги (через запятую)</label>
              <input
                type="text"
                value={newTags}
                onChange={(e) => setNewTags(e.target.value)}
                placeholder="#самость, #кризис"
                className="w-full bg-[#11141a] border border-white/10 rounded-xl px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]"
              >
                Отмена
              </button>
              <button
                type="submit"
                disabled={creatingCard || generatingPreview}
                className="px-5 py-2 rounded-xl bg-[#9ec0db] hover:bg-[#b2d2eb] disabled:opacity-50 text-[#0e131a] font-semibold text-sm"
              >
                {creatingCard ? 'Рисуем и сохраняем...' : 'Сохранить карточку'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

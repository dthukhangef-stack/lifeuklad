import React, { useEffect, useState } from 'react';
import { Check, Pencil, Plus, RotateCcw, Trash2, X } from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnConcept, LearnFactCard } from '../../learningTypes';
import { Field, Modal, TagInput, inputCls } from '../biohacking/shared';
import { ConceptBadge } from './shared';

type SubTab = 'review' | 'manage';

export function LearnFactCardsView({ topicId, concepts, notify }: { topicId: string; concepts: LearnConcept[]; notify: (m: string) => void }) {
  const [sub, setSub] = useState<SubTab>('review');
  const [due, setDue] = useState<LearnFactCard[]>([]);
  const [all, setAll] = useState<LearnFactCard[]>([]);
  const [cursor, setCursor] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<LearnFactCard | null>(null);

  const loadDue = () => learningApi.listDueCards(topicId).then((r) => { setDue(r.cards); setCursor(0); setFlipped(false); });
  const loadAll = () => learningApi.listFactCards({ topic_id: topicId }).then((r) => setAll(r.cards));

  useEffect(() => {
    loadDue();
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topicId]);

  const current = due[cursor];

  const review = async (correct: boolean) => {
    if (!current) return;
    await learningApi.reviewFactCard(current.id, correct);
    notify(correct ? 'Отлично — карточка отложена дальше' : 'Повторим ещё раз скоро');
    const next = due.filter((_, i) => i !== cursor);
    setDue(next);
    setFlipped(false);
    setCursor((c) => Math.min(c, Math.max(0, next.length - 1)));
    loadAll();
  };

  const save = async (payload: Partial<LearnFactCard>) => {
    if (editing?.id) {
      await learningApi.updateFactCard(editing.id, payload);
      notify('Карточка обновлена');
    } else {
      await learningApi.createFactCard({ topic_id: topicId, ...payload });
      notify('Факт-карта создана');
    }
    loadAll();
    loadDue();
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить факт-карту?')) return;
    await learningApi.deleteFactCard(id);
    notify('Удалено');
    loadAll();
    loadDue();
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex gap-1.5">
          <button onClick={() => setSub('review')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${sub === 'review' ? 'bg-white/10 text-white' : 'text-[#9aa3b2] hover:bg-white/5'}`}>
            Проверка знаний {due.length > 0 && <span className="ml-1 text-[#e0b65c]">({due.length})</span>}
          </button>
          <button onClick={() => setSub('manage')} className={`px-3 py-1.5 rounded-xl text-xs font-semibold ${sub === 'manage' ? 'bg-white/10 text-white' : 'text-[#9aa3b2] hover:bg-white/5'}`}>
            Все карточки ({all.length})
          </button>
        </div>
        <button onClick={() => { setEditing(null); setShowModal(true); }} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#9ad1c9] text-[#06110c] hover:brightness-110">
          <Plus className="w-4 h-4" /> Новая факт-карта
        </button>
      </div>

      {sub === 'review' ? (
        due.length === 0 ? (
          <div className="text-center py-16 text-[#6b7383] text-sm">
            На сегодня всё повторено 🎉 Приходи позже — карточки вернутся по графику интервальных повторений.
          </div>
        ) : current ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-4">
            <div className="text-xs text-[#767f91]">Карточка {cursor + 1} из {due.length} · коробка {current.box}</div>
            <div className="w-full max-w-lg" style={{ perspective: '1200px' }}>
              <div
                onClick={() => setFlipped((f) => !f)}
                className="min-h-[220px] rounded-2xl border border-white/10 bg-gradient-to-br from-[#1a1f29] to-[#12151b] p-6 cursor-pointer flex flex-col items-center justify-center text-center transition-transform duration-300"
                style={{ transform: flipped ? 'rotateY(180deg)' : 'none', transformStyle: 'preserve-3d' }}
              >
                <div style={{ backfaceVisibility: 'hidden' }} className={flipped ? 'hidden' : 'flex-1 flex flex-col items-center justify-center'}>
                  <div className="text-[10px] uppercase tracking-wide text-[#767f91] mb-3">Вопрос</div>
                  <div className="text-lg font-semibold text-white">{current.front}</div>
                </div>
                <div style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }} className={flipped ? 'flex-1 flex flex-col items-center justify-center absolute inset-0 p-6' : 'hidden'}>
                  <div className="text-[10px] uppercase tracking-wide text-[#9ad1c9] mb-3">Ответ</div>
                  <div className="text-base text-[#dfe4ee] whitespace-pre-wrap">{current.back || '—'}</div>
                </div>
              </div>
            </div>
            {!flipped ? (
              <button onClick={() => setFlipped(true)} className="px-5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-sm text-white">Перевернуть</button>
            ) : (
              <div className="flex gap-3">
                <button onClick={() => review(false)} className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300 font-semibold text-sm">
                  <X className="w-4 h-4" /> Не вспомнил
                </button>
                <button onClick={() => review(true)} className="flex items-center gap-1.5 px-5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 font-semibold text-sm">
                  <Check className="w-4 h-4" /> Вспомнил
                </button>
              </div>
            )}
          </div>
        ) : null
      ) : (
        all.length === 0 ? (
          <div className="text-center py-16 text-[#6b7383] text-sm">Пока нет факт-карт. Превращай важные факты из конспекта в атомарные карточки.</div>
        ) : (
          <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 content-start">
            {all.map((c) => {
              const concept = c.concept_id ? concepts.find((x) => x.id === c.concept_id) : null;
              return (
                <div key={c.id} className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] group relative">
                  <div className="text-[10px] uppercase tracking-wide text-[#767f91] mb-2">Коробка {c.box} · {c.next_review_at ? new Date(c.next_review_at).toLocaleDateString('ru-RU') : '—'}</div>
                  <div className="text-sm font-semibold text-white mb-1">{c.front}</div>
                  <div className="text-xs text-[#9aa3b2] whitespace-pre-wrap">{c.back}</div>
                  {concept && <div className="mt-2"><ConceptBadge concept={concept} /></div>}
                  <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition">
                    <button onClick={() => { setEditing(c); setShowModal(true); }} className="p-1.5 rounded-lg bg-black/40 hover:bg-black/60 text-[#c3cad8]"><Pencil className="w-3 h-3" /></button>
                    <button onClick={() => remove(c.id)} className="p-1.5 rounded-lg bg-black/40 hover:bg-red-500/60 text-[#c3cad8]"><Trash2 className="w-3 h-3" /></button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {showModal && (
        <FactCardModal
          initial={editing}
          concepts={concepts}
          onClose={() => setShowModal(false)}
          onSave={save}
        />
      )}
    </div>
  );
}

function FactCardModal({
  initial,
  concepts,
  onClose,
  onSave,
}: {
  initial?: LearnFactCard | null;
  concepts: LearnConcept[];
  onClose: () => void;
  onSave: (payload: Partial<LearnFactCard>) => Promise<void>;
}) {
  const [front, setFront] = useState(initial?.front || '');
  const [back, setBack] = useState(initial?.back || '');
  const [conceptId, setConceptId] = useState<string | null>(initial?.concept_id || null);
  const [tags, setTags] = useState<string[]>(initial?.tags || []);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!front.trim()) return;
    setSaving(true);
    try {
      await onSave({ front: front.trim(), back, concept_id: conceptId, tags });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial?.id ? 'Редактировать карточку' : 'Новая факт-карта'} onClose={onClose}>
      <Field label="Вопрос / фронт карточки">
        <textarea rows={2} className={inputCls} value={front} onChange={(e) => setFront(e.target.value)} autoFocus />
      </Field>
      <Field label="Ответ / оборот карточки">
        <textarea rows={3} className={inputCls} value={back} onChange={(e) => setBack(e.target.value)} />
      </Field>
      <Field label="Понятие (необязательно)">
        <select className={inputCls} value={conceptId || ''} onChange={(e) => setConceptId(e.target.value || null)}>
          <option value="">— не привязано —</option>
          {concepts.map((c) => (
            <option key={c.id} value={c.id}>{c.icon} {c.name}</option>
          ))}
        </select>
      </Field>
      <Field label="Теги">
        <TagInput value={tags} onChange={setTags} />
      </Field>
      <div className="flex justify-end gap-2 pt-1">
        <button onClick={onClose} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]">Отмена</button>
        <button disabled={saving || !front.trim()} onClick={submit} className="px-5 py-2 rounded-xl bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] font-semibold text-sm">
          {saving ? 'Сохранение…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}

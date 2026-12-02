import React, { useEffect, useState } from 'react';
import { Pencil, Plus, Trash2 } from 'lucide-react';
import { bioApi } from '../../bioApi';
import { BioEntity, BioFactCard } from '../../bioTypes';
import { EntityBadge, Field, Modal, TagInput, inputCls } from './shared';

export function FactCardsView({
  entities,
  notify,
  filterEntityId,
  prefillCard,
  onConsumePrefill,
}: {
  entities: BioEntity[];
  notify: (m: string) => void;
  filterEntityId?: string | null;
  prefillCard?: { front: string; back?: string; entry_id?: string } | null;
  onConsumePrefill?: () => void;
}) {
  const [cards, setCards] = useState<BioFactCard[]>([]);
  const [flipped, setFlipped] = useState<Record<string, boolean>>({});
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<BioFactCard | null>(null);

  const load = () => {
    bioApi.listCards({ entity_id: filterEntityId || undefined }).then((r) => setCards(r.cards));
  };
  useEffect(load, [filterEntityId]);

  useEffect(() => {
    if (prefillCard) {
      setEditing({ front: prefillCard.front, back: prefillCard.back || '', entry_id: prefillCard.entry_id || null } as BioFactCard);
      setShowModal(true);
      onConsumePrefill?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillCard]);

  const save = async (payload: Partial<BioFactCard>) => {
    if (editing?.id) {
      await bioApi.updateCard(editing.id, payload);
      notify('Карточка обновлена');
    } else {
      await bioApi.createCard(payload);
      notify('Факт-карта создана');
    }
    load();
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить факт-карту?')) return;
    await bioApi.deleteCard(id);
    notify('Удалено');
    load();
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div className="text-sm text-[#9aa3b2]">Атомарные факты для быстрого повторения — переворачивай карточку кликом.</div>
        <button
          onClick={() => {
            setEditing(null);
            setShowModal(true);
          }}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110 shrink-0"
        >
          <Plus className="w-4 h-4" /> Новая факт-карта
        </button>
      </div>
      {cards.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">Пока нет факт-карт. Превращай важные выводы из базы знаний в атомарные карточки.</div>
      ) : (
        <div className="flex-1 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 content-start">
          {cards.map((c) => {
            const isFlipped = !!flipped[c.id];
            const entity = c.entity_id ? entities.find((e) => e.id === c.entity_id) : null;
            return (
              <div key={c.id} className="relative group" style={{ perspective: '1000px' }}>
                <div
                  onClick={() => setFlipped((f) => ({ ...f, [c.id]: !f[c.id] }))}
                  className="min-h-[160px] rounded-2xl border border-white/10 bg-gradient-to-br from-[#1a1f29] to-[#12151b] p-4 cursor-pointer transition-transform duration-300 flex flex-col"
                  style={{ transform: isFlipped ? 'rotateY(180deg)' : 'none', transformStyle: 'preserve-3d' }}
                >
                  <div style={{ backfaceVisibility: 'hidden' }} className={isFlipped ? 'hidden' : 'flex-1 flex flex-col'}>
                    <div className="text-[10px] uppercase tracking-wide text-[#767f91] mb-2">Факт</div>
                    <div className="text-sm font-semibold text-white flex-1">{c.front}</div>
                    {entity && (
                      <div className="mt-2">
                        <EntityBadge entity={entity} />
                      </div>
                    )}
                  </div>
                  <div
                    style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
                    className={isFlipped ? 'flex-1 flex flex-col absolute inset-0 p-4' : 'hidden'}
                  >
                    <div className="text-[10px] uppercase tracking-wide text-[#9ad1c9] mb-2">Подробнее</div>
                    <div className="text-sm text-[#c3cad8] flex-1 whitespace-pre-wrap">{c.back || '—'}</div>
                  </div>
                </div>
                <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition">
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      setEditing(c);
                      setShowModal(true);
                    }}
                    className="p-1.5 rounded-lg bg-black/40 hover:bg-black/60 text-[#c3cad8]"
                  >
                    <Pencil className="w-3 h-3" />
                  </button>
                  <button
                    onClick={(e) => {
                      e.stopPropagation();
                      remove(c.id);
                    }}
                    className="p-1.5 rounded-lg bg-black/40 hover:bg-red-500/60 text-[#c3cad8]"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {showModal && (
        <FactCardModal
          initial={editing || undefined}
          entities={entities}
          defaultEntityId={filterEntityId}
          onClose={() => setShowModal(false)}
          onSave={save}
        />
      )}
    </div>
  );
}

function FactCardModal({
  initial,
  entities,
  defaultEntityId,
  onClose,
  onSave,
}: {
  initial?: Partial<BioFactCard>;
  entities: BioEntity[];
  defaultEntityId?: string | null;
  onClose: () => void;
  onSave: (payload: Partial<BioFactCard>) => Promise<void>;
}) {
  const [front, setFront] = useState(initial?.front || '');
  const [back, setBack] = useState(initial?.back || '');
  const [entityId, setEntityId] = useState(initial?.entity_id || defaultEntityId || '');
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (!front.trim()) return;
    setSaving(true);
    try {
      await onSave({ front, back, entity_id: entityId || null, entry_id: initial?.entry_id || null });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal title={initial?.id ? 'Редактировать факт-карту' : 'Новая факт-карта'} onClose={onClose}>
      <Field label="Факт (лицевая сторона)">
        <textarea className={`${inputCls} min-h-[70px]`} value={front} onChange={(e) => setFront(e.target.value)} autoFocus placeholder="Короткий атомарный факт" />
      </Field>
      <Field label="Подробнее (оборот)">
        <textarea className={`${inputCls} min-h-[90px]`} value={back} onChange={(e) => setBack(e.target.value)} placeholder="Контекст, источник, нюансы…" />
      </Field>
      <Field label="Связать с сущностью">
        <select className={inputCls} value={entityId} onChange={(e) => setEntityId(e.target.value)}>
          <option value="">— не выбрано —</option>
          {entities.map((e) => (
            <option key={e.id} value={e.id}>
              {e.icon} {e.name}
            </option>
          ))}
        </select>
      </Field>
      <div className="flex justify-end gap-2 mt-4">
        <button onClick={onClose} className="px-4 py-2 rounded-lg text-sm text-[#9aa3b2] hover:text-white">
          Отмена
        </button>
        <button onClick={submit} disabled={saving || !front.trim()} className="px-4 py-2 rounded-lg text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110 disabled:opacity-50">
          {saving ? 'Сохраняю…' : 'Сохранить'}
        </button>
      </div>
    </Modal>
  );
}

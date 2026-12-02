import React, { useEffect, useMemo, useState } from 'react';
import { Archive, ArrowLeft, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import { bioApi } from '../../bioApi';
import { BioEntity, BioEntityKind, BioEntry, BioIntakeLog, ENTITY_KIND_LABELS, ENTRY_TYPE_ICONS, ENTRY_TYPE_LABELS } from '../../bioTypes';
import { EntityModal } from './EntityModal';
import { fmtDate, fmtDateTime, TagPill, timeAgo } from './shared';

const KIND_FILTERS: { id: BioEntityKind | 'all'; label: string }[] = [
  { id: 'all', label: 'Все' },
  { id: 'substance', label: 'Увлечения' },
  { id: 'topic', label: 'Темы' },
  { id: 'protocol', label: 'Методы' },
  { id: 'symptom', label: 'Наблюдения' },
  { id: 'goal', label: 'Цели' },
];

export function EntitiesView({
  entities,
  onRefresh,
  notify,
  openEntity,
  onOpenKnowledge,
}: {
  entities: BioEntity[];
  onRefresh: () => void;
  notify: (m: string) => void;
  openEntity?: string | null;
  onOpenKnowledge: (entityId: string) => void;
}) {
  const [kindFilter, setKindFilter] = useState<BioEntityKind | 'all'>('all');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState<Partial<BioEntity> | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(openEntity || null);

  useEffect(() => {
    if (openEntity) setSelectedId(openEntity);
  }, [openEntity]);

  const filtered = useMemo(() => {
    let rows = entities.filter((e) => !e.archived);
    if (kindFilter !== 'all') rows = rows.filter((e) => e.kind === kindFilter);
    if (q.trim()) {
      const needle = q.toLowerCase();
      rows = rows.filter((e) => e.name.toLowerCase().includes(needle) || e.description.toLowerCase().includes(needle) || e.aliases.some((a) => a.toLowerCase().includes(needle)));
    }
    return rows;
  }, [entities, kindFilter, q]);

  const selected = entities.find((e) => e.id === selectedId) || null;

  const createNew = () => {
    setEditing(null);
    setShowModal(true);
  };

  const save = async (payload: Partial<BioEntity>) => {
    if (editing?.id) {
      await bioApi.updateEntity(editing.id, payload);
      notify('Сущность обновлена');
    } else {
      const created = await bioApi.createEntity(payload);
      notify('Добавлено в базу знаний');
      setSelectedId(created.id);
    }
    onRefresh();
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить тему/увлечение? Связанные записи и карточки останутся, но потеряют эту привязку.')) return;
    await bioApi.deleteEntity(id);
    if (selectedId === id) setSelectedId(null);
    notify('Удалено');
    onRefresh();
  };

  if (selected) {
    return (
      <EntityDetail
        entity={selected}
        onBack={() => setSelectedId(null)}
        onEdit={() => {
          setEditing(selected);
          setShowModal(true);
        }}
        onDelete={() => remove(selected.id)}
        onOpenKnowledge={onOpenKnowledge}
        notify={notify}
        onRefresh={onRefresh}
        entities={entities}
      />
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex flex-wrap items-center gap-2.5 mb-4">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7383]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Поиск темы или увлечения…"
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-white/[0.04] border border-white/10 text-sm text-[#e6e9ef] placeholder-[#6b7383] focus:outline-none focus:border-[#6fae8f]/50"
          />
        </div>
        <button onClick={createNew} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110">
          <Plus className="w-4 h-4" /> Новая сущность
        </button>
      </div>
      <div className="flex flex-wrap gap-1.5 mb-4">
        {KIND_FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setKindFilter(f.id)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium border transition ${
              kindFilter === f.id ? 'bg-white/[0.12] border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:text-white'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="text-center py-16 text-[#6b7383] text-sm">
            Пока пусто. Добавь первую тему или увлечение — это будут узлы твоего графа знаний.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {filtered.map((e) => (
              <button
                key={e.id}
                onClick={() => setSelectedId(e.id)}
                className="text-left p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] hover:border-white/20 transition group"
              >
                <div className="flex items-center justify-between mb-2">
                  <span className="text-2xl">{e.icon}</span>
                  <span className="text-[10px] uppercase tracking-wide text-[#767f91]">{ENTITY_KIND_LABELS[e.kind]}</span>
                </div>
                <div className="font-semibold text-sm text-white mb-1 group-hover:text-[#9ad1c9]">{e.name}</div>
                {e.description && <div className="text-xs text-[#9aa3b2] line-clamp-2 mb-2">{e.description}</div>}
                <div className="flex items-center gap-3 text-[11px] text-[#767f91]">
                  <span>📄 {e.entries_count}</span>
                  {e.kind === 'substance' && <span>💊 {e.intake_count}</span>}
                </div>
              </button>
            ))}
          </div>
        )}
      </div>
      {showModal && (
        <EntityModal
          initial={editing || undefined}
          onClose={() => setShowModal(false)}
          onSave={save}
        />
      )}
    </div>
  );
}

function EntityDetail({
  entity,
  onBack,
  onEdit,
  onDelete,
  onOpenKnowledge,
  notify,
  onRefresh,
  entities,
}: {
  entity: BioEntity;
  onBack: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenKnowledge: (id: string) => void;
  notify: (m: string) => void;
  onRefresh: () => void;
  entities: BioEntity[];
}) {
  const [entries, setEntries] = useState<BioEntry[]>([]);
  const [intake, setIntake] = useState<BioIntakeLog[]>([]);
  const [related, setRelated] = useState<{ ref: string; label: string }[]>([]);

  useEffect(() => {
    let alive = true;
    bioApi.listEntries({ entity_id: entity.id }).then((r) => alive && setEntries(r.entries));
    if (entity.kind === 'substance') {
      bioApi.listIntake({ entity_id: entity.id }).then((r) => alive && setIntake(r.intake));
    } else {
      setIntake([]);
    }
    bioApi.listRelations(`entity:${entity.id}`).then((r) => {
      if (!alive) return;
      const others = r.relations.map((rel) => {
        const otherRef = rel.from_ref === `entity:${entity.id}` ? rel.to_ref : rel.from_ref;
        const [, otherId] = otherRef.split(':');
        const otherEntity = entities.find((e) => e.id === otherId);
        return { ref: otherRef, label: otherEntity ? `${otherEntity.icon} ${otherEntity.name}` : otherRef, relation_type: rel.relation_type };
      });
      setRelated(others as any);
    });
    return () => {
      alive = false;
    };
  }, [entity.id, entities]);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      <div className="flex items-center gap-2 mb-4">
        <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-white/10 text-[#9aa3b2]">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <span className="text-2xl">{entity.icon}</span>
        <div className="flex-1 min-w-0">
          <div className="font-bold text-white truncate">{entity.name}</div>
          <div className="text-[11px] text-[#767f91]">{ENTITY_KIND_LABELS[entity.kind]}</div>
        </div>
        <button onClick={onEdit} className="p-2 rounded-lg hover:bg-white/10 text-[#9aa3b2]" title="Редактировать">
          <Pencil className="w-4 h-4" />
        </button>
        <button onClick={onDelete} className="p-2 rounded-lg hover:bg-red-500/10 text-[#9aa3b2] hover:text-red-400" title="Удалить">
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
      <div className="flex-1 overflow-y-auto pr-1 space-y-5">
        {entity.description && <p className="text-sm text-[#c3cad8] leading-relaxed">{entity.description}</p>}
        {entity.aliases.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {entity.aliases.map((a) => (
              <TagPill key={a}>{a}</TagPill>
            ))}
          </div>
        )}
        {entity.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {entity.tags.map((t) => (
              <TagPill key={t} color={entity.color}>
                #{t}
              </TagPill>
            ))}
          </div>
        )}

        {related.length > 0 && (
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[#767f91] mb-2">Связано с</div>
            <div className="flex flex-wrap gap-1.5">
              {related.map((r: any) => (
                <span key={r.ref} className="px-2.5 py-1 rounded-full text-xs bg-white/[0.05] border border-white/10 text-[#c3cad8]">
                  {r.relation_type} → {r.label}
                </span>
              ))}
            </div>
          </div>
        )}

        <div>
          <div className="flex items-center justify-between mb-2">
            <div className="text-xs font-semibold uppercase tracking-wide text-[#767f91]">
              База знаний ({entries.length})
            </div>
            <button onClick={() => onOpenKnowledge(entity.id)} className="text-[11px] text-[#9ad1c9] hover:underline">
              открыть в базе знаний →
            </button>
          </div>
          {entries.length === 0 ? (
            <div className="text-xs text-[#6b7383]">Пока нет записей по этой теме.</div>
          ) : (
            <div className="space-y-2">
              {entries.slice(0, 6).map((en) => (
                <div key={en.id} className="p-3 rounded-xl bg-white/[0.03] border border-white/10">
                  <div className="flex items-center gap-2 text-[11px] text-[#767f91] mb-1">
                    <span>{ENTRY_TYPE_ICONS[en.type]}</span>
                    <span>{ENTRY_TYPE_LABELS[en.type]}</span>
                    <span>·</span>
                    <span>{timeAgo(en.created_at)}</span>
                  </div>
                  <div className="text-sm text-white font-medium mb-0.5 truncate">{en.title || '(без названия)'}</div>
                  <div className="text-xs text-[#9aa3b2] line-clamp-2">{en.content}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {entity.kind === 'substance' && (
          <div>
            <div className="text-xs font-semibold uppercase tracking-wide text-[#767f91] mb-2">
              Дневник активности ({intake.length})
            </div>
            {intake.length === 0 ? (
              <div className="text-xs text-[#6b7383]">Ещё не было активности.</div>
            ) : (
              <div className="space-y-1.5">
                {intake.slice(0, 8).map((i) => (
                  <div key={i.id} className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-white/[0.03] border border-white/10">
                    <span className="text-[#c3cad8]">{fmtDateTime(i.taken_at)}</span>
                    <span className="text-white font-medium">
                      {i.dose ?? '—'} {i.unit}
                    </span>
                    <span className="text-[#767f91]">{i.route}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

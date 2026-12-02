import React, { useEffect, useState } from 'react';
import {
  ArrowLeft, BookOpen, CalendarDays, Mic, Network, Pencil, Puzzle, Trash2, Zap,
} from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnConcept, LearnTopic, TOPIC_STATUS_COLORS, TOPIC_STATUS_LABELS } from '../../learningTypes';
import { ConspectView } from './ConspectView';
import { LearnDiaryView } from './LearnDiaryView';
import { LearnGraphView } from './LearnGraphView';
import { LearnMindMapsView } from './LearnMindMapsView';
import { LearnFactCardsView } from './LearnFactCardsView';
import { LearnAudioView } from './LearnAudioView';
import { TopicModal } from './TopicModal';

type DetailTab = 'conspect' | 'diary' | 'graph' | 'mindmaps' | 'cards' | 'audio';

const TABS: { id: DetailTab; label: string; icon: any }[] = [
  { id: 'conspect', label: 'Конспект', icon: BookOpen },
  { id: 'diary', label: 'Дневник', icon: CalendarDays },
  { id: 'graph', label: 'Граф понятий', icon: Network },
  { id: 'mindmaps', label: 'Майнд-карты', icon: Puzzle },
  { id: 'cards', label: 'Проверка знаний', icon: Zap },
  { id: 'audio', label: 'Аудиомысли', icon: Mic },
];

export function TopicDetailView({
  topicId,
  onBack,
  notify,
  requestedEntryId,
  onEntryRequestConsumed,
}: {
  topicId: string;
  onBack: () => void;
  notify: (m: string) => void;
  requestedEntryId?: string | null;
  onEntryRequestConsumed?: () => void;
}) {
  const [topic, setTopic] = useState<LearnTopic | null>(null);
  const [concepts, setConcepts] = useState<LearnConcept[]>([]);
  const [tab, setTab] = useState<DetailTab>('conspect');
  const [showEdit, setShowEdit] = useState(false);
  const [focusConceptId, setFocusConceptId] = useState<string | null>(null);

  const load = () => {
    learningApi.getTopic(topicId).then(setTopic);
    learningApi.listConcepts({ topic_id: topicId }).then((r) => setConcepts(r.concepts));
  };
  useEffect(load, [topicId]);

  const remove = async () => {
    if (!confirm('Удалить тему вместе со всем конспектом, картами, карточками и дневником?')) return;
    await learningApi.deleteTopic(topicId);
    notify('Тема удалена');
    onBack();
  };

  if (!topic) return <div className="p-6 text-sm text-[#6b7383]">Загружаю тему…</div>;

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 mb-1">
        <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-white/10 text-[#9aa3b2]">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <span className="text-2xl">{topic.icon}</span>
        <h2 className="text-lg font-bold text-white">{topic.name}</h2>
        <span
          className="text-[10.5px] px-2 py-0.5 rounded-full font-medium border ml-1"
          style={{ color: TOPIC_STATUS_COLORS[topic.status], borderColor: `${TOPIC_STATUS_COLORS[topic.status]}55`, background: `${TOPIC_STATUS_COLORS[topic.status]}1a` }}
        >
          {TOPIC_STATUS_LABELS[topic.status]}
        </span>
        <div className="ml-auto flex items-center gap-2">
          <button onClick={() => setShowEdit(true)} className="flex items-center gap-1 text-xs text-[#9ad1c9] hover:underline"><Pencil className="w-3 h-3" /> изм.</button>
          <button onClick={remove} className="flex items-center gap-1 text-xs text-red-400 hover:underline"><Trash2 className="w-3 h-3" /> удалить</button>
        </div>
      </div>
      {topic.description && <p className="text-xs text-[#9aa3b2] mb-2 max-w-3xl">{topic.description}</p>}
      <div className="flex items-center gap-3 text-[11px] text-[#767f91] mb-3 flex-wrap">
        <span>{topic.concepts_count} понятий</span>
        <span>· {topic.entries_count} записей</span>
        <span>· {topic.cards_count} карточек</span>
        <span>· {Math.floor(topic.total_minutes / 60)} ч {topic.total_minutes % 60} мин изучения</span>
        {topic.source_name && (
          <span>
            · источник:{' '}
            {topic.source_url ? (
              <a href={topic.source_url} target="_blank" rel="noreferrer" className="text-[#9ad1c9] hover:underline">{topic.source_name}</a>
            ) : (
              topic.source_name
            )}
          </span>
        )}
      </div>

      <div className="flex gap-1 mb-4 overflow-x-auto border-b border-white/[0.06] pb-0">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => { setTab(t.id); setFocusConceptId(null); }}
            className={`flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium whitespace-nowrap border-b-2 transition ${
              tab === t.id ? 'border-[#9ad1c9] text-white' : 'border-transparent text-[#8891a3] hover:text-white'
            }`}
          >
            <t.icon className="w-3.5 h-3.5" /> {t.label}
          </button>
        ))}
      </div>

      <div className="flex-1 min-h-0">
        {tab === 'conspect' && <ConspectView topicId={topicId} concepts={concepts} notify={notify} focusConceptId={focusConceptId} requestedEntryId={requestedEntryId} onEntryRequestConsumed={onEntryRequestConsumed} />}
        {tab === 'diary' && <LearnDiaryView topicId={topicId} notify={notify} />}
        {tab === 'graph' && (
          <LearnGraphView
            topicId={topicId}
            notify={notify}
          />
        )}
        {tab === 'mindmaps' && <LearnMindMapsView topicId={topicId} notify={notify} />}
        {tab === 'cards' && <LearnFactCardsView topicId={topicId} concepts={concepts} notify={notify} />}
        {tab === 'audio' && <LearnAudioView topicId={topicId} notify={notify} />}
      </div>

      {showEdit && (
        <TopicModal
          initial={topic}
          onClose={() => setShowEdit(false)}
          onSave={async (payload) => {
            await learningApi.updateTopic(topicId, payload);
            notify('Тема обновлена');
            load();
          }}
        />
      )}
    </div>
  );
}

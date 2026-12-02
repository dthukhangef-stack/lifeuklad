import React, { useEffect, useState } from 'react';
import { Bot, GraduationCap, Network, Plus, Search } from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnStats, LearnTopic, LearnTopicStatus, TOPIC_STATUS_COLORS, TOPIC_STATUS_LABELS } from '../../learningTypes';
import { TopicModal } from './TopicModal';
import { TopicDetailView } from './TopicDetailView';
import { LearnGraphView } from './LearnGraphView';
import { AssistantDrawer } from '../AssistantDrawer';

type Tab = 'topics' | 'graph';

export function LearningApp({ onExit, notify, requestedEntry, onEntryRequestConsumed }: {
  onExit: () => void;
  notify: (m: string) => void;
  requestedEntry?: { topicId: string; entryId: string; seq: number } | null;
  onEntryRequestConsumed?: () => void;
}) {
  const [tab, setTab] = useState<Tab>('topics');
  const [topics, setTopics] = useState<LearnTopic[]>([]);
  const [stats, setStats] = useState<LearnStats | null>(null);
  const [statusFilter, setStatusFilter] = useState<LearnTopicStatus | null>(null);
  const [q, setQ] = useState('');
  const [showModal, setShowModal] = useState(false);
  const [activeTopicId, setActiveTopicId] = useState<string | null>(null);
  const [showAssistant, setShowAssistant] = useState(false);

  const load = () => {
    learningApi.listTopics({ status: statusFilter || undefined, q: q || undefined }).then((r) => setTopics(r.topics));
    learningApi.getStats().then(setStats);
  };

  useEffect(() => {
    const t = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter, q]);

  useEffect(() => {
    if (!requestedEntry) return;
    setTab('topics');
    setStatusFilter(null);
    setQ('');
    setActiveTopicId(requestedEntry.topicId);
  }, [requestedEntry?.seq]);

  const createTopic = async (payload: Partial<LearnTopic>) => {
    const created = await learningApi.createTopic(payload);
    notify('Тема создана');
    load();
    setActiveTopicId(created.id);
  };

  if (activeTopicId) {
    return (
      <div className="h-screen w-screen flex flex-col bg-[#0e1116] text-[#e6e9ef]">
        <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
        <header className="px-4 sm:px-6 py-2.5 flex items-center gap-3 border-b border-white/[0.06] shrink-0">
          <button onClick={onExit} title="Назад в Уклад" className="text-xs sm:text-[13px] text-[#6c7687] hover:text-white transition">← Уклад</button>
          <span className="font-bold text-[#aeb7c6]">Обучение</span>
        </header>
        <main className="flex-1 min-h-0 overflow-hidden p-4 sm:p-6">
          <TopicDetailView
            topicId={activeTopicId}
            onBack={() => { setActiveTopicId(null); load(); }}
            notify={notify}
            requestedEntryId={requestedEntry?.topicId === activeTopicId ? requestedEntry.entryId : null}
            onEntryRequestConsumed={onEntryRequestConsumed}
          />
        </main>
      </div>
    );
  }

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0e1116] text-[#e6e9ef]">
      <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
      <header className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-3 border-b border-white/[0.06] shrink-0">
        <button onClick={onExit} title="Назад в Уклад" className="text-xs sm:text-[13px] text-[#6c7687] hover:text-white transition">← Уклад</button>
        <span className="font-bold text-[#aeb7c6] flex items-center gap-1.5"><GraduationCap className="w-4 h-4" /> Обучение</span>
        <div className="flex gap-1 ml-2">
          <button onClick={() => setTab('topics')} className={`px-2.5 py-1 rounded-lg text-xs font-medium ${tab === 'topics' ? 'bg-white/10 text-white' : 'text-[#8891a3] hover:text-white'}`}>Темы</button>
          <button onClick={() => setTab('graph')} className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1 ${tab === 'graph' ? 'bg-white/10 text-white' : 'text-[#8891a3] hover:text-white'}`}>
            <Network className="w-3 h-3" /> Граф тем
          </button>
        </div>
        {tab === 'topics' && (
          <div className="relative ml-auto w-full sm:w-64">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-[#6b7383]" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Поиск по темам…"
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-white/[0.05] border border-white/10 text-xs text-[#e6e9ef] placeholder-[#6b7383] focus:outline-none focus:border-[#9ad1c9]/50"
            />
          </div>
        )}
        <button
          onClick={() => setShowAssistant(true)}
          title="Атлас — ИИ-агент раздела"
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#07080b] hover:brightness-110 transition"
          style={{ background: 'var(--brand-grad)' }}
        >
          <Bot className="w-3.5 h-3.5" /> Атлас
        </button>
        <button onClick={() => setShowModal(true)} className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#9ad1c9] text-[#06110c] hover:brightness-110 ${tab === 'topics' ? '' : 'ml-auto'}`}>
          <Plus className="w-3.5 h-3.5" /> Новая тема
        </button>
      </header>

      <main className="flex-1 min-h-0 overflow-hidden p-4 sm:p-6">
        {tab === 'graph' ? (
          <LearnGraphView onOpenTopic={(id) => setActiveTopicId(id)} notify={notify} />
        ) : (
          <div className="h-full overflow-y-auto">
            {stats && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-5">
                <StatCard label="Темы" value={stats.topics} />
                <StatCard label="Понятий" value={stats.concepts} />
                <StatCard label="Карточек к повтору" value={stats.cards_due} accent={stats.cards_due > 0} />
                <StatCard label="Минут изучения" value={stats.total_minutes} sub={`${stats.minutes_last_7d} за 7 дней`} />
              </div>
            )}

            <div className="flex flex-wrap gap-1.5 mb-4">
              <button
                onClick={() => setStatusFilter(null)}
                className={`px-2.5 py-1 rounded-full text-xs border ${!statusFilter ? 'bg-white/10 border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:bg-white/5'}`}
              >
                Все {stats ? `(${stats.topics})` : ''}
              </button>
              {(Object.keys(TOPIC_STATUS_LABELS) as LearnTopicStatus[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s === statusFilter ? null : s)}
                  className="px-2.5 py-1 rounded-full text-xs border transition"
                  style={{
                    borderColor: statusFilter === s ? TOPIC_STATUS_COLORS[s] : 'rgba(255,255,255,0.1)',
                    background: statusFilter === s ? `${TOPIC_STATUS_COLORS[s]}22` : 'transparent',
                    color: statusFilter === s ? TOPIC_STATUS_COLORS[s] : '#9aa3b2',
                  }}
                >
                  {TOPIC_STATUS_LABELS[s]} {stats ? `(${stats.topics_by_status[s] || 0})` : ''}
                </button>
              ))}
            </div>

            {topics.length === 0 ? (
              <div className="text-center py-16 text-[#6b7383] text-sm">
                Пока нет тем обучения. Создай первую — курс, книгу или направление, которое изучаешь.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {topics.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setActiveTopicId(t.id)}
                    className="text-left p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition group"
                  >
                    <div className="flex items-start justify-between mb-2">
                      <span className="text-2xl">{t.icon}</span>
                      <span
                        className="text-[10px] px-2 py-0.5 rounded-full font-medium border"
                        style={{ color: TOPIC_STATUS_COLORS[t.status], borderColor: `${TOPIC_STATUS_COLORS[t.status]}55`, background: `${TOPIC_STATUS_COLORS[t.status]}1a` }}
                      >
                        {TOPIC_STATUS_LABELS[t.status]}
                      </span>
                    </div>
                    <div className="font-semibold text-sm text-white mb-1 group-hover:text-[#9ad1c9]">{t.name}</div>
                    {t.description && <div className="text-xs text-[#9aa3b2] line-clamp-2 mb-2">{t.description}</div>}
                    <div className="flex items-center gap-2 text-[10.5px] text-[#767f91] flex-wrap">
                      <span>{t.concepts_count} понятий</span>
                      <span>· {t.entries_count} записей</span>
                      <span>· {Math.floor(t.total_minutes / 60)} ч {t.total_minutes % 60} мин</span>
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </main>

      {showModal && <TopicModal onClose={() => setShowModal(false)} onSave={createTopic} />}
      {showAssistant && <AssistantDrawer scope="learning" onClose={() => setShowAssistant(false)} />}
    </div>
  );
}

function StatCard({ label, value, sub, accent = false }: { label: string; value: number; sub?: string; accent?: boolean }) {
  return (
    <div className="p-3.5 rounded-2xl border border-white/10 bg-white/[0.03]">
      <div className="text-[10.5px] uppercase tracking-wide text-[#767f91] mb-1">{label}</div>
      <div className="lifeos-learning-stat-value text-xl font-bold tabular-nums" data-warning={accent ? 'true' : 'false'}>{value}</div>
      {sub && <div className="text-[10.5px] text-[#767f91] mt-0.5">{sub}</div>}
    </div>
  );
}

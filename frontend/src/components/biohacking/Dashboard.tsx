import React, { useEffect, useState } from 'react';
import { BookOpen, Brain, CalendarDays, Network, Plus, Sparkles, Zap } from 'lucide-react';
import { bioApi } from '../../bioApi';
import { BioEntry, BioStats, ENTRY_TYPE_ICONS, ENTRY_TYPE_LABELS } from '../../bioTypes';
import { fmtDateTime, timeAgo } from './shared';

const TYPE_ORDER = ['ai_answer', 'material', 'link', 'video', 'report', 'note', 'fact'] as const;

export function Dashboard({
  onNavigate,
  onQuickAddEntry,
  onQuickAddIntake,
  onOpenEntry,
}: {
  onNavigate: (tab: 'knowledge' | 'entities' | 'diary' | 'graph' | 'mindmaps' | 'cards') => void;
  onQuickAddEntry: () => void;
  onQuickAddIntake: () => void;
  onOpenEntry: (entry: BioEntry) => void;
}) {
  const [stats, setStats] = useState<BioStats | null>(null);

  const load = () => bioApi.getStats().then(setStats);
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, []);

  if (!stats) return <div className="p-6 text-sm text-[#6b7383]">Загружаю…</div>;

  const cards = [
    { label: 'Темы и увлечения', value: stats.entities, icon: Brain, tab: 'entities' as const },
    { label: 'Записей в базе знаний', value: stats.entries, icon: BookOpen, tab: 'knowledge' as const },
    { label: 'Факт-карт', value: stats.cards, icon: Zap, tab: 'cards' as const },
    { label: 'Связей в графе', value: stats.relations, icon: Network, tab: 'graph' as const },
  ];

  return (
    <div className="h-full overflow-y-auto pr-1">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
        <div>
          <h2 className="text-lg font-bold text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-[#9ad1c9]" /> Интересы · База знаний
          </h2>
          <p className="text-sm text-[#9aa3b2] mt-0.5">Твой второй мозг по увлечениям: знания, увлечения, связи и привычки в одном месте.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={onQuickAddEntry} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110">
            <Plus className="w-4 h-4" /> Запись
          </button>
          <button onClick={onQuickAddIntake} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-white/10 text-white hover:bg-white/15 border border-white/10">
            <Plus className="w-4 h-4" /> Приём
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
        {cards.map((c) => (
          <button key={c.label} onClick={() => onNavigate(c.tab)} className="text-left p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition">
            <c.icon className="w-4 h-4 text-[#9ad1c9] mb-2" />
            <div className="text-2xl font-bold text-white">{c.value}</div>
            <div className="text-[11px] text-[#9aa3b2]">{c.label}</div>
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.02]">
          <div className="flex items-center justify-between mb-3">
            <div className="font-semibold text-white flex items-center gap-2">
              <CalendarDays className="w-4 h-4 text-[#9ad1c9]" /> Сегодня в дневнике
            </div>
            <button onClick={() => onNavigate('diary')} className="text-[11px] text-[#9ad1c9] hover:underline">
              открыть календарь →
            </button>
          </div>
          {stats.today_intake.length === 0 ? (
            <div className="text-sm text-[#6b7383]">Сегодня ещё ничего не записано.</div>
          ) : (
            <div className="space-y-1.5">
              {stats.today_intake.map((i) => (
                <div key={i.id} className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-white/[0.03] border border-white/10">
                  <span className="flex items-center gap-1.5 text-[#c3cad8]">
                    <span>{i.entity_icon || '💊'}</span>
                    {i.entity_name || i.substance_name}
                  </span>
                  <span className="text-white font-medium">
                    {i.dose ?? '—'} {i.unit}
                  </span>
                  <span className="text-[#767f91]">{fmtDateTime(i.taken_at).split(',')[1]}</span>
                </div>
              ))}
            </div>
          )}
          <div className="mt-3 text-[11px] text-[#767f91]">За 7 дней зафиксировано активностей: {stats.intake_last_7d}</div>
        </div>

        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.02]">
          <div className="flex items-center justify-between mb-3">
            <div className="font-semibold text-white flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-[#9ad1c9]" /> Недавние записи
            </div>
            <button onClick={() => onNavigate('knowledge')} className="text-[11px] text-[#9ad1c9] hover:underline">
              вся база знаний →
            </button>
          </div>
          {stats.recent_entries.length === 0 ? (
            <div className="text-sm text-[#6b7383]">Пока ничего не сохранено.</div>
          ) : (
            <div className="space-y-2">
              {stats.recent_entries.map((e) => (
                <button
                  key={e.id}
                  type="button"
                  onClick={() => onOpenEntry(e)}
                  aria-label={`Открыть недавнюю запись: ${e.title || ENTRY_TYPE_LABELS[e.type]}`}
                  className="w-full text-left px-3 py-2 rounded-lg bg-white/[0.03] border border-white/10 hover:bg-white/[0.08] hover:border-sky-200 focus-visible:ring-2 focus-visible:ring-sky-300 transition"
                >
                  <span className="flex items-center gap-1.5 text-[11px] text-[#767f91] mb-0.5">
                    <span>{ENTRY_TYPE_ICONS[e.type]}</span>
                    {ENTRY_TYPE_LABELS[e.type]} · {timeAgo(e.created_at)}
                  </span>
                  <span className="block text-sm text-white truncate">{e.title || e.content.slice(0, 60)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {Object.keys(stats.entries_by_type).length > 0 && (
        <div className="mt-5 p-4 rounded-2xl border border-white/10 bg-white/[0.02]">
          <div className="font-semibold text-white mb-3 text-sm">По типам записей</div>
          <div className="flex flex-wrap gap-2">
            {TYPE_ORDER.filter((t) => stats.entries_by_type[t]).map((t) => (
              <span key={t} className="px-3 py-1.5 rounded-full text-xs bg-white/[0.05] border border-white/10 text-[#c3cad8]">
                {ENTRY_TYPE_ICONS[t]} {ENTRY_TYPE_LABELS[t]}: <b className="text-white">{stats.entries_by_type[t]}</b>
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

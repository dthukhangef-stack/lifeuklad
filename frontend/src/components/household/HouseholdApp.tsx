import React, { useEffect, useState } from 'react';
import { Bot, CheckSquare, Home, Lightbulb, ShoppingCart } from 'lucide-react';
import { householdApi } from '../../householdApi';
import { HouseholdStats } from '../../householdTypes';
import { ChoresView } from './ChoresView';
import { RoomNotesView } from './RoomNotesView';
import { ShoppingListView } from './ShoppingListView';
import { AssistantDrawer } from '../AssistantDrawer';

type Tab = 'chores' | 'notes' | 'shopping';

const NAV: { id: Tab; label: string; icon: any }[] = [
  { id: 'chores', label: 'Дела', icon: CheckSquare },
  { id: 'notes', label: 'Идеи и планы', icon: Lightbulb },
  { id: 'shopping', label: 'Покупки', icon: ShoppingCart },
];

export function HouseholdApp({ onExit, notify, requestedNote, requestedChore, onRequestConsumed }: {
  onExit: () => void;
  notify: (m: string) => void;
  requestedNote?: { noteId: string; seq: number } | null;
  requestedChore?: { choreId: string; seq: number } | null;
  onRequestConsumed?: () => void;
}) {
  const [tab, setTab] = useState<Tab>('chores');
  const [stats, setStats] = useState<HouseholdStats | null>(null);
  const [showAssistant, setShowAssistant] = useState(false);

  const loadStats = () => householdApi.getStats().then(setStats);
  useEffect(() => {
    loadStats();
  }, [tab]);

  useEffect(() => {
    if (requestedNote) setTab('notes');
    else if (requestedChore) setTab('chores');
  }, [requestedNote?.seq, requestedChore?.seq]);

  return (
    <div className="lifeos-household h-screen w-screen flex flex-col bg-[#0e1116] text-[#e6e9ef]">
      <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
      <header className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-3 border-b border-white/[0.06] shrink-0">
        <button onClick={onExit} title="Назад в Уклад" className="text-xs sm:text-[13px] text-[#6c7687] hover:text-white transition">← Уклад</button>
        <span className="font-bold text-[#aeb7c6] flex items-center gap-1.5"><Home className="w-4 h-4" /> Быт</span>
        {stats && (
          <div className="ml-auto flex items-center gap-3 text-[11px] text-[#767f91] flex-wrap">
            {stats.chores_overdue > 0 && <span className="text-[#d8706a] font-medium">{stats.chores_overdue} просрочено</span>}
            {stats.chores_due_today > 0 && <span className="text-[#e0b65c] font-medium">{stats.chores_due_today} сегодня</span>}
            {stats.shopping_pending > 0 && <span>{stats.shopping_pending} в списке покупок</span>}
          </div>
        )}
        <button
          onClick={() => setShowAssistant(true)}
          title="Атлас — ИИ-агент раздела"
          className={`lifeos-theme-action flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold transition ${stats ? '' : 'ml-auto'}`}
        >
          <Bot className="w-3.5 h-3.5" /> Атлас
        </button>
      </header>

      <div className="flex-1 min-h-0 flex overflow-hidden">
        <nav className="w-48 shrink-0 border-r border-white/[0.06] py-4 px-2 hidden md:flex flex-col gap-0.5 overflow-y-auto">
          {NAV.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm transition text-left ${
                tab === item.id ? 'bg-white/[0.1] text-white font-semibold' : 'text-[#9aa3b2] hover:bg-white/[0.05] hover:text-white'
              }`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </nav>
        <div className="md:hidden fixed bottom-0 left-0 right-0 z-30 bg-[#12151b] border-t border-white/10 flex overflow-x-auto">
          {NAV.map((item) => (
            <button
              key={item.id}
              onClick={() => setTab(item.id)}
              className={`flex-1 min-w-[72px] flex flex-col items-center gap-0.5 py-2 text-[10px] ${tab === item.id ? 'text-white' : 'text-[#767f91]'}`}
            >
              <item.icon className="w-4 h-4" />
              {item.label}
            </button>
          ))}
        </div>

        <main className="flex-1 min-w-0 overflow-hidden p-4 sm:p-6 pb-16 md:pb-6">
          {tab === 'chores' && <ChoresView notify={notify} requestedChore={requestedChore} onRequestConsumed={onRequestConsumed} />}
          {tab === 'notes' && <RoomNotesView notify={notify} requestedNote={requestedNote} onRequestConsumed={onRequestConsumed} />}
          {tab === 'shopping' && <ShoppingListView notify={notify} />}
        </main>
      </div>
      {showAssistant && <AssistantDrawer scope="household" onClose={() => setShowAssistant(false)} />}
    </div>
  );
}

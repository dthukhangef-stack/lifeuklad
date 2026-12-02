import React, { useEffect, useState } from 'react';
import { Bot, CalendarClock, LayoutDashboard, ReceiptText, Wallet2 } from 'lucide-react';
import { financeApi } from '../../financeApi';
import { FinStats } from '../../financeTypes';
import { OverviewView } from './OverviewView';
import { BillsView } from './BillsView';
import { LedgerView } from './LedgerView';
import { ForecastView } from './ForecastView';
import { AssistantDrawer } from '../AssistantDrawer';

type Tab = 'overview' | 'bills' | 'ledger' | 'forecast';

const NAV: { id: Tab; label: string; icon: any }[] = [
  { id: 'overview', label: 'Обзор', icon: LayoutDashboard },
  { id: 'bills', label: 'Платежи', icon: ReceiptText },
  { id: 'ledger', label: 'Журнал', icon: Wallet2 },
  { id: 'forecast', label: 'Прогноз', icon: CalendarClock },
];

export function FinanceApp({ onExit, notify }: { onExit: () => void; notify: (m: string) => void }) {
  const [tab, setTab] = useState<Tab>('overview');
  const [stats, setStats] = useState<FinStats | null>(null);
  const [showAssistant, setShowAssistant] = useState(false);

  useEffect(() => {
    financeApi.getStats().then(setStats);
  }, [tab]);

  return (
    <div className="h-screen w-screen flex flex-col bg-[#0e1116] text-[#e6e9ef]">
      <div className="h-[3px] w-full shrink-0 brand-accent-bar" />
      <header className="px-4 sm:px-6 py-2.5 flex flex-wrap items-center gap-3 border-b border-white/[0.06] shrink-0">
        <button onClick={onExit} title="Назад в Уклад" className="text-xs sm:text-[13px] text-[#6c7687] hover:text-white transition">← Уклад</button>
        <span className="font-bold text-[#aeb7c6] flex items-center gap-1.5"><Wallet2 className="w-4 h-4" /> Финансы</span>
        {stats && (
          <div className="ml-auto flex items-center gap-3 text-[11px] text-[#767f91] flex-wrap">
            <span className={stats.current_balance < 0 ? 'text-[#d8706a] font-medium' : ''}>Баланс: {stats.current_balance.toLocaleString('ru-RU')} ₽</span>
          </div>
        )}
        <button
          onClick={() => setShowAssistant(true)}
          title="Атлас — ИИ-агент раздела"
          className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-[#07080b] hover:brightness-110 transition ${stats ? '' : 'ml-auto'}`}
          style={{ background: 'var(--brand-grad)' }}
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
          {tab === 'overview' && <OverviewView notify={notify} />}
          {tab === 'bills' && <BillsView notify={notify} />}
          {tab === 'ledger' && <LedgerView notify={notify} />}
          {tab === 'forecast' && <ForecastView notify={notify} />}
        </main>
      </div>
      {showAssistant && <AssistantDrawer scope="finance" onClose={() => setShowAssistant(false)} />}
    </div>
  );
}

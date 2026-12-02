import React, { useEffect, useState } from 'react';
import { Pencil } from 'lucide-react';
import { financeApi } from '../../financeApi';
import { FinBalance, FinStats } from '../../financeTypes';
import { inputCls } from '../biohacking/shared';

export function OverviewView({ notify }: { notify: (m: string) => void }) {
  const [stats, setStats] = useState<FinStats | null>(null);
  const [balance, setBalanceState] = useState<FinBalance | null>(null);
  const [editingBalance, setEditingBalance] = useState(false);
  const [openingInput, setOpeningInput] = useState('0');

  const load = () => {
    financeApi.getStats().then(setStats);
    financeApi.getBalance().then(setBalanceState);
  };
  useEffect(load, []);

  const saveOpening = async () => {
    const val = Number(openingInput) || 0;
    await financeApi.setBalance(val);
    notify('Начальный баланс обновлён');
    setEditingBalance(false);
    load();
  };

  if (!stats || !balance) return null;

  const byCategory = Object.entries(stats.month_expense_by_category).sort((a, b) => b[1] - a[1]);

  return (
    <div className="h-full flex flex-col max-w-2xl">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10.5px] uppercase tracking-wide text-[#767f91]">Текущий баланс</span>
            <button onClick={() => { setEditingBalance(true); setOpeningInput(String(balance.opening_balance)); }} className="text-[#6b7383] hover:text-white"><Pencil className="w-3 h-3" /></button>
          </div>
          <div className={`text-2xl font-bold ${stats.current_balance < 0 ? 'text-red-300' : 'text-white'}`}>{stats.current_balance.toLocaleString('ru-RU')} ₽</div>
        </div>
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="text-[10.5px] uppercase tracking-wide text-[#767f91] mb-1">Доход за месяц</div>
          <div className="text-2xl font-bold text-emerald-300">+{stats.month_income.toLocaleString('ru-RU')} ₽</div>
        </div>
        <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="text-[10.5px] uppercase tracking-wide text-[#767f91] mb-1">Расход за месяц</div>
          <div className="text-2xl font-bold text-red-300">−{stats.month_expense.toLocaleString('ru-RU')} ₽</div>
        </div>
      </div>

      {editingBalance && (
        <div className="flex items-end gap-2 mb-5 p-3.5 rounded-xl bg-white/[0.03] border border-white/10">
          <div className="flex-1">
            <label className="block text-[11px] uppercase tracking-wide text-[#8891a3] mb-1.5">Начальный баланс (до учёта операций), ₽</label>
            <input type="number" className={inputCls} value={openingInput} onChange={(e) => setOpeningInput(e.target.value)} />
          </div>
          <button onClick={saveOpening} className="px-4 py-2 rounded-xl bg-[#9ad1c9] hover:brightness-110 text-[#06110c] font-semibold text-sm">Сохранить</button>
          <button onClick={() => setEditingBalance(false)} className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-sm text-[#cfd6e2]">Отмена</button>
        </div>
      )}

      <div className="text-xs text-[#9aa3b2] mb-4">Активных платежей: {stats.active_bills}. Чтобы проверить, хватит ли денег к определённой дате, открой вкладку «Прогноз».</div>

      {byCategory.length > 0 && (
        <div>
          <div className="text-[10.5px] uppercase tracking-wide text-[#767f91] mb-2">Расходы за месяц по категориям</div>
          <div className="space-y-1.5">
            {byCategory.map(([category, total]) => (
              <div key={category} className="flex items-center gap-3">
                <span className="text-xs text-[#c3cad8] w-28 shrink-0 truncate">{category}</span>
                <div className="flex-1 h-2 rounded-full bg-white/5 overflow-hidden">
                  <div className="h-full bg-[#9ad1c9]" style={{ width: `${Math.min(100, (total / (stats.month_expense || 1)) * 100)}%` }} />
                </div>
                <span className="text-xs text-[#9aa3b2] w-20 text-right shrink-0">{total.toLocaleString('ru-RU')} ₽</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

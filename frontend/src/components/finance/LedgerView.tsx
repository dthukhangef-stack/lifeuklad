import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { financeApi } from '../../financeApi';
import { FinTransaction, FinTxType } from '../../financeTypes';
import { TransactionModal } from './TransactionModal';

export function LedgerView({ notify }: { notify: (m: string) => void }) {
  const [txs, setTxs] = useState<FinTransaction[]>([]);
  const [typeFilter, setTypeFilter] = useState<FinTxType | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [defaultType, setDefaultType] = useState<FinTxType>('expense');

  const load = () => { financeApi.listTransactions({ type: typeFilter || undefined }).then((r) => setTxs(r.transactions)); };
  useEffect(load, [typeFilter]);

  const save = async (payload: Partial<FinTransaction>) => {
    await financeApi.createTransaction(payload);
    notify('Операция добавлена');
    load();
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить операцию?')) return;
    await financeApi.deleteTransaction(id);
    notify('Удалено');
    load();
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <div className="flex gap-1.5">
          <button onClick={() => setTypeFilter(null)} className={`px-2.5 py-1 rounded-full text-xs border ${!typeFilter ? 'bg-white/10 border-white/30 text-white' : 'border-white/10 text-[#9aa3b2] hover:bg-white/5'}`}>Все</button>
          <button onClick={() => setTypeFilter('income')} className={`px-2.5 py-1 rounded-full text-xs border ${typeFilter === 'income' ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300' : 'border-white/10 text-[#9aa3b2] hover:bg-white/5'}`}>Доходы</button>
          <button onClick={() => setTypeFilter('expense')} className={`px-2.5 py-1 rounded-full text-xs border ${typeFilter === 'expense' ? 'bg-red-500/20 border-red-500/40 text-red-300' : 'border-white/10 text-[#9aa3b2] hover:bg-white/5'}`}>Расходы</button>
        </div>
        <div className="flex gap-2">
          <button onClick={() => { setDefaultType('income'); setShowModal(true); }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300">
            <Plus className="w-3.5 h-3.5" /> Доход
          </button>
          <button onClick={() => { setDefaultType('expense'); setShowModal(true); }} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-red-500/15 hover:bg-red-500/25 border border-red-500/30 text-red-300">
            <Plus className="w-3.5 h-3.5" /> Расход
          </button>
        </div>
      </div>

      {txs.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">Журнал пуст. Добавь первую операцию или оплати платёж во вкладке «Платежи».</div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-1.5">
          {txs.map((t) => (
            <div key={t.id} className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-white/[0.03] border border-white/10 group">
              <span className="text-[11px] text-[#767f91] w-20 shrink-0">{new Date(t.date_str).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })}</span>
              <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-white/5 text-[#9aa3b2] border border-white/10 shrink-0">{t.category}</span>
              <span className="flex-1 text-xs text-[#c3cad8] truncate">{t.note}</span>
              <span className={`text-sm font-semibold shrink-0 ${t.type === 'income' ? 'text-emerald-300' : 'text-red-300'}`}>
                {t.type === 'income' ? '+' : '−'}{t.amount.toLocaleString('ru-RU')} ₽
              </span>
              <button onClick={() => remove(t.id)} className="p-1 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 opacity-0 group-hover:opacity-100 transition shrink-0">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {showModal && <TransactionModal defaultType={defaultType} onClose={() => setShowModal(false)} onSave={save} />}
    </div>
  );
}

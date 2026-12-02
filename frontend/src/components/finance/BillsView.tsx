import React, { useEffect, useState } from 'react';
import { CheckCircle2, Pencil, Plus, Trash2 } from 'lucide-react';
import { financeApi } from '../../financeApi';
import { FinBill } from '../../financeTypes';
import { BillModal } from './BillModal';

function dueColor(days: number | null): string {
  if (days === null) return '#8891a3';
  if (days < 0) return '#d8706a';
  if (days <= 2) return '#e0b65c';
  return '#8891a3';
}

export function BillsView({ notify }: { notify: (m: string) => void }) {
  const [bills, setBills] = useState<FinBill[]>([]);
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<FinBill | null>(null);

  const load = () => { financeApi.listBills().then((r) => setBills(r.bills)); };
  useEffect(load, []);

  const save = async (payload: Partial<FinBill>) => {
    if (editing?.id) {
      await financeApi.updateBill(editing.id, payload);
      notify('Платёж обновлён');
    } else {
      await financeApi.createBill(payload);
      notify('Платёж добавлен');
    }
    load();
  };

  const pay = async (bill: FinBill) => {
    if (!confirm(`Отметить «${bill.name}» (${bill.amount.toLocaleString('ru-RU')} ₽) оплаченным?`)) return;
    await financeApi.payBill(bill.id);
    notify('Платёж отмечен оплаченным, добавлен в журнал операций');
    load();
  };

  const remove = async (id: string) => {
    if (!confirm('Удалить этот платёж?')) return;
    await financeApi.deleteBill(id);
    notify('Удалено');
    load();
  };

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div className="text-sm text-[#9aa3b2]">Аренда, Сплит, интернет, связь, свет и другие регулярные или разовые платежи.</div>
        <button onClick={() => { setEditing(null); setShowModal(true); }} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#9ad1c9] text-[#06110c] hover:brightness-110 shrink-0">
          <Plus className="w-4 h-4" /> Новый платёж
        </button>
      </div>

      {bills.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">Пока нет платежей. Добавь аренду, Сплит, интернет, связь — и прогноз будет считать их автоматически.</div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-2">
          {bills.map((b) => (
            <div key={b.id} className="flex items-center gap-3 p-3.5 rounded-xl bg-white/[0.03] border border-white/10 group">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium text-sm text-white">{b.name}</span>
                  <span className="text-[10.5px] px-2 py-0.5 rounded-full bg-white/5 text-[#9aa3b2] border border-white/10">{b.category}</span>
                  {b.paid_current_period && <span className="text-[10.5px] text-emerald-300">оплачено</span>}
                </div>
                <div className="text-xs text-[#9aa3b2] mt-0.5">
                  {b.amount.toLocaleString('ru-RU')} ₽ · {b.is_recurring ? `каждый месяц, ${b.due_day}-го` : 'разово'}
                  {b.next_due_date && (
                    <span style={{ color: dueColor(b.days_until_due) }}> · {new Date(b.next_due_date).toLocaleDateString('ru-RU')} {b.days_until_due !== null ? `(через ${b.days_until_due} дн.)` : ''}</span>
                  )}
                </div>
              </div>
              <button onClick={() => pay(b)} className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-300 shrink-0">
                <CheckCircle2 className="w-3.5 h-3.5" /> Оплатить
              </button>
              <div className="flex gap-1 opacity-0 group-hover:opacity-100 transition shrink-0">
                <button onClick={() => { setEditing(b); setShowModal(true); }} className="p-1.5 rounded-lg hover:bg-white/10 text-[#9aa3b2]"><Pencil className="w-3.5 h-3.5" /></button>
                <button onClick={() => remove(b.id)} className="p-1.5 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400"><Trash2 className="w-3.5 h-3.5" /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showModal && <BillModal initial={editing} onClose={() => setShowModal(false)} onSave={save} />}
    </div>
  );
}

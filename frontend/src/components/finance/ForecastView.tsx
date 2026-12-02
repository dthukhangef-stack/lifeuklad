import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, Search, Wallet } from 'lucide-react';
import { financeApi } from '../../financeApi';
import { FinForecast } from '../../financeTypes';
import { inputCls } from '../biohacking/shared';

function addDays(d: Date, n: number): string {
  const c = new Date(d);
  c.setDate(c.getDate() + n);
  return c.toISOString().slice(0, 10);
}

// Количество дней периода: первый день считаем, последний — нет
// (т.е. просто разница дат в днях).
function periodDays(startStr: string, targetStr: string): number {
  const s = new Date(startStr + 'T00:00:00');
  const t = new Date(targetStr + 'T00:00:00');
  const days = Math.round((t.getTime() - s.getTime()) / 86400000);
  return Math.max(1, days);
}

const TODAY_STR = new Date().toISOString().slice(0, 10);

export function ForecastView({ notify }: { notify: (m: string) => void }) {
  const [startDate, setStartDate] = useState(TODAY_STR);
  const [targetDate, setTargetDate] = useState(addDays(new Date(), 14));
  const [result, setResult] = useState<FinForecast | null>(null);
  const [loading, setLoading] = useState(false);
  const [showDaily, setShowDaily] = useState(false);

  const run = async () => {
    setLoading(true);
    setShowDaily(false);
    try {
      const r = await financeApi.forecast(targetDate, startDate);
      setResult(r);
    } catch (e: any) {
      notify(e.message || 'Не удалось посчитать прогноз');
    } finally {
      setLoading(false);
    }
  };

  const isPeriod = result && result.start_date !== TODAY_STR;
  const days = result ? periodDays(result.start_date, result.target_date) : 0;
  const dailyNeeded = result ? result.shortfall / days : 0;

  return (
    <div className="h-full flex flex-col max-w-2xl">
      <div className="text-sm text-[#9aa3b2] mb-4">Сколько денег нужно на период — например, с сегодняшнего дня до даты X, или с одной зарплаты до другой.</div>
      <div className="flex items-end gap-2 mb-2 flex-wrap">
        <div className="flex-1 min-w-[140px]">
          <label className="block text-[11px] uppercase tracking-wide text-[#8891a3] mb-1.5">С какой даты</label>
          <input type="date" className={inputCls} value={startDate} min={TODAY_STR} onChange={(e) => setStartDate(e.target.value)} />
        </div>
        <div className="flex-1 min-w-[140px]">
          <label className="block text-[11px] uppercase tracking-wide text-[#8891a3] mb-1.5">По какую дату</label>
          <input type="date" className={inputCls} value={targetDate} min={startDate} onChange={(e) => setTargetDate(e.target.value)} />
        </div>
        <button onClick={run} disabled={loading} className="flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-semibold bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] shrink-0">
          <Search className="w-4 h-4" /> Посчитать
        </button>
      </div>
      <div className="flex items-center gap-1.5 mb-5 flex-wrap">
        <span className="text-[11px] text-[#6b7383] mr-1">Быстро:</span>
        <button onClick={() => { setStartDate(TODAY_STR); setTargetDate(addDays(new Date(), 7)); }} className="px-2.5 py-1 rounded-lg text-xs bg-white/5 hover:bg-white/10 text-[#9aa3b2]">Сегодня → +7д</button>
        <button onClick={() => { setStartDate(TODAY_STR); setTargetDate(addDays(new Date(), 14)); }} className="px-2.5 py-1 rounded-lg text-xs bg-white/5 hover:bg-white/10 text-[#9aa3b2]">Сегодня → +14д</button>
        <button onClick={() => { setStartDate(TODAY_STR); setTargetDate(addDays(new Date(), 30)); }} className="px-2.5 py-1 rounded-lg text-xs bg-white/5 hover:bg-white/10 text-[#9aa3b2]">Сегодня → +30д</button>
        <button
          onClick={() => {
            const d = new Date();
            const nextMonthFirst = new Date(d.getFullYear(), d.getMonth() + 1, 1);
            setStartDate(nextMonthFirst.toISOString().slice(0, 10));
            setTargetDate(new Date(d.getFullYear(), d.getMonth() + 2, 0).toISOString().slice(0, 10));
          }}
          className="px-2.5 py-1 rounded-lg text-xs bg-white/5 hover:bg-white/10 text-[#9aa3b2]"
        >
          Весь следующий месяц
        </button>
      </div>

      {result && (
        <div className="flex-1 overflow-y-auto space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03]">
              <div className="text-[10.5px] uppercase tracking-wide text-[#767f91] mb-1">
                Нужно {isPeriod ? 'за период' : `к ${new Date(result.target_date).toLocaleDateString('ru-RU')}`}
              </div>
              {isPeriod && (
                <div className="text-[11px] text-[#9aa3b2] mb-1">
                  {new Date(result.start_date).toLocaleDateString('ru-RU')} — {new Date(result.target_date).toLocaleDateString('ru-RU')}
                </div>
              )}
              <div className="text-xl font-bold text-white">{result.total_needed.toLocaleString('ru-RU')} ₽</div>
            </div>
            <div className="p-4 rounded-2xl border border-white/10 bg-white/[0.03]">
              <div className="text-[10.5px] uppercase tracking-wide text-[#767f91] mb-1">Текущий баланс</div>
              <div className="text-xl font-bold text-white">{result.current_balance.toLocaleString('ru-RU')} ₽</div>
            </div>
          </div>

          {result.shortfall > 0 ? (
            <div className="p-4 rounded-2xl bg-red-500/10 border border-red-500/30">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-red-300 mt-0.5 shrink-0" />
                <div className="flex-1">
                  <div className="text-sm font-semibold text-red-300">Не хватает {result.shortfall.toLocaleString('ru-RU')} ₽</div>
                  <div className="text-xs text-[#c3cad8] mt-0.5">Нужно найти эту сумму до указанной даты, чтобы закрыть все платежи вовремя.</div>
                </div>
              </div>

              {!showDaily ? (
                <button
                  onClick={() => setShowDaily(true)}
                  className="mt-3 flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/10 hover:bg-white/15 text-white border border-white/15"
                >
                  <Wallet className="w-3.5 h-3.5" /> Сколько нужно зарабатывать в день?
                </button>
              ) : (
                <div className="mt-3 pt-3 border-t border-red-500/20">
                  <div className="text-[10.5px] uppercase tracking-wide text-[#c99a9a] mb-1">
                    В день (период {days} дн.)
                  </div>
                  <div className="text-lg font-bold text-white">{Math.ceil(dailyNeeded).toLocaleString('ru-RU')} ₽ / день</div>
                  <div className="text-[11px] text-[#c3cad8] mt-0.5">
                    Начиная с {new Date(result.start_date).toLocaleDateString('ru-RU')} (включительно) и не позже {new Date(result.target_date).toLocaleDateString('ru-RU')} (не включая этот день).
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-start gap-2.5 p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30">
              <CheckCircle2 className="w-5 h-5 text-emerald-300 mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-emerald-300">Денег хватает</div>
                <div className="text-xs text-[#c3cad8] mt-0.5">Останется {result.surplus.toLocaleString('ru-RU')} ₽ после всех платежей из списка ниже.</div>
              </div>
            </div>
          )}

          <div>
            <div className="text-[10.5px] uppercase tracking-wide text-[#767f91] mb-2">Платежи в этом периоде ({result.items.length})</div>
            {result.items.length === 0 ? (
              <div className="text-xs text-[#6b7383]">За этот период платежей нет.</div>
            ) : (
              <div className="space-y-1.5">
                {result.items.map((it, i) => (
                  <div key={i} className="flex items-center gap-3 px-3.5 py-2 rounded-xl bg-white/[0.03] border border-white/10">
                    <span className="text-[11px] text-[#767f91] w-20 shrink-0">{new Date(it.due_date).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short' })}</span>
                    <span className="flex-1 text-xs text-[#c3cad8]">{it.name}</span>
                    <span className="text-sm font-semibold text-white">{it.amount.toLocaleString('ru-RU')} ₽</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

import React, { useEffect, useState } from 'react';
import { Plus, Trash2, X } from 'lucide-react';
import { householdApi } from '../../householdApi';
import { HouseholdShoppingItem, SHOPPING_CATEGORY_PRESETS } from '../../householdTypes';
import { inputCls } from '../biohacking/shared';

export function ShoppingListView({ notify }: { notify: (m: string) => void }) {
  const [items, setItems] = useState<HouseholdShoppingItem[]>([]);
  const [name, setName] = useState('');
  const [category, setCategory] = useState(SHOPPING_CATEGORY_PRESETS[0].id);

  const load = () => { householdApi.listShopping().then((r) => setItems(r.items)); };
  useEffect(load, []);

  const add = async () => {
    if (!name.trim()) return;
    await householdApi.createShoppingItem({ name: name.trim(), category });
    setName('');
    load();
  };

  const toggle = async (item: HouseholdShoppingItem) => {
    await householdApi.updateShoppingItem(item.id, { done: !item.done });
    load();
  };

  const remove = async (id: string) => {
    await householdApi.deleteShoppingItem(id);
    load();
  };

  const clearDone = async () => {
    await householdApi.clearDoneShopping();
    notify('Купленное убрано из списка');
    load();
  };

  const grouped = SHOPPING_CATEGORY_PRESETS.map((cat) => ({
    cat,
    items: items.filter((i) => i.category === cat.id),
  })).filter((g) => g.items.length > 0);
  const doneCount = items.filter((i) => i.done).length;

  return (
    <div className="h-full flex flex-col max-w-xl">
      <div className="flex items-center gap-2 mb-4">
        <input
          className={inputCls}
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && add()}
          placeholder="Что купить?"
        />
        <select className={`${inputCls} w-40 shrink-0`} value={category} onChange={(e) => setCategory(e.target.value)}>
          {SHOPPING_CATEGORY_PRESETS.map((c) => (
            <option key={c.id} value={c.id}>{c.label}</option>
          ))}
        </select>
        <button onClick={add} disabled={!name.trim()} className="p-2.5 rounded-xl bg-[#9ad1c9] hover:brightness-110 disabled:opacity-40 text-[#06110c] shrink-0">
          <Plus className="w-4 h-4" />
        </button>
      </div>

      {items.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">Список покупок пуст.</div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-4">
          {grouped.map((g) => (
            <div key={g.cat.id}>
              <div className="text-[10.5px] uppercase tracking-wide text-[#767f91] mb-1.5">{g.cat.label}</div>
              <div className="space-y-1">
                {g.items.map((item) => (
                  <div key={item.id} className="flex items-center gap-2.5 px-3 py-2 rounded-xl bg-white/[0.03] border border-white/10 group">
                    <input type="checkbox" checked={item.done} onChange={() => toggle(item)} className="w-4 h-4 accent-[#9ad1c9]" />
                    <span className={`flex-1 text-sm ${item.done ? 'line-through text-[#5e6678]' : 'text-[#e6e9ef]'}`}>{item.name}</span>
                    <button onClick={() => remove(item.id)} className="p-1 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 opacity-0 group-hover:opacity-100 transition">
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {doneCount > 0 && (
        <button onClick={clearDone} className="mt-3 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs text-[#9aa3b2] hover:text-white hover:bg-white/5 border border-white/10">
          <Trash2 className="w-3.5 h-3.5" /> Убрать купленное ({doneCount})
        </button>
      )}
    </div>
  );
}

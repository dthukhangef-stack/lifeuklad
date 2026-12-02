import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { BioEntity, ENTITY_KIND_LABELS } from '../../bioTypes';

export function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4" onMouseDown={onClose}>
      <div
        className={`w-full ${wide ? 'max-w-3xl' : 'max-w-lg'} max-h-[88vh] overflow-y-auto rounded-2xl bg-[#161a22] border border-white/10 shadow-2xl`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10 sticky top-0 bg-[#161a22] z-10">
          <h3 className="text-sm font-semibold text-white">{title}</h3>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-white/10 text-[#9aa3b2]">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-5">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block mb-3.5">
      <span className="block text-[11px] uppercase tracking-wide text-[#8891a3] mb-1.5">{label}</span>
      {children}
    </label>
  );
}

export const inputCls =
  'w-full px-3 py-2 rounded-lg bg-[#0e1116] border border-white/10 text-sm text-[#e6e9ef] placeholder-[#5a6273] focus:outline-none focus:border-[#6fae8f]/60';

export function TagPill({ children, color }: { children: React.ReactNode; color?: string }) {
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-medium border"
      style={{
        borderColor: color ? `${color}55` : 'rgba(255,255,255,0.14)',
        color: color || '#b7bfcc',
        background: color ? `${color}1a` : 'rgba(255,255,255,0.04)',
      }}
    >
      {children}
    </span>
  );
}

export function TagInput({ value, onChange, placeholder }: { value: string[]; onChange: (v: string[]) => void; placeholder?: string }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (v && !value.includes(v)) onChange([...value, v]);
    setDraft('');
  };
  return (
    <div>
      <div className="flex flex-wrap gap-1.5 mb-1.5">
        {value.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] bg-white/[0.06] border border-white/10 text-[#c7cedb]">
            {t}
            <button onClick={() => onChange(value.filter((x) => x !== t))} className="hover:text-white">
              <X className="w-2.5 h-2.5" />
            </button>
          </span>
        ))}
      </div>
      <input
        className={inputCls}
        value={draft}
        placeholder={placeholder || 'Тег и Enter…'}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            add();
          }
        }}
        onBlur={add}
      />
    </div>
  );
}

export function EntityBadge({ entity, onClick }: { entity: BioEntity; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition hover:brightness-110"
      style={{ borderColor: `${entity.color}55`, background: `${entity.color}1a`, color: entity.color }}
    >
      <span>{entity.icon}</span>
      {entity.name}
    </button>
  );
}

export function EntityMultiPicker({
  entities,
  selected,
  onChange,
}: {
  entities: BioEntity[];
  selected: string[];
  onChange: (ids: string[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, []);
  const filtered = entities.filter((e) => e.name.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };
  return (
    <div className="relative" ref={ref}>
      <div className="flex flex-wrap gap-1.5 mb-1.5">
        {selected.map((id) => {
          const e = entities.find((x) => x.id === id);
          if (!e) return null;
          return (
            <span key={id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border" style={{ borderColor: `${e.color}55`, color: e.color, background: `${e.color}1a` }}>
              {e.icon} {e.name}
              <button onClick={() => toggle(id)} className="hover:text-white">
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          );
        })}
      </div>
      <input
        className={inputCls}
        placeholder="Привязать темы/увлечения…"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg bg-[#1c212c] border border-white/10 shadow-xl">
          {filtered.length === 0 && <div className="px-3 py-2 text-xs text-[#7a8294]">Ничего не найдено</div>}
          {filtered.map((e) => (
            <button
              key={e.id}
              type="button"
              onClick={() => toggle(e.id)}
              className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-white/[0.06] ${selected.includes(e.id) ? 'text-white bg-white/[0.04]' : 'text-[#c3cad8]'}`}
            >
              <span>{e.icon}</span>
              <span className="flex-1">{e.name}</span>
              <span className="text-[10px] text-[#747d8f]">{ENTITY_KIND_LABELS[e.kind]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function timeAgo(iso: string): string {
  const d = new Date(iso).getTime();
  const diff = (Date.now() - d) / 1000;
  if (diff < 60) return 'только что';
  if (diff < 3600) return `${Math.floor(diff / 60)} мин назад`;
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч назад`;
  if (diff < 86400 * 30) return `${Math.floor(diff / 86400)} дн назад`;
  return new Date(iso).toLocaleDateString('ru-RU');
}

export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function fmtDateTime(iso: string): string {
  return new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
}

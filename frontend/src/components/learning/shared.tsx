import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { LearnConcept } from '../../learningTypes';
import { inputCls } from '../biohacking/shared';

export function ConceptBadge({ concept, onClick }: { concept: LearnConcept; onClick?: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition hover:brightness-110"
      style={{ borderColor: `${concept.color}55`, background: `${concept.color}1a`, color: concept.color }}
    >
      <span>{concept.icon}</span>
      {concept.name}
    </button>
  );
}

export function ConceptMultiPicker({
  concepts,
  selected,
  onChange,
}: {
  concepts: LearnConcept[];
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
  const filtered = concepts.filter((c) => c.name.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id]);
  };
  return (
    <div className="relative" ref={ref}>
      <div className="flex flex-wrap gap-1.5 mb-1.5">
        {selected.map((id) => {
          const c = concepts.find((x) => x.id === id);
          if (!c) return null;
          return (
            <span key={id} className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] border" style={{ borderColor: `${c.color}55`, color: c.color, background: `${c.color}1a` }}>
              {c.icon} {c.name}
              <button onClick={() => toggle(id)} className="hover:text-white">
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          );
        })}
      </div>
      <input
        className={inputCls}
        placeholder="Привязать к понятиям темы…"
        value={q}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
      />
      {open && (
        <div className="absolute z-20 mt-1 w-full max-h-48 overflow-y-auto rounded-lg bg-[#1c212c] border border-white/10 shadow-xl">
          {filtered.length === 0 && <div className="px-3 py-2 text-xs text-[#7a8294]">Понятий пока нет — создай их на вкладке «Граф»</div>}
          {filtered.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => toggle(c.id)}
              className={`w-full flex items-center gap-2 px-3 py-1.5 text-left text-xs hover:bg-white/[0.06] ${selected.includes(c.id) ? 'text-white bg-white/[0.04]' : 'text-[#c3cad8]'}`}
            >
              <span>{c.icon}</span>
              <span className="flex-1">{c.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

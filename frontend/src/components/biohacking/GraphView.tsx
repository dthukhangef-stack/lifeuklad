import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link2, Trash2 } from 'lucide-react';
import { bioApi } from '../../bioApi';
import { BioEntity, BioEntry, BioGraph, BioGraphEdge, BioGraphNode, ENTITY_KIND_LABELS } from '../../bioTypes';
import { inputCls } from './shared';

interface SimNode extends BioGraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const RELATION_PRESETS = ['связано', 'пересекается с', 'развивает навык', 'поддерживает', 'вдохновляет', 'общий материал', 'источник для', 'часть практики'];

export function GraphView({ entities, onOpenEntity, onOpenEntry, notify }: {
  entities: BioEntity[];
  onOpenEntity: (id: string) => void;
  onOpenEntry: (entry: BioEntry) => void;
  notify: (m: string) => void;
}) {
  const [graph, setGraph] = useState<BioGraph | null>(null);
  const [nodes, setNodes] = useState<SimNode[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [relatedEntries, setRelatedEntries] = useState<BioEntry[]>([]);
  const [sourceEntries, setSourceEntries] = useState<BioEntry[]>([]);
  const [sourceEntriesLoading, setSourceEntriesLoading] = useState(false);
  const [linking, setLinking] = useState<string | null>(null);
  const [relType, setRelType] = useState(RELATION_PRESETS[0]);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const dims = { w: 900, h: 560 };

  const load = () => {
    bioApi.getGraph().then(setGraph);
  };
  useEffect(load, [entities.length]);

  useEffect(() => {
    if (!graph) return;
    const existing = new Map(nodes.map((n) => [n.ref, n]));
    const seeded: SimNode[] = graph.nodes.map((n, idx) => {
      const prev = existing.get(n.ref);
      if (prev) return { ...prev, ...n };
      const angle = (idx / Math.max(1, graph.nodes.length)) * Math.PI * 2;
      const r = Math.min(dims.w, dims.h) / 3;
      return {
        ...n,
        x: dims.w / 2 + r * Math.cos(angle) + (Math.random() - 0.5) * 30,
        y: dims.h / 2 + r * Math.sin(angle) + (Math.random() - 0.5) * 30,
        vx: 0,
        vy: 0,
      };
    });
    setNodes(seeded);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph]);

  const selectedEntityId = selected?.startsWith('entity:') ? selected.slice('entity:'.length) : null;
  const selectedNode = nodes.find((n) => n.ref === selected);
  const selectedEntity = selectedNode ? entities.find((entity) => entity.id === selectedNode.id) : null;
  const selectedEdge = graph?.edges.find((edge) => edge.id === selectedEdgeId) || null;

  useEffect(() => {
    let active = true;
    const ids = selectedEdge?.entry_ids || [];
    if (!ids.length) {
      setSourceEntries([]);
      setSourceEntriesLoading(false);
      return () => { active = false; };
    }
    setSourceEntriesLoading(true);
    Promise.all(ids.map((id) => bioApi.getEntry(id).catch(() => null)))
      .then((entries) => { if (active) setSourceEntries(entries.filter((entry): entry is BioEntry => !!entry)); })
      .finally(() => { if (active) setSourceEntriesLoading(false); });
    return () => { active = false; };
  }, [selectedEdge?.id]);

  useEffect(() => {
    if (!selectedEntityId) {
      setRelatedEntries([]);
      return;
    }
    let active = true;
    setRelatedEntries([]);
    bioApi.listEntries({ entity_id: selectedEntityId })
      .then((result) => { if (active) setRelatedEntries(result.entries); })
      .catch(() => { if (active) setRelatedEntries([]); });
    return () => { active = false; };
  }, [selectedEntityId]);

  // force simulation loop
  useEffect(() => {
    if (!graph || nodes.length === 0) return;
    let raf: number;
    let alive = true;
    const edges = graph.edges;
    const tick = () => {
      if (!alive) return;
      setNodes((prev) => {
        const next = prev.map((n) => ({ ...n }));
        const byRef = new Map(next.map((n) => [n.ref, n]));
        // repulsion
        for (let i = 0; i < next.length; i++) {
          for (let j = i + 1; j < next.length; j++) {
            const a = next[i];
            const b = next[j];
            let dx = a.x - b.x;
            let dy = a.y - b.y;
            let dist2 = dx * dx + dy * dy;
            if (dist2 < 1) dist2 = 1;
            const force = 2600 / dist2;
            const dist = Math.sqrt(dist2);
            const fx = (dx / dist) * force;
            const fy = (dy / dist) * force;
            if (dragRef.current?.id !== a.ref) {
              a.vx += fx;
              a.vy += fy;
            }
            if (dragRef.current?.id !== b.ref) {
              b.vx -= fx;
              b.vy -= fy;
            }
          }
        }
        // attraction along edges
        for (const e of edges) {
          const a = byRef.get(e.source);
          const b = byRef.get(e.target);
          if (!a || !b) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const target = 150;
          const force = (dist - target) * 0.012;
          const fx = (dx / dist) * force;
          const fy = (dy / dist) * force;
          if (dragRef.current?.id !== a.ref) {
            a.vx += fx;
            a.vy += fy;
          }
          if (dragRef.current?.id !== b.ref) {
            b.vx -= fx;
            b.vy -= fy;
          }
        }
        // center gravity + damping + integrate
        for (const n of next) {
          if (dragRef.current?.id === n.ref) continue;
          n.vx += (dims.w / 2 - n.x) * 0.0015;
          n.vy += (dims.h / 2 - n.y) * 0.0015;
          n.vx *= 0.82;
          n.vy *= 0.82;
          n.x += n.vx;
          n.y += n.vy;
          n.x = Math.max(30, Math.min(dims.w - 30, n.x));
          n.y = Math.max(30, Math.min(dims.h - 30, n.y));
        }
        return next;
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(raf);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [graph, nodes.length]);

  const onPointerDown = (n: SimNode, e: React.PointerEvent) => {
    e.stopPropagation();
    const svg = svgRef.current;
    if (!svg) return;
    const pt = toSvgPoint(svg, e.clientX, e.clientY);
    dragRef.current = { id: n.ref, offsetX: pt.x - n.x, offsetY: pt.y - n.y };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const svg = svgRef.current;
    if (!svg) return;
    const pt = toSvgPoint(svg, e.clientX, e.clientY);
    const { id, offsetX, offsetY } = dragRef.current;
    setNodes((prev) => prev.map((n) => (n.ref === id ? { ...n, x: pt.x - offsetX, y: pt.y - offsetY, vx: 0, vy: 0 } : n)));
  };

  const onPointerUp = () => {
    dragRef.current = null;
  };

  function toSvgPoint(svg: SVGSVGElement, cx: number, cy: number) {
    const rect = svg.getBoundingClientRect();
    return { x: ((cx - rect.left) / rect.width) * dims.w, y: ((cy - rect.top) / rect.height) * dims.h };
  }

  const handleNodeClick = async (n: SimNode) => {
    if (linking && linking !== n.ref) {
      await bioApi.createRelation({ from_ref: linking, to_ref: n.ref, relation_type: relType });
      notify('Связь добавлена');
      setLinking(null);
      setSelectedEdgeId(null);
      load();
      return;
    }
    setSelectedEdgeId(null);
    setSelected(n.ref === selected ? null : n.ref);
  };

  const deleteEdge = async (id: string) => {
    if (id.startsWith('cooc_')) return;
    await bioApi.deleteRelation(id);
    setSelectedEdgeId(null);
    load();
  };

  if (!graph) return <div className="text-sm text-[#6b7383] p-6">Загружаю граф…</div>;

  if (graph.nodes.length === 0) {
    return (
      <div className="h-full flex items-center justify-center text-center px-10">
        <div className="max-w-md">
          <div className="text-4xl mb-3">🕸️</div>
          <div className="text-white font-semibold mb-1">Граф пока пуст</div>
          <p className="text-sm text-[#9aa3b2]">
            Добавь темы и увлечения в разделе «Темы и увлечения», свяжи их записями базы знаний — и здесь появится карта связей между ними.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 mb-2 text-xs text-[#9aa3b2]">
        <Link2 className="w-3.5 h-3.5" />
        {linking ? (
          <span className="flex items-center gap-2">
            Выбери узел назначения для связи
            <select className="bg-[#0e1116] border border-white/10 rounded-md px-1.5 py-0.5 text-[#e6e9ef]" value={relType} onChange={(e) => setRelType(e.target.value)}>
              {RELATION_PRESETS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
            <button onClick={() => setLinking(null)} className="text-red-400 hover:underline">
              отмена
            </button>
          </span>
        ) : selectedEdge ? (
          <span className="flex items-center gap-2">
            Связь: <b className="text-white">{graph.nodes.find((node) => node.ref === selectedEdge.source)?.label || 'узел'} — {selectedEdge.relation_type} — {graph.nodes.find((node) => node.ref === selectedEdge.target)?.label || 'узел'}</b>
            <button onClick={() => setSelectedEdgeId(null)} className="text-[#9ad1c9] hover:underline">закрыть</button>
          </span>
        ) : selectedNode ? (
          <span className="flex items-center gap-2">
            Открыт узел: <b className="text-white">{selectedNode.label}</b>
            <button onClick={() => setLinking(selectedNode.ref)} className="text-[#9ad1c9] hover:underline">
              + связать с другим узлом
            </button>
          </span>
        ) : (
          <span>Нажми на узел, чтобы открыть тему и её записи; нажми на линию, чтобы увидеть смысл связи. Пунктир — общие записи базы знаний.</span>
        )}
      </div>
      {selectedEdge && (
        <section className="mb-2 p-3 rounded-2xl bg-white border border-slate-200 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-sm font-bold text-slate-900">
                {graph.nodes.find((node) => node.ref === selectedEdge.source)?.label || 'Узел'}
                <span className="mx-2 text-slate-400">→</span>
                {graph.nodes.find((node) => node.ref === selectedEdge.target)?.label || 'Узел'}
              </div>
              <div className="text-xs font-semibold text-sky-800 mt-0.5">{selectedEdge.relation_type}{selectedEdge.implicit ? ' · общая запись' : ''}</div>
              {selectedEdge.note && <p className="text-xs text-slate-600 mt-1">{selectedEdge.note}</p>}
            </div>
            <div className="flex items-center gap-2">
              {!selectedEdge.implicit && <button type="button" onClick={() => void deleteEdge(selectedEdge.id)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold"><Trash2 className="w-3.5 h-3.5" /> Удалить связь</button>}
              <button type="button" onClick={() => setSelectedEdgeId(null)} className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold">Свернуть</button>
            </div>
          </div>
          {selectedEdge.implicit && (
            <div className="mt-3 border-t border-slate-100 pt-2.5">
              <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">Общие записи — источник связи</div>
              {sourceEntries.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {sourceEntries.map((entry) => (
                    <button key={entry.id} type="button" onClick={() => onOpenEntry(entry)} className="max-w-full truncate rounded-lg border border-violet-100 bg-violet-50 px-2.5 py-1.5 text-left text-xs font-medium text-violet-800 hover:bg-violet-100">
                      {entry.title || entry.content.slice(0, 56) || 'Открыть запись'}
                    </button>
                  ))}
                </div>
              ) : <p className="text-xs text-slate-500">{sourceEntriesLoading ? 'Загружаю исходные записи…' : 'Исходные записи недоступны.'}</p>}
            </div>
          )}
        </section>
      )}
      {selectedNode && (
        <section className="mb-2 p-3 rounded-2xl bg-white border border-sky-200 shadow-sm max-h-48 overflow-y-auto">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><span>{selectedNode.icon}</span><span>{selectedNode.label}</span></div>
              {selectedEntity && <div className="text-[11px] font-semibold text-sky-800 mt-0.5">{ENTITY_KIND_LABELS[selectedEntity.kind]}</div>}
              {selectedEntity?.description && <p className="text-xs leading-relaxed text-slate-600 mt-1">{selectedEntity.description}</p>}
            </div>
            <div className="flex items-center gap-2">
              <button type="button" onClick={() => setLinking(selectedNode.ref)} className="px-3 py-1.5 rounded-lg border border-sky-200 text-sky-800 hover:bg-sky-50 text-xs font-semibold">Связать узел</button>
              <button type="button" onClick={() => onOpenEntity(selectedNode.id)} className="px-3 py-1.5 rounded-lg bg-sky-700 text-white hover:bg-sky-800 text-xs font-semibold">Открыть тему</button>
            </div>
          </div>
          <div className="mt-2 pt-2 border-t border-slate-100">
            <div className="text-[10px] uppercase tracking-wide text-slate-400 font-bold mb-1.5">Записи в этой теме</div>
            {relatedEntries.length ? (
              <div className="flex flex-wrap gap-1.5">
                {relatedEntries.slice(0, 8).map((entry) => (
                  <button key={entry.id} type="button" onClick={() => onOpenEntry(entry)} className="max-w-full truncate px-2.5 py-1.5 rounded-lg bg-violet-50 border border-violet-100 text-violet-800 text-xs font-medium hover:bg-violet-100">{entry.title || entry.content.slice(0, 48) || 'Запись без заголовка'}</button>
                ))}
              </div>
            ) : <p className="text-xs text-slate-500">Пока нет записей, связанных с этой темой.</p>}
          </div>
        </section>
      )}
      <div className="flex-1 min-h-0 rounded-2xl border border-white/10 bg-[#0b0d12] overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${dims.w} ${dims.h}`}
          className="w-full h-full"
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
        >
          {graph.edges.map((e) => {
            const a = nodes.find((n) => n.ref === e.source);
            const b = nodes.find((n) => n.ref === e.target);
            if (!a || !b) return null;
            const midX = (a.x + b.x) / 2;
            const midY = (a.y + b.y) / 2;
            return (
              <g
                key={e.id}
                className="cursor-pointer"
                role="button"
                tabIndex={0}
                aria-label={`Показать связь: ${graph.nodes.find((node) => node.ref === e.source)?.label || 'узел'} — ${e.relation_type} — ${graph.nodes.find((node) => node.ref === e.target)?.label || 'узел'}`}
                onClick={() => { setSelectedEdgeId(e.id); setSelected(null); setLinking(null); }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    setSelectedEdgeId(e.id);
                    setSelected(null);
                    setLinking(null);
                  }
                }}
              >
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={e.implicit ? 'rgba(100,116,139,0.28)' : 'rgba(14,116,144,0.55)'}
                  strokeWidth={e.implicit ? 1.2 : 1.8}
                  strokeDasharray={e.implicit ? '3,4' : undefined}
                />
                <text x={midX} y={midY} fontSize={9} fill="#64748b" textAnchor="middle" className="select-none">
                  {e.relation_type}
                </text>
              </g>
            );
          })}
          {nodes.map((n) => (
            <g
              key={n.ref}
              transform={`translate(${n.x},${n.y})`}
              className="cursor-pointer"
              role="button"
              tabIndex={0}
              aria-label={`Открыть узел: ${n.label}`}
              onPointerDown={(e) => onPointerDown(n, e)}
              onClick={() => void handleNodeClick(n)}
              onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); void handleNodeClick(n); } }}
            >
              <circle r={14 + Math.min(14, n.weight * 2)} fill={`${n.color}33`} stroke={n.color} strokeWidth={selected === n.ref || linking === n.ref ? 2.5 : 1.4} />
              <text y={4} textAnchor="middle" fontSize={13} className="select-none">
                {n.icon}
              </text>
              <text y={14 + Math.min(14, n.weight * 2) + 12} textAnchor="middle" fontSize={10} fill="#334155" className="select-none">
                {n.label.length > 16 ? n.label.slice(0, 15) + '…' : n.label}
              </text>
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
}

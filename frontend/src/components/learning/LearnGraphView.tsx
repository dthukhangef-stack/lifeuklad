import React, { useEffect, useRef, useState } from 'react';
import { Link2, Plus } from 'lucide-react';
import { learningApi } from '../../learningApi';
import { LearnGraph, LearnGraphNode } from '../../learningTypes';
import { inputCls } from '../biohacking/shared';
import { ConceptModal } from './ConceptModal';

interface SimNode extends LearnGraphNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

const CONCEPT_RELATIONS = ['связано', 'предпосылка для', 'расширяет', 'пример для', 'противоречит', 'часть'];
const TOPIC_RELATIONS = ['связано', 'предпосылка для', 'пересекается с', 'продолжение', 'тот же источник'];

export function LearnGraphView({
  topicId,
  onOpenTopic,
  notify,
}: {
  topicId?: string | null;
  onOpenTopic?: (id: string) => void;
  notify: (m: string) => void;
}) {
  const [graph, setGraph] = useState<LearnGraph | null>(null);
  const [nodes, setNodes] = useState<SimNode[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [linking, setLinking] = useState<string | null>(null);
  const [showConceptModal, setShowConceptModal] = useState(false);
  const presets = topicId ? CONCEPT_RELATIONS : TOPIC_RELATIONS;
  const [relType, setRelType] = useState(presets[0]);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const dims = { w: 900, h: 560 };

  const load = () => {
    learningApi.getGraph(topicId || undefined).then(setGraph);
  };
  useEffect(load, [topicId]);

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
      await learningApi.createRelation({ from_ref: linking, to_ref: n.ref, relation_type: relType });
      notify('Связь добавлена');
      setLinking(null);
      load();
      return;
    }
    setSelected(n.ref === selected ? null : n.ref);
  };

  const deleteEdge = async (id: string) => {
    await learningApi.deleteRelation(id);
    load();
  };

  const selectedNode = nodes.find((n) => n.ref === selected);
  const title = topicId ? 'Граф понятий темы' : 'Граф связей между темами';

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 mb-2 text-xs text-[#9aa3b2] flex-wrap">
        <Link2 className="w-3.5 h-3.5" />
        {linking ? (
          <span className="flex items-center gap-2">
            Выбери узел назначения для связи
            <select className="bg-[#0e1116] border border-white/10 rounded-md px-1.5 py-0.5 text-[#e6e9ef]" value={relType} onChange={(e) => setRelType(e.target.value)}>
              {presets.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
            <button onClick={() => setLinking(null)} className="text-red-400 hover:underline">отмена</button>
          </span>
        ) : selectedNode ? (
          <span className="flex items-center gap-2">
            Выбрано: <b className="text-white">{selectedNode.label}</b>
            <button onClick={() => setLinking(selectedNode.ref)} className="text-[#9ad1c9] hover:underline">+ связать с другим узлом</button>
            {!topicId && onOpenTopic && (
              <button onClick={() => onOpenTopic(selectedNode.id)} className="text-[#9ad1c9] hover:underline">открыть тему →</button>
            )}
          </span>
        ) : (
          <span>{title}. Перетаскивай узлы, кликни, чтобы связать с другим.</span>
        )}
        {topicId && (
          <button onClick={() => setShowConceptModal(true)} className="ml-auto flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-[#e6e9ef]">
            <Plus className="w-3.5 h-3.5" /> Понятие
          </button>
        )}
      </div>
      {!graph ? (
        <div className="text-sm text-[#6b7383] p-6">Загружаю граф…</div>
      ) : graph.nodes.length === 0 ? (
        <div className="h-full flex items-center justify-center text-center px-10">
          <div className="max-w-md">
            <div className="text-4xl mb-3">🕸️</div>
            <div className="text-white font-semibold mb-1">Граф пока пуст</div>
            <p className="text-sm text-[#9aa3b2]">
              {topicId ? 'Добавь понятия этой темы и свяжи их между собой.' : 'Создай несколько тем и свяжи их, чтобы увидеть карту между темами.'}
            </p>
            {topicId && (
              <button onClick={() => setShowConceptModal(true)} className="mt-4 flex items-center gap-1.5 mx-auto px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#9ad1c9] text-[#06110c] hover:brightness-110">
                <Plus className="w-4 h-4" /> Добавить понятие
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="flex-1 rounded-2xl border border-white/10 bg-[#0b0d12] overflow-hidden">
          <svg ref={svgRef} viewBox={`0 0 ${dims.w} ${dims.h}`} className="w-full h-full" onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerLeave={onPointerUp}>
            {graph.edges.map((e) => {
              const a = nodes.find((n) => n.ref === e.source);
              const b = nodes.find((n) => n.ref === e.target);
              if (!a || !b) return null;
              const midX = (a.x + b.x) / 2;
              const midY = (a.y + b.y) / 2;
              return (
                <g key={e.id}>
                  <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(154,209,201,0.45)" strokeWidth={1.6} />
                  <text x={midX} y={midY} fontSize={9} fill="#6b7383" textAnchor="middle" className="select-none">{e.relation_type}</text>
                  <circle cx={midX} cy={midY} r={6} fill="transparent" className="cursor-pointer" onClick={() => deleteEdge(e.id)}>
                    <title>Удалить связь</title>
                  </circle>
                </g>
              );
            })}
            {nodes.map((n) => (
              <g key={n.ref} transform={`translate(${n.x},${n.y})`} className="cursor-pointer" onPointerDown={(e) => onPointerDown(n, e)} onClick={() => handleNodeClick(n)}>
                <circle r={14 + Math.min(14, n.weight * 2)} fill={`${n.color}33`} stroke={n.color} strokeWidth={selected === n.ref || linking === n.ref ? 2.5 : 1.4} />
                <text y={4} textAnchor="middle" fontSize={13} className="select-none">{n.icon}</text>
                <text y={14 + Math.min(14, n.weight * 2) + 12} textAnchor="middle" fontSize={10} fill="#c3cad8" className="select-none">
                  {n.label.length > 16 ? n.label.slice(0, 15) + '…' : n.label}
                </text>
              </g>
            ))}
          </svg>
        </div>
      )}

      {showConceptModal && topicId && (
        <ConceptModal
          topicId={topicId}
          onClose={() => setShowConceptModal(false)}
          onSave={async (payload) => {
            await learningApi.createConcept(payload);
            notify('Понятие добавлено');
            load();
          }}
        />
      )}
    </div>
  );
}

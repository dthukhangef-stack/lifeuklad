import React, { useEffect, useRef, useState } from 'react';
import { ArrowLeft, Link2, Plus, Save, Trash2 } from 'lucide-react';
import { bioApi } from '../../bioApi';
import { BioMindmap, BioMindmapMeta, MindmapData, MindmapEdge, MindmapNode } from '../../bioTypes';
import { fmtDate } from './shared';

const NODE_COLORS = ['#9ad1c9', '#7691c9', '#c99a7e', '#c97e9a', '#a8c97e', '#8f7ec9'];

export function MindMapsView({ notify }: { notify: (m: string) => void }) {
  const [maps, setMaps] = useState<BioMindmapMeta[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);

  const load = () => {
    bioApi.listMindmaps().then((r) => setMaps(r.mindmaps));
  };
  useEffect(load, []);

  const createMap = async () => {
    const title = prompt('Название новой карты', 'Новая карта') || 'Новая карта';
    const created = await bioApi.createMindmap({ title, data_json: { nodes: [], edges: [] } });
    notify('Карта создана');
    load();
    setActiveId(created.id);
  };

  const removeMap = async (id: string) => {
    if (!confirm('Удалить эту ментальную карту?')) return;
    await bioApi.deleteMindmap(id);
    notify('Удалено');
    load();
    if (activeId === id) setActiveId(null);
  };

  if (activeId) {
    return <MindMapEditor mapId={activeId} onBack={() => { setActiveId(null); load(); }} notify={notify} />;
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center justify-between mb-4">
        <div className="text-sm text-[#9aa3b2]">Произвольные ментальные карты: стеки протоколов, причинно-следственные схемы, планы экспериментов.</div>
        <button onClick={createMap} className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#6fae8f] text-[#06110c] hover:brightness-110 shrink-0">
          <Plus className="w-4 h-4" /> Новая карта
        </button>
      </div>
      {maps.length === 0 ? (
        <div className="text-center py-16 text-[#6b7383] text-sm">Пока нет ни одной карты. Создай первую — например, «Стек для сна» или «Причины усталости».</div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {maps.map((m) => (
            <div key={m.id} className="p-4 rounded-2xl border border-white/10 bg-white/[0.03] hover:bg-white/[0.06] transition group relative">
              <button onClick={() => setActiveId(m.id)} className="text-left w-full">
                <div className="text-2xl mb-2">🧠</div>
                <div className="font-semibold text-sm text-white mb-1 group-hover:text-[#9ad1c9]">{m.title}</div>
                <div className="text-[11px] text-[#767f91]">Обновлено {fmtDate(m.updated_at)}</div>
              </button>
              <button onClick={() => removeMap(m.id)} className="absolute top-3 right-3 p-1.5 rounded-lg hover:bg-red-500/10 text-[#6b7383] hover:text-red-400 opacity-0 group-hover:opacity-100 transition">
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function MindMapEditor({ mapId, onBack, notify }: { mapId: string; onBack: () => void; notify: (m: string) => void }) {
  const [map, setMap] = useState<BioMindmap | null>(null);
  const [data, setData] = useState<MindmapData>({ nodes: [], edges: [] });
  const [connecting, setConnecting] = useState<string | null>(null);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const dragRef = useRef<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dims = { w: 1100, h: 620 };

  useEffect(() => {
    bioApi.getMindmap(mapId).then((m) => {
      setMap(m);
      setData(m.data_json || { nodes: [], edges: [] });
    });
  }, [mapId]);

  useEffect(() => {
    if (!dirty) return;
    const t = setTimeout(() => {
      bioApi.saveMindmap(mapId, { data_json: data }).then(() => setDirty(false));
    }, 700);
    return () => clearTimeout(t);
  }, [data, dirty, mapId]);

  const toSvgPoint = (cx: number, cy: number) => {
    const svg = svgRef.current;
    if (!svg) return { x: 0, y: 0 };
    const rect = svg.getBoundingClientRect();
    return { x: ((cx - rect.left) / rect.width) * dims.w, y: ((cy - rect.top) / rect.height) * dims.h };
  };

  const addNode = (x: number, y: number) => {
    const text = prompt('Текст узла', 'Новая мысль');
    if (text === null) return;
    const node: MindmapNode = { id: `n_${Math.random().toString(16).slice(2, 9)}`, x, y, text, color: NODE_COLORS[data.nodes.length % NODE_COLORS.length] };
    setData((d) => ({ ...d, nodes: [...d.nodes, node] }));
    setDirty(true);
  };

  const onCanvasDoubleClick = (e: React.MouseEvent) => {
    const pt = toSvgPoint(e.clientX, e.clientY);
    addNode(pt.x, pt.y);
  };

  const onNodePointerDown = (n: MindmapNode, e: React.PointerEvent) => {
    e.stopPropagation();
    const pt = toSvgPoint(e.clientX, e.clientY);
    dragRef.current = { id: n.id, offsetX: pt.x - n.x, offsetY: pt.y - n.y };
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current) return;
    const pt = toSvgPoint(e.clientX, e.clientY);
    const { id, offsetX, offsetY } = dragRef.current;
    setData((d) => ({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, x: pt.x - offsetX, y: pt.y - offsetY } : n)) }));
  };

  const onPointerUp = () => {
    if (dragRef.current) setDirty(true);
    dragRef.current = null;
  };

  const handleNodeClick = (n: MindmapNode) => {
    if (connecting && connecting !== n.id) {
      const edge: MindmapEdge = { id: `e_${Math.random().toString(16).slice(2, 9)}`, from: connecting, to: n.id };
      setData((d) => ({ ...d, edges: [...d.edges, edge] }));
      setDirty(true);
      setConnecting(null);
      return;
    }
    setSelectedNode(n.id === selectedNode ? null : n.id);
  };

  const editNodeText = (n: MindmapNode) => {
    const text = prompt('Текст узла', n.text);
    if (text === null) return;
    setData((d) => ({ ...d, nodes: d.nodes.map((x) => (x.id === n.id ? { ...x, text } : x)) }));
    setDirty(true);
  };

  const deleteNode = (id: string) => {
    setData((d) => ({ nodes: d.nodes.filter((n) => n.id !== id), edges: d.edges.filter((e) => e.from !== id && e.to !== id) }));
    setDirty(true);
    setSelectedNode(null);
  };

  const deleteEdge = (id: string) => {
    setData((d) => ({ ...d, edges: d.edges.filter((e) => e.id !== id) }));
    setDirty(true);
  };

  const renameMap = async () => {
    if (!map) return;
    const title = prompt('Название карты', map.title);
    if (!title) return;
    await bioApi.saveMindmap(mapId, { title });
    setMap({ ...map, title });
    notify('Переименовано');
  };

  if (!map) return <div className="p-6 text-sm text-[#6b7383]">Загружаю карту…</div>;

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-2 mb-2">
        <button onClick={onBack} className="p-1.5 rounded-lg hover:bg-white/10 text-[#9aa3b2]">
          <ArrowLeft className="w-4 h-4" />
        </button>
        <button onClick={renameMap} className="font-bold text-white hover:text-[#9ad1c9]">
          {map.title}
        </button>
        <span className="text-[11px] text-[#767f91] ml-2">{dirty ? 'сохраняю…' : 'сохранено'}</span>
        <div className="ml-auto flex items-center gap-2 text-xs text-[#9aa3b2]">
          {connecting ? (
            <span className="flex items-center gap-2">
              <Link2 className="w-3.5 h-3.5" /> Выбери второй узел
              <button onClick={() => setConnecting(null)} className="text-red-400 hover:underline">
                отмена
              </button>
            </span>
          ) : selectedNode ? (
            <span className="flex items-center gap-2">
              <button onClick={() => setConnecting(selectedNode)} className="text-[#9ad1c9] hover:underline">
                + связать
              </button>
              <button onClick={() => { const n = data.nodes.find((x) => x.id === selectedNode); if (n) editNodeText(n); }} className="text-[#9ad1c9] hover:underline">
                текст
              </button>
              <button onClick={() => deleteNode(selectedNode)} className="text-red-400 hover:underline">
                удалить
              </button>
            </span>
          ) : (
            <span>Двойной клик по полю — новый узел. Клик по узлу — выбрать.</span>
          )}
        </div>
      </div>
      <div className="flex-1 rounded-2xl border border-white/10 bg-[#0b0d12] overflow-hidden">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${dims.w} ${dims.h}`}
          className="w-full h-full cursor-crosshair"
          onDoubleClick={onCanvasDoubleClick}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerLeave={onPointerUp}
        >
          {data.edges.map((e) => {
            const a = data.nodes.find((n) => n.id === e.from);
            const b = data.nodes.find((n) => n.id === e.to);
            if (!a || !b) return null;
            return (
              <g key={e.id}>
                <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="rgba(154,209,201,0.5)" strokeWidth={1.6} />
                <circle cx={(a.x + b.x) / 2} cy={(a.y + b.y) / 2} r={7} fill="transparent" className="cursor-pointer" onClick={() => deleteEdge(e.id)}>
                  <title>Удалить связь</title>
                </circle>
              </g>
            );
          })}
          {data.nodes.map((n) => (
            <g key={n.id} transform={`translate(${n.x},${n.y})`} className="cursor-grab" onPointerDown={(e) => onNodePointerDown(n, e)} onClick={() => handleNodeClick(n)} onDoubleClick={(e) => { e.stopPropagation(); editNodeText(n); }}>
              <rect
                x={-70}
                y={-22}
                width={140}
                height={44}
                rx={14}
                fill={`${n.color}26`}
                stroke={n.color}
                strokeWidth={selectedNode === n.id || connecting === n.id ? 2.5 : 1.3}
              />
              <foreignObject x={-65} y={-18} width={130} height={36}>
                <div className="w-full h-full flex items-center justify-center text-center text-[11px] text-[#e6e9ef] leading-tight px-1 select-none">
                  {n.text}
                </div>
              </foreignObject>
            </g>
          ))}
          {data.nodes.length === 0 && (
            <text x={dims.w / 2} y={dims.h / 2} textAnchor="middle" fontSize={14} fill="#5a6273">
              Двойной клик здесь, чтобы создать первый узел
            </text>
          )}
        </svg>
      </div>
    </div>
  );
}

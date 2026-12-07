"use client";

import React, { useRef, useState } from "react";
import {
  Cpu,
  Database,
  Globe,
  HardDrive,
  Layers,
  Link2,
  Plus,
  Scale,
  Server,
  Trash2,
  ZoomIn,
  ZoomOut,
  RotateCcw,
} from "lucide-react";
import type { ArchEdge, ArchNode, ComponentMetrics, NodeType } from "@/lib/types";
import { NODE_DEFAULTS } from "@/lib/templates";

const NODE_META: Record<
  NodeType,
  { label: string; color: string; icon: React.ComponentType<{ className?: string }> }
> = {
  client: { label: "Client", color: "border-sky-500 bg-sky-500/10 text-sky-400", icon: Globe },
  load_balancer: { label: "Load Balancer", color: "border-violet-500 bg-violet-500/10 text-violet-400", icon: Scale },
  api_server: { label: "API Server", color: "border-indigo-500 bg-indigo-500/10 text-indigo-400", icon: Server },
  cache: { label: "LRU Cache", color: "border-emerald-500 bg-emerald-500/10 text-emerald-400", icon: HardDrive },
  database: { label: "Database", color: "border-amber-500 bg-amber-500/10 text-amber-400", icon: Database },
  message_queue: { label: "Message Queue", color: "border-pink-500 bg-pink-500/10 text-pink-400", icon: Layers },
  worker: { label: "Worker", color: "border-cyan-500 bg-cyan-500/10 text-cyan-400", icon: Cpu },
};

const NODE_W = 168;
const NODE_H = 82;

export function ArchitectureCanvas({
  nodes,
  edges,
  selectedNodeId,
  selectedEdgeId,
  metricsByNode,
  edgeTraffic,
  onSelectNode,
  onSelectEdge,
  onMoveNode,
  onAddNode,
  onConnect,
  onDeleteEdge,
}: {
  nodes: ArchNode[];
  edges: ArchEdge[];
  selectedNodeId: string | null;
  selectedEdgeId: string | null;
  metricsByNode: Record<string, ComponentMetrics>;
  edgeTraffic: Record<string, number>;
  onSelectNode: (id: string | null) => void;
  onSelectEdge: (id: string | null) => void;
  onMoveNode: (id: string, x: number, y: number) => void;
  onAddNode: (type: NodeType, x: number, y: number) => void;
  onConnect: (sourceId: string, targetId: string) => void;
  onDeleteEdge: (edgeId: string) => void;
}) {
  const [zoom, setZoom] = useState(1);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const [dragging, setDragging] = useState<{ id: string; offsetX: number; offsetY: number } | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);

  const nodeMap = Object.fromEntries(nodes.map((n) => [n.id, n]));

  function handlePointerDownNode(e: React.PointerEvent, node: ArchNode) {
    e.stopPropagation();
    if (connectFrom) {
      if (connectFrom !== node.id) {
        onConnect(connectFrom, node.id);
      }
      setConnectFrom(null);
      return;
    }
    onSelectEdge(null);
    onSelectNode(node.id);
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const pointerX = (e.clientX - rect.left) / zoom;
    const pointerY = (e.clientY - rect.top) / zoom;
    setDragging({ id: node.id, offsetX: pointerX - node.x, offsetY: pointerY - node.y });
  }

  function handlePointerMove(e: React.PointerEvent) {
    if (!dragging || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(12, Math.round((e.clientX - rect.left) / zoom - dragging.offsetX));
    const y = Math.max(12, Math.round((e.clientY - rect.top) / zoom - dragging.offsetY));
    onMoveNode(dragging.id, x, y);
  }

  function handleDropFromPalette(e: React.DragEvent) {
    e.preventDefault();
    const rawType = e.dataTransfer.getData("application/scalelab-node") as NodeType;
    if (!rawType || !NODE_DEFAULTS[rawType] || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(20, Math.round((e.clientX - rect.left) / zoom - NODE_W / 2));
    const y = Math.max(20, Math.round((e.clientY - rect.top) / zoom - NODE_H / 2));
    onAddNode(rawType, x, y);
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Component Palette + Canvas Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-white p-2.5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center gap-1.5">
          {(Object.keys(NODE_META) as NodeType[]).map((type) => {
            const meta = NODE_META[type];
            const Icon = meta.icon;
            return (
              <button
                key={type}
                draggable
                onDragStart={(e) => e.dataTransfer.setData("application/scalelab-node", type)}
                onClick={() => onAddNode(type, 100 + nodes.length * 36, 90 + (nodes.length % 4) * 70)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-indigo-400 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-indigo-500"
                title={`Click or drag to add ${meta.label}`}
              >
                <Plus className="h-3 w-3 text-indigo-500" />
                <Icon className="h-3.5 w-3.5" />
                {meta.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {connectFrom ? (
            <span className="rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-medium text-white">
              Click target node to connect (Esc/Cancel)
            </span>
          ) : null}
          <button
            onClick={() => setZoom((z) => Math.max(0.6, Math.round((z - 0.1) * 10) / 10))}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Zoom out"
          >
            <ZoomOut className="h-3.5 w-3.5" />
          </button>
          <span className="w-11 text-center font-mono text-xs text-slate-500">{Math.round(zoom * 100)}%</span>
          <button
            onClick={() => setZoom((z) => Math.min(1.5, Math.round((z + 0.1) * 10) / 10))}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Zoom in"
          >
            <ZoomIn className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={() => setZoom(1)}
            className="rounded-lg border border-slate-200 p-1.5 text-slate-600 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            aria-label="Reset zoom"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Interactive Canvas */}
      <div
        ref={canvasRef}
        onPointerMove={handlePointerMove}
        onPointerUp={() => setDragging(null)}
        onPointerLeave={() => setDragging(null)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={handleDropFromPalette}
        onClick={() => {
          setConnectFrom(null);
          onSelectNode(null);
          onSelectEdge(null);
        }}
        className="relative h-[430px] w-full overflow-auto rounded-xl border border-slate-200 bg-[radial-gradient(#cbd5e1_1px,transparent_1px)] [background-size:20px_20px] dark:border-slate-800 dark:bg-slate-950 dark:bg-[radial-gradient(#1e293b_1px,transparent_1px)]"
      >
        <div
          className="relative h-[640px] w-[1120px] origin-top-left"
          style={{ transform: `scale(${zoom})` }}
        >
          {/* SVG Edges */}
          <svg className="pointer-events-none absolute inset-0 h-full w-full">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#6366f1" />
              </marker>
            </defs>
            {edges.map((edge) => {
              const src = nodeMap[edge.source];
              const dst = nodeMap[edge.target];
              if (!src || !dst) return null;
              const x1 = src.x + NODE_W;
              const y1 = src.y + NODE_H / 2;
              const x2 = dst.x;
              const y2 = dst.y + NODE_H / 2;
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;
              const traffic = edgeTraffic[edge.id] || 0;
              const selected = selectedEdgeId === edge.id;
              return (
                <g key={edge.id} className="pointer-events-auto cursor-pointer" onClick={(e) => { e.stopPropagation(); onSelectNode(null); onSelectEdge(edge.id); }}>
                  <path
                    d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
                    fill="none"
                    stroke={selected ? "#f59e0b" : traffic > 0 ? "#6366f1" : "#64748b"}
                    strokeWidth={selected ? 3 : traffic > 0 ? 2.5 : 2}
                    strokeDasharray={traffic > 0 ? "6 4" : undefined}
                    markerEnd="url(#arrow)"
                  />
                  <rect x={midX - 36} y={midY - 11} width={72} height={20} rx={6} fill="#0f172a" opacity={0.85} />
                  <text x={midX} y={midY + 3} textAnchor="middle" fill="#e2e8f0" fontSize={10} fontFamily="monospace">
                    {traffic > 0 ? `${traffic} req` : `${edge.network_latency_ms}ms`}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Draggable Nodes */}
          {nodes.map((node) => {
            const meta = NODE_META[node.type];
            const Icon = meta.icon;
            const m = metricsByNode[node.id];
            const selected = selectedNodeId === node.id;
            const utilPct = m ? Math.round(m.utilization * 100) : 0;
            const isBottleneck = Boolean(m?.is_bottleneck);

            return (
              <div
                key={node.id}
                onPointerDown={(e) => handlePointerDownNode(e, node)}
                style={{ left: node.x, top: node.y, width: NODE_W, height: NODE_H }}
                className={`absolute select-none rounded-xl border-2 bg-white p-2.5 shadow-md transition-shadow dark:bg-slate-900 ${
                  isBottleneck
                    ? "border-rose-500 ring-2 ring-rose-500/40"
                    : selected
                      ? "border-indigo-500 ring-2 ring-indigo-500/30"
                      : connectFrom === node.id
                        ? "border-amber-400"
                        : "border-slate-300 dark:border-slate-700"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <div className="flex items-center gap-1.5 overflow-hidden">
                    <span className={`inline-flex rounded-md border p-1 ${meta.color}`}>
                      <Icon className="h-3.5 w-3.5" />
                    </span>
                    <span className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                      {node.label}
                    </span>
                  </div>
                  <button
                    title="Connect from this node to another node"
                    onClick={(e) => {
                      e.stopPropagation();
                      setConnectFrom(connectFrom === node.id ? null : node.id);
                    }}
                    className={`rounded p-1 hover:bg-slate-100 dark:hover:bg-slate-800 ${
                      connectFrom === node.id ? "bg-indigo-600 text-white" : "text-slate-400"
                    }`}
                  >
                    <Link2 className="h-3 w-3" />
                  </button>
                </div>

                <div className="mt-1.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                  <span>{node.replicas}x · c={node.concurrency}</span>
                  <span>
                    {node.type === "cache"
                      ? `LRU ${node.cache_capacity}`
                      : node.type === "load_balancer"
                        ? node.lb_strategy.replace(/_/g, " ")
                        : `${node.base_latency_ms}ms`}
                  </span>
                </div>

                {m && node.type !== "client" ? (
                  <div className="mt-1.5">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className={isBottleneck ? "font-semibold text-rose-500" : "text-slate-500"}>
                        Util {utilPct}%
                      </span>
                      <span className="font-mono text-slate-400">
                        {m.requests_dropped > 0 ? `${m.requests_dropped} drop` : `q=${m.max_queue_depth}`}
                      </span>
                    </div>
                    <div className="mt-0.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                      <div
                        className={`h-full ${utilPct >= 85 ? "bg-rose-500" : utilPct >= 60 ? "bg-amber-500" : "bg-emerald-500"}`}
                        style={{ width: `${utilPct}%` }}
                      />
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {selectedEdgeId ? (
        <div className="flex items-center justify-between rounded-lg border border-amber-400/50 bg-amber-50 px-3 py-2 text-xs dark:bg-amber-950/30">
          <span>Selected link: {selectedEdgeId}</span>
          <button
            onClick={() => onDeleteEdge(selectedEdgeId)}
            className="inline-flex items-center gap-1 rounded bg-rose-600 px-2 py-1 text-white hover:bg-rose-500"
          >
            <Trash2 className="h-3 w-3" /> Remove Link
          </button>
        </div>
      ) : null}
    </div>
  );
}

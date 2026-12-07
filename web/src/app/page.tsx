"use client";

import React, { useEffect, useState } from "react";
import {
  Cpu,
  Download,
  GitCompare,
  Moon,
  Play,
  RotateCcw,
  Sun,
  Undo2,
  Upload,
} from "lucide-react";
import { ARCHITECTURE_TEMPLATES, DEFAULT_WORKLOAD, NODE_DEFAULTS } from "@/lib/templates";
import type {
  ArchEdge,
  ArchNode,
  ArchitectureSpec,
  NodeType,
  SimulationResult,
  WorkloadConfig,
} from "@/lib/types";
import { ArchitectureCanvas } from "@/components/ArchitectureCanvas";
import { PropertyInspector } from "@/components/PropertyInspector";
import { MetricsPanel } from "@/components/MetricsPanel";
import { ComparisonModal } from "@/components/ComparisonModal";

export default function ScaleLabStudio() {
  const [dark, setDark] = useState(true);
  const [spec, setSpec] = useState<ArchitectureSpec>(ARCHITECTURE_TEMPLATES.cache_backed_api);
  const [history, setHistory] = useState<ArchitectureSpec[]>([]);
  const [workload, setWorkload] = useState<WorkloadConfig>(DEFAULT_WORKLOAD);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>("cache-1");
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const [result, setResult] = useState<SimulationResult | null>(null);
  const [running, setRunning] = useState(false);
  const [showCompare, setShowCompare] = useState(false);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", dark);
  }, [dark]);

  function commitSpec(next: ArchitectureSpec) {
    setHistory((h) => [...h.slice(-19), spec]);
    setSpec(next);
  }

  function undo() {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setSpec(prev);
  }

  function loadTemplate(key: string) {
    const tpl = ARCHITECTURE_TEMPLATES[key];
    if (!tpl) return;
    commitSpec(structuredClone(tpl));
    setSelectedNodeId(tpl.nodes[0]?.id ?? null);
    setSelectedEdgeId(null);
    setResult(null);
  }

  function addNode(type: NodeType, x: number, y: number) {
    const d = NODE_DEFAULTS[type];
    const id = `${type}-${Date.now().toString(36).slice(-4)}`;
    const node: ArchNode = {
      id,
      label: d.label,
      type,
      x,
      y,
      replicas: 1,
      weight: 1,
      concurrency: d.concurrency,
      queue_capacity: d.queue_capacity,
      base_latency_ms: d.base_latency_ms,
      read_latency_ms: d.read_latency_ms,
      write_latency_ms: d.write_latency_ms,
      jitter_ms: 0.5,
      cache_capacity: d.cache_capacity,
      lb_strategy: "round_robin",
    };
    commitSpec({ ...spec, nodes: [...spec.nodes, node] });
    setSelectedNodeId(id);
  }

  function moveNode(id: string, x: number, y: number) {
    setSpec((prev) => ({
      ...prev,
      nodes: prev.nodes.map((n) => (n.id === id ? { ...n, x, y } : n)),
    }));
  }

  function updateNode(id: string, patch: Partial<ArchNode>) {
    commitSpec({
      ...spec,
      nodes: spec.nodes.map((n) => (n.id === id ? { ...n, ...patch } : n)),
    });
  }

  function deleteNode(id: string) {
    commitSpec({
      ...spec,
      nodes: spec.nodes.filter((n) => n.id !== id),
      edges: spec.edges.filter((e) => e.source !== id && e.target !== id),
      failures: spec.failures.filter((f) => f.node_id !== id),
    });
    if (selectedNodeId === id) setSelectedNodeId(null);
  }

  function connectNodes(source: string, target: string) {
    if (spec.edges.some((e) => e.source === source && e.target === target)) return;
    const edge: ArchEdge = {
      id: `e-${Date.now().toString(36).slice(-4)}`,
      source,
      target,
      network_latency_ms: 1.2,
      network_jitter_ms: 0.2,
    };
    commitSpec({ ...spec, edges: [...spec.edges, edge] });
  }

  function updateEdge(id: string, patch: Partial<ArchEdge>) {
    commitSpec({
      ...spec,
      edges: spec.edges.map((e) => (e.id === id ? { ...e, ...patch } : e)),
    });
  }

  function deleteEdge(id: string) {
    commitSpec({ ...spec, edges: spec.edges.filter((e) => e.id !== id) });
    if (selectedEdgeId === id) setSelectedEdgeId(null);
  }

  function toggleFailure(nodeId: string, startMs: number, endMs: number, enabled: boolean) {
    const others = spec.failures.filter((f) => f.node_id !== nodeId);
    commitSpec({
      ...spec,
      failures: enabled ? [...others, { node_id: nodeId, start_ms: startMs, end_ms: endMs }] : others,
    });
  }

  async function runSimulation() {
    setRunning(true);
    try {
      const resp = await fetch("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          nodes: spec.nodes,
          edges: spec.edges,
          failures: spec.failures,
          workload,
        }),
      });
      const data = (await resp.json()) as SimulationResult;
      setResult(data);
    } finally {
      setRunning(false);
    }
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify({ spec, workload }, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${spec.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.scalelab.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function importJson(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((text) => {
      try {
        const parsed = JSON.parse(text);
        if (parsed.spec?.nodes && parsed.spec?.edges) {
          commitSpec(parsed.spec);
          if (parsed.workload) setWorkload(parsed.workload);
          setResult(null);
        }
      } catch {
        // ignore invalid json
      }
    });
  }

  const selectedNode = spec.nodes.find((n) => n.id === selectedNodeId) ?? null;
  const selectedEdge = spec.edges.find((e) => e.id === selectedEdgeId) ?? null;
  const metricsByNode = Object.fromEntries((result?.components ?? []).map((c) => [c.node_id, c]));

  return (
    <div className="min-h-screen">
      {/* Top Navbar */}
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <span className="text-base font-bold tracking-tight">ScaleLab</span>
              <span className="ml-2 rounded-full bg-indigo-500/10 px-2 py-0.5 text-[11px] font-medium text-indigo-600 dark:text-indigo-300">
                C++20 DES Engine
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Architecture template"
              onChange={(e) => loadTemplate(e.target.value)}
              defaultValue="cache_backed_api"
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-900"
            >
              {Object.entries(ARCHITECTURE_TEMPLATES).map(([k, tpl]) => (
                <option key={k} value={k}>Template: {tpl.name}</option>
              ))}
            </select>

            <button
              onClick={undo}
              disabled={history.length === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs hover:bg-slate-100 disabled:opacity-40 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Undo2 className="h-3.5 w-3.5" /> Undo
            </button>
            <button
              onClick={exportJson}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <Download className="h-3.5 w-3.5" /> Export
            </button>
            <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
              <Upload className="h-3.5 w-3.5" /> Import
              <input type="file" accept=".json" className="hidden" onChange={importJson} />
            </label>
            <button
              onClick={() => setShowCompare(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <GitCompare className="h-3.5 w-3.5" /> Compare
            </button>
            <button
              onClick={() => setResult(null)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
            <button
              disabled={running}
              onClick={runSimulation}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-500 disabled:opacity-50"
            >
              <Play className="h-3.5 w-3.5" /> {running ? "Running C++..." : "Run C++ Simulation"}
            </button>
            <button
              aria-label="Toggle theme"
              onClick={() => setDark(!dark)}
              className="rounded-lg border border-slate-300 p-1.5 dark:border-slate-700"
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {/* Compact Product Intro */}
        <section className="rounded-2xl border border-slate-200 bg-gradient-to-r from-indigo-600/10 via-sky-500/5 to-emerald-500/10 p-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-bold tracking-tight">
                Design Distributed Architectures. Simulate Real Queueing & Bottlenecks.
              </h1>
              <p className="mt-1 max-w-3xl text-xs text-slate-600 dark:text-slate-300">
                {spec.description}
              </p>
            </div>
            {/* Workload Controls */}
            <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-5">
              <div>
                <label className="text-[11px] text-slate-500">Target RPS</label>
                <input
                  type="number"
                  min={10}
                  max={10000}
                  value={workload.requests_per_second}
                  onChange={(e) => setWorkload({ ...workload, requests_per_second: Number(e.target.value) })}
                  className="mt-0.5 w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Duration (ms)</label>
                <input
                  type="number"
                  min={1000}
                  max={60000}
                  step={1000}
                  value={workload.duration_ms}
                  onChange={(e) => setWorkload({ ...workload, duration_ms: Number(e.target.value) })}
                  className="mt-0.5 w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Pattern</label>
                <select
                  value={workload.pattern}
                  onChange={(e) => setWorkload({ ...workload, pattern: e.target.value as WorkloadConfig["pattern"] })}
                  className="mt-0.5 w-24 rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                >
                  <option value="poisson">Poisson</option>
                  <option value="steady">Steady</option>
                  <option value="burst">Burst</option>
                </select>
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Read Ratio</label>
                <input
                  type="number"
                  min={0}
                  max={1}
                  step={0.05}
                  value={workload.read_ratio}
                  onChange={(e) => setWorkload({ ...workload, read_ratio: Number(e.target.value) })}
                  className="mt-0.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
              <div>
                <label className="text-[11px] text-slate-500">Seed</label>
                <input
                  type="number"
                  value={workload.seed}
                  onChange={(e) => setWorkload({ ...workload, seed: Number(e.target.value) })}
                  className="mt-0.5 w-20 rounded-lg border border-slate-300 bg-white px-2 py-1 dark:border-slate-700 dark:bg-slate-900"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Workspace Grid */}
        <div className="grid gap-5 lg:grid-cols-4">
          <div className="lg:col-span-3">
            <ArchitectureCanvas
              nodes={spec.nodes}
              edges={spec.edges}
              selectedNodeId={selectedNodeId}
              selectedEdgeId={selectedEdgeId}
              metricsByNode={metricsByNode}
              edgeTraffic={result?.edge_traffic ?? {}}
              onSelectNode={setSelectedNodeId}
              onSelectEdge={setSelectedEdgeId}
              onMoveNode={moveNode}
              onAddNode={addNode}
              onConnect={connectNodes}
              onDeleteEdge={deleteEdge}
            />
          </div>
          <div>
            <PropertyInspector
              node={selectedNode}
              edge={selectedEdge}
              failures={spec.failures}
              onUpdateNode={updateNode}
              onDeleteNode={deleteNode}
              onUpdateEdge={updateEdge}
              onToggleFailure={toggleFailure}
            />
          </div>
        </div>

        {/* Analytics & Bottleneck Panel */}
        <MetricsPanel result={result} />
      </main>

      {showCompare ? (
        <ComparisonModal currentSpec={spec} workload={workload} onClose={() => setShowCompare(false)} />
      ) : null}
    </div>
  );
}

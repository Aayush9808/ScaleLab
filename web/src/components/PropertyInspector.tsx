"use client";

import React from "react";
import { Trash2, Zap } from "lucide-react";
import type { ArchEdge, ArchNode, FailureWindow } from "@/lib/types";

export function PropertyInspector({
  node,
  edge,
  failures,
  onUpdateNode,
  onDeleteNode,
  onUpdateEdge,
  onToggleFailure,
}: {
  node: ArchNode | null;
  edge: ArchEdge | null;
  failures: FailureWindow[];
  onUpdateNode: (id: string, patch: Partial<ArchNode>) => void;
  onDeleteNode: (id: string) => void;
  onUpdateEdge: (id: string, patch: Partial<ArchEdge>) => void;
  onToggleFailure: (nodeId: string, startMs: number, endMs: number, enabled: boolean) => void;
}) {
  if (edge) {
    return (
      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="text-sm font-semibold">Network Link Properties</h3>
        <p className="mt-0.5 font-mono text-xs text-slate-500">{edge.source} -&gt; {edge.target}</p>
        <div className="mt-3 space-y-3 text-xs">
          <div>
            <label className="text-slate-500">Network Latency (ms)</label>
            <input
              type="number"
              step="0.5"
              min="0"
              value={edge.network_latency_ms}
              onChange={(e) => onUpdateEdge(edge.id, { network_latency_ms: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
            />
          </div>
          <div>
            <label className="text-slate-500">Network Jitter (ms)</label>
            <input
              type="number"
              step="0.1"
              min="0"
              value={edge.network_jitter_ms}
              onChange={(e) => onUpdateEdge(edge.id, { network_jitter_ms: Number(e.target.value) })}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
            />
          </div>
        </div>
      </div>
    );
  }

  if (!node) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-5 text-xs text-slate-500 dark:border-slate-800">
        Select any node or link on the canvas to configure horizontal scaling replicas, latency, concurrency, queue capacity, cache size, load balancing strategy, or failure injection.
      </div>
    );
  }

  const activeFailure = failures.find((f) => f.node_id === node.id);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold">{node.label}</h3>
          <p className="font-mono text-[11px] text-slate-500">{node.type} · {node.id}</p>
        </div>
        <button
          onClick={() => onDeleteNode(node.id)}
          className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40"
          title="Delete node"
        >
          <Trash2 className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-3 space-y-2.5 text-xs">
        <div>
          <label className="text-slate-500">Label</label>
          <input
            value={node.label}
            onChange={(e) => onUpdateNode(node.id, { label: e.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
          />
        </div>

        {node.type !== "client" ? (
          <>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500">Replicas (Scale Out)</label>
                <input
                  type="number"
                  min={1}
                  max={64}
                  value={node.replicas}
                  onChange={(e) => onUpdateNode(node.id, { replicas: Math.max(1, Number(e.target.value)) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="text-slate-500">Concurrency / Replica</label>
                <input
                  type="number"
                  min={1}
                  max={256}
                  value={node.concurrency}
                  onChange={(e) => onUpdateNode(node.id, { concurrency: Math.max(1, Number(e.target.value)) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-slate-500">Queue Capacity</label>
                <input
                  type="number"
                  min={1}
                  max={10000}
                  value={node.queue_capacity}
                  onChange={(e) => onUpdateNode(node.id, { queue_capacity: Math.max(1, Number(e.target.value)) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
                />
              </div>
              <div>
                <label className="text-slate-500">Routing Weight</label>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={node.weight}
                  onChange={(e) => onUpdateNode(node.id, { weight: Math.max(1, Number(e.target.value)) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
                />
              </div>
            </div>

            {node.type === "database" ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-slate-500">Read Latency (ms)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.1}
                    value={node.read_latency_ms}
                    onChange={(e) => onUpdateNode(node.id, { read_latency_ms: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
                  />
                </div>
                <div>
                  <label className="text-slate-500">Write Latency (ms)</label>
                  <input
                    type="number"
                    step="0.5"
                    min={0.1}
                    value={node.write_latency_ms}
                    onChange={(e) => onUpdateNode(node.id, { write_latency_ms: Number(e.target.value) })}
                    className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
                  />
                </div>
              </div>
            ) : (
              <div>
                <label className="text-slate-500">Service Latency (ms)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0.1}
                  value={node.base_latency_ms}
                  onChange={(e) => onUpdateNode(node.id, { base_latency_ms: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
                />
              </div>
            )}

            {node.type === "load_balancer" ? (
              <div>
                <label className="text-slate-500">Load Balancing Algorithm</label>
                <select
                  value={node.lb_strategy}
                  onChange={(e) => onUpdateNode(node.id, { lb_strategy: e.target.value as ArchNode["lb_strategy"] })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 dark:border-slate-700 dark:bg-slate-950"
                >
                  <option value="round_robin">Round-Robin</option>
                  <option value="least_connections">Least-Connections</option>
                  <option value="weighted_round_robin">Weighted Round-Robin</option>
                </select>
              </div>
            ) : null}

            {node.type === "cache" ? (
              <div>
                <label className="text-slate-500">LRU Cache Capacity (Keys)</label>
                <input
                  type="number"
                  min={1}
                  max={50000}
                  value={node.cache_capacity}
                  onChange={(e) => onUpdateNode(node.id, { cache_capacity: Math.max(1, Number(e.target.value)) })}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2.5 py-1.5 dark:border-slate-700"
                />
              </div>
            ) : null}

            <div className="border-t border-slate-200 pt-2.5 dark:border-slate-800">
              <label className="flex items-center gap-2 font-medium text-amber-600 dark:text-amber-400">
                <input
                  type="checkbox"
                  checked={Boolean(activeFailure)}
                  onChange={(e) =>
                    onToggleFailure(
                      node.id,
                      activeFailure?.start_ms ?? 2500,
                      activeFailure?.end_ms ?? 5500,
                      e.target.checked
                    )
                  }
                />
                <Zap className="h-3.5 w-3.5" /> Inject Node Outage & Recovery
              </label>
              {activeFailure ? (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-slate-500">Fail Start (ms)</label>
                    <input
                      type="number"
                      min={0}
                      value={activeFailure.start_ms}
                      onChange={(e) => onToggleFailure(node.id, Number(e.target.value), activeFailure.end_ms, true)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
                    />
                  </div>
                  <div>
                    <label className="text-slate-500">Recover (ms)</label>
                    <input
                      type="number"
                      min={0}
                      value={activeFailure.end_ms}
                      onChange={(e) => onToggleFailure(node.id, activeFailure.start_ms, Number(e.target.value), true)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-transparent px-2 py-1 dark:border-slate-700"
                    />
                  </div>
                </div>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </div>
  );
}

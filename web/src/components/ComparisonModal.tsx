"use client";

import React, { useState } from "react";
import { GitCompare, X } from "lucide-react";
import { ARCHITECTURE_TEMPLATES } from "@/lib/templates";
import type { ArchitectureSpec, SimulationResult, WorkloadConfig } from "@/lib/types";

export function ComparisonModal({
  currentSpec,
  workload,
  onClose,
}: {
  currentSpec: ArchitectureSpec;
  workload: WorkloadConfig;
  onClose: () => void;
}) {
  const [baselineKey, setBaselineKey] = useState("read_heavy_db_bottleneck");
  const [busy, setBusy] = useState(false);
  const [resA, setResA] = useState<SimulationResult | null>(null);
  const [resB, setResB] = useState<SimulationResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function runComparison() {
    setBusy(true);
    setErr(null);
    try {
      const targetSpec = ARCHITECTURE_TEMPLATES[baselineKey];
      const [a, b] = await Promise.all([
        fetch("/api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...currentSpec, workload }),
        }).then((r) => r.json() as Promise<SimulationResult>),
        fetch("/api/simulate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...targetSpec, workload }),
        }).then((r) => r.json() as Promise<SimulationResult>),
      ]);
      setResA(a);
      setResB(b);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Comparison failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
      <div className="w-full max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <GitCompare className="h-5 w-5 text-indigo-500" />
            <div>
              <h2 className="text-base font-semibold">Side-by-Side Architecture Comparison</h2>
              <p className="text-xs text-slate-500">
                Runs both designs through the C++20 engine using identical workload ({workload.requests_per_second} RPS, seed {workload.seed}).
              </p>
            </div>
          </div>
          <button onClick={onClose} className="rounded-lg p-1 hover:bg-slate-100 dark:hover:bg-slate-800">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <label className="text-xs text-slate-500">Compare Current Canvas Against:</label>
          <select
            value={baselineKey}
            onChange={(e) => setBaselineKey(e.target.value)}
            className="flex-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-slate-700 dark:bg-slate-950"
          >
            {Object.entries(ARCHITECTURE_TEMPLATES).map(([k, tpl]) => (
              <option key={k} value={k}>{tpl.name}</option>
            ))}
          </select>
          <button
            disabled={busy}
            onClick={runComparison}
            className="rounded-lg bg-indigo-600 px-4 py-1.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            {busy ? "Simulating Both..." : "Run Comparison"}
          </button>
        </div>

        {err ? <p className="mt-3 text-xs text-rose-500">{err}</p> : null}

        {resA && resB ? (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800">
                <tr>
                  <th className="py-2">Metric</th>
                  <th className="py-2">Current ({currentSpec.name})</th>
                  <th className="py-2">Baseline ({ARCHITECTURE_TEMPLATES[baselineKey].name})</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 font-mono dark:divide-slate-800">
                <tr>
                  <td className="py-2 font-sans">Throughput (RPS)</td>
                  <td className="py-2">{resA.throughput_rps.toFixed(1)}</td>
                  <td className="py-2">{resB.throughput_rps.toFixed(1)}</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">P50 Latency (ms)</td>
                  <td className="py-2">{resA.p50_latency_ms.toFixed(2)}</td>
                  <td className="py-2">{resB.p50_latency_ms.toFixed(2)}</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">P95 Latency (ms)</td>
                  <td className="py-2">{resA.p95_latency_ms.toFixed(2)}</td>
                  <td className="py-2">{resB.p95_latency_ms.toFixed(2)}</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">P99 Latency (ms)</td>
                  <td className="py-2">{resA.p99_latency_ms.toFixed(2)}</td>
                  <td className="py-2">{resB.p99_latency_ms.toFixed(2)}</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">Error / Drop Rate</td>
                  <td className="py-2">{(resA.error_rate * 100).toFixed(2)}%</td>
                  <td className="py-2">{(resB.error_rate * 100).toFixed(2)}%</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">Cache Hit Ratio</td>
                  <td className="py-2">{(resA.cache_hit_ratio * 100).toFixed(1)}%</td>
                  <td className="py-2">{(resB.cache_hit_ratio * 100).toFixed(1)}%</td>
                </tr>
                <tr>
                  <td className="py-2 font-sans">Peak Queue Depth</td>
                  <td className="py-2">{resA.peak_queue_depth}</td>
                  <td className="py-2">{resB.peak_queue_depth}</td>
                </tr>
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}

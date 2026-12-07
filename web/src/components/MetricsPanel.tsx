"use client";

import React from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { SimulationResult } from "@/lib/types";

export function MetricsPanel({ result }: { result: SimulationResult | null }) {
  if (!result) {
    return (
      <div className="rounded-xl border border-dashed border-slate-300 p-8 text-center text-sm text-slate-500 dark:border-slate-800">
        Click <strong>Run C++ Simulation</strong> to execute the deterministic C++20 discrete-event engine and inspect latency percentiles, throughput, utilization, and bottlenecks.
      </div>
    );
  }

  if (!result.valid) {
    return (
      <div className="rounded-xl border border-rose-400 bg-rose-50 p-4 text-sm text-rose-900 dark:bg-rose-950/40 dark:text-rose-200">
        <p className="font-semibold">Architecture Validation Errors</p>
        <ul className="mt-1 list-disc pl-5 text-xs">
          {result.validation_errors.map((err, i) => (
            <li key={i}>{err}</li>
          ))}
        </ul>
      </div>
    );
  }

  const utilData = result.components
    .filter((c) => c.type !== "client")
    .map((c) => ({
      name: c.label,
      utilization: Math.round(c.utilization * 100),
      maxQueue: c.max_queue_depth,
    }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>
          C++20 Discrete-Event Simulation · Seed <code>{result.seed}</code> · {result.events_processed.toLocaleString()} events processed
          {result.engine_runtime_ms !== undefined ? ` in ${result.engine_runtime_ms}ms` : ""}
        </span>
        <span className="rounded-full bg-indigo-500/10 px-2.5 py-0.5 text-indigo-600 dark:text-indigo-300">
          Simulated metrics (non-production model)
        </span>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] uppercase text-slate-500">Throughput</p>
          <p className="mt-1 text-lg font-bold">{result.throughput_rps.toFixed(1)} RPS</p>
          <p className="text-[11px] text-slate-500">{result.completed_requests}/{result.total_requests} ok</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] uppercase text-slate-500">P50 / Avg</p>
          <p className="mt-1 text-lg font-bold">{result.p50_latency_ms.toFixed(1)} ms</p>
          <p className="text-[11px] text-slate-500">Avg {result.avg_latency_ms.toFixed(1)} ms</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] uppercase text-slate-500">P95 Latency</p>
          <p className="mt-1 text-lg font-bold">{result.p95_latency_ms.toFixed(1)} ms</p>
          <p className="text-[11px] text-slate-500">Tail bound</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] uppercase text-slate-500">P99 Latency</p>
          <p className="mt-1 text-lg font-bold">{result.p99_latency_ms.toFixed(1)} ms</p>
          <p className="text-[11px] text-slate-500">Peak q={result.peak_queue_depth}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] uppercase text-slate-500">Error / Drop</p>
          <p className={`mt-1 text-lg font-bold ${result.error_rate > 0.02 ? "text-rose-500" : "text-emerald-500"}`}>
            {(result.error_rate * 100).toFixed(2)}%
          </p>
          <p className="text-[11px] text-slate-500">{result.dropped_requests} drop · {result.failed_requests} fail</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-[11px] uppercase text-slate-500">Cache Hit Ratio</p>
          <p className="mt-1 text-lg font-bold">{(result.cache_hit_ratio * 100).toFixed(1)}%</p>
          <p className="text-[11px] text-slate-500">O(1) LRU model</p>
        </div>
      </div>

      {/* Bottlenecks */}
      {result.bottlenecks.length > 0 ? (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 dark:border-rose-900 dark:bg-rose-950/30">
          <p className="flex items-center gap-2 text-sm font-semibold text-rose-700 dark:text-rose-300">
            <AlertTriangle className="h-4 w-4" /> Detected Bottlenecks ({result.bottlenecks.length})
          </p>
          <div className="mt-2 space-y-2 text-xs">
            {result.bottlenecks.map((b) => (
              <div key={b.node_id} className="rounded-lg bg-white/70 p-2.5 dark:bg-slate-900/70">
                <p className="font-semibold">{b.label} ({b.severity.toUpperCase()}): {b.reason}</p>
                <p className="mt-0.5 text-slate-600 dark:text-slate-300">Recommendation: {b.recommendation}</p>
              </div>
            ))}
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4" /> Architecture handled the simulated workload with no saturated bottlenecks.
        </div>
      )}

      {/* Charts */}
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Latency Timeline (Avg vs P95 ms)
          </h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={result.timeline}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="time_ms" tickFormatter={(v) => `${(Number(v) / 1000).toFixed(1)}s`} tick={{ fontSize: 10 }} />
                <YAxis tick={{ fontSize: 10 }} />
                <Tooltip />
                <Line type="monotone" dataKey="avg_latency_ms" name="Avg ms" stroke="#6366f1" strokeWidth={2} dot={false} />
                <Line type="monotone" dataKey="p95_latency_ms" name="P95 ms" stroke="#f43f5e" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Component Utilization (%)
          </h3>
          <div className="h-52 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={utilData}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.15} />
                <XAxis dataKey="name" tick={{ fontSize: 10 }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 10 }} />
                <Tooltip />
                <Bar dataKey="utilization" name="Utilization %" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}

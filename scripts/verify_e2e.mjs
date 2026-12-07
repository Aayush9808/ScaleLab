#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");
const bin = path.join(root, "engine", "build", "scalelab_cli");

if (!fs.existsSync(bin)) {
  console.error(`Missing C++20 binary at ${bin}. Build with: cmake -S engine -B engine/build && cmake --build engine/build`);
  process.exit(1);
}

const { ARCHITECTURE_TEMPLATES, DEFAULT_WORKLOAD } = await import(
  path.join(root, "web", "src", "lib", "templates.ts")
);

let failures = 0;
for (const [key, spec] of Object.entries(ARCHITECTURE_TEMPLATES)) {
  const payload = JSON.stringify({
    nodes: spec.nodes,
    edges: spec.edges,
    failures: spec.failures,
    workload: DEFAULT_WORKLOAD,
  });

  const out1 = execFileSync(bin, [], { input: payload, encoding: "utf-8" });
  const out2 = execFileSync(bin, [], { input: payload, encoding: "utf-8" });

  if (out1 !== out2) {
    console.error(`FAIL [${key}]: non-deterministic output for identical seed`);
    failures++;
    continue;
  }

  const parsed = JSON.parse(out1);
  if (!parsed.valid) {
    console.error(`FAIL [${key}]: validation errors ${JSON.stringify(parsed.validation_errors)}`);
    failures++;
    continue;
  }
  if (parsed.total_requests <= 0 || parsed.p99_latency_ms < parsed.p50_latency_ms) {
    console.error(`FAIL [${key}]: invalid latency/request invariants`);
    failures++;
    continue;
  }

  console.log(
    `PASS ${key.padEnd(24)} req=${String(parsed.total_requests).padStart(4)} ok=${String(parsed.completed_requests).padStart(4)} rps=${parsed.throughput_rps.toFixed(1).padStart(6)} p50=${parsed.p50_latency_ms.toFixed(2)}ms p99=${parsed.p99_latency_ms.toFixed(2)}ms cache=${(parsed.cache_hit_ratio * 100).toFixed(1)}% err=${(parsed.error_rate * 100).toFixed(2)}% bottlenecks=${parsed.bottlenecks.length}`
  );
}

// Verify failure injection actually increases failure/failover telemetry on basic_client_server
const basic = ARCHITECTURE_TEMPLATES.basic_client_server;
const failPayload = JSON.stringify({
  nodes: basic.nodes,
  edges: basic.edges,
  failures: [{ node_id: "db-1", start_ms: 2000, end_ms: 5000 }],
  workload: DEFAULT_WORKLOAD,
});
const failRes = JSON.parse(execFileSync(bin, [], { input: failPayload, encoding: "utf-8" }));
if (!failRes.valid || failRes.failed_requests <= 0) {
  console.error("FAIL [failure_injection]: expected failed_requests > 0 during db-1 outage");
  failures++;
} else {
  console.log(`PASS failure_injection        failed_requests=${failRes.failed_requests} error_rate=${(failRes.error_rate * 100).toFixed(2)}%`);
}

if (failures > 0) {
  process.exit(1);
}
console.log("ScaleLab E2E verification passed.");

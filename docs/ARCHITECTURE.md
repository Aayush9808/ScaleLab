# ScaleLab System Architecture

## High-Level Design

ScaleLab separates **visual architecture authoring** from **discrete-event simulation execution** via a strict, versioned JSON contract:

```text
┌────────────────────────────────────────────────────────────────────┐
│                    ScaleLab Studio (Next.js / TS)                  │
│  ArchitectureCanvas  |  PropertyInspector  |  MetricsPanel         │
│  Templates (5)       |  ComparisonModal    |  JSON Import/Export   │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ POST /api/simulate (JSON spec + workload)
                                  ▼
┌────────────────────────────────────────────────────────────────────┐
│           Simulation Bridge (/api/simulate or Emscripten WASM)     │
│  Validates payload size, executes deterministic C++20 engine       │
└─────────────────────────────────┬──────────────────────────────────┘
                                  │ stdin JSON -> stdout JSON
                                  ▼
┌────────────────────────────────────────────────────────────────────┐
│               C++20 Discrete-Event Engine (engine/)                │
│  EventQueue (Min-Heap) | LRUCache (O(1)) | LoadBalancer (3 modes)  │
│  Node Capacity & Queues | Failure Windows | Percentile Analytics   │
└────────────────────────────────────────────────────────────────────┘
```

## C++20 Engine Components

| Module | File | Responsibility | Time Complexity |
|---|---|---|---|
| Event Queue | `engine/include/scalelab/event_queue.hpp` | Min-heap ordered by `(timestamp_ms, sequence_id)` for deterministic event tie-breaking | `O(log E)` push/pop |
| LRU Cache | `engine/include/scalelab/lru_cache.hpp` | Doubly-linked recency list + hash map tracking cache hits, misses, and evictions | `O(1)` get/put |
| Load Balancer | `engine/include/scalelab/load_balancer.hpp` | Round-Robin, Weighted Round-Robin, and Least-Connections routing with health failover | `O(N)` per hop (N = downstream targets) |
| Simulator Core | `engine/src/simulator.cpp` | Graph validation, arrival generation, request lifecycle state machine, queue backpressure, failure injection, percentile & bottleneck calculation | `O(E log E)` total |
| JSON Codec | `engine/src/json.cpp` | Zero-dependency strict JSON parser and serializer | `O(L)` payload size |
| CLI & WASM | `engine/src/cli_main.cpp`, `engine/src/wasm_bridge.cpp` | Native stdin/stdout binary (`scalelab_cli`) and Emscripten `run_simulation_json` export | — |

## Input / Output JSON Schema

### Input Payload
- `nodes[]`: `{ id, label, type, replicas, weight, concurrency, queue_capacity, base_latency_ms, read_latency_ms, write_latency_ms, jitter_ms, cache_capacity, lb_strategy }`
- `edges[]`: `{ id, source, target, network_latency_ms, network_jitter_ms }`
- `failures[]`: `{ node_id, start_ms, end_ms }`
- `workload`: `{ requests_per_second, duration_ms, seed, pattern, read_ratio, keyspace_size, hot_key_fraction, hot_traffic_share, burst_multiplier }`

### Output Payload
- `valid` & `validation_errors[]`
- Summary KPIs: `total_requests`, `completed_requests`, `dropped_requests`, `failed_requests`, `throughput_rps`, `avg_latency_ms`, `p50_latency_ms`, `p95_latency_ms`, `p99_latency_ms`, `error_rate`, `cache_hit_ratio`, `events_processed`
- `node_metrics[]`: per-node arrival/completion/drop/failure counts, `avg_utilization`, `max_queue_depth`, `avg_service_ms`, `avg_queue_wait_ms`, `cache_hits`, `cache_misses`
- `time_series[]`: time-bucketed throughput, latency, drops, and queue depth for Recharts visualizations
- `bottlenecks[]`: automated diagnostics flagging high utilization (`>= 85%`), drop rates, or excessive queue wait times.

## WebAssembly Readiness

`engine/CMakeLists.txt` includes an Emscripten target (`scalelab_wasm`) compiling `wasm_bridge.cpp` when `EMSCRIPTEN` is active, enabling browser-local execution with zero server compute when deployed statically. The native Next.js `/api/simulate` route invokes `scalelab_cli` directly for local development and Node-hosted deployments, sharing the exact same C++20 source files and JSON contract.

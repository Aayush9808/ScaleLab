# ScaleLab

**Interactive Distributed System Design & C++20 Discrete-Event Simulation Platform**

ScaleLab lets engineers, students, and architects visually compose distributed system topologies and execute **deterministic, C++20 discrete-event simulations** to observe throughput, P50/P95/P99 latency, LRU cache hit ratios, queueing backpressure, load-balancer distribution, node failures, and automated bottleneck detection.

> **Simulation Transparency:** All metrics reported by ScaleLab are produced by executing the compiled C++20 discrete-event simulation engine against explicit mathematical models (documented in [`docs/SIMULATION_MODEL.md`](docs/SIMULATION_MODEL.md)). Simulated latency and throughput are analytical model outputs, not measurements of a live production cluster.

---

## Core Engineering Highlights

- **Genuine C++20 Discrete-Event Simulation Engine (`engine/`)**:
  - `O(log E)` binary min-heap event scheduler (`std::priority_queue`) with deterministic `(timestamp_ms, sequence_id)` tie-breaking and seeded PRNG (`std::mt19937_64`).
  - `O(1)` LRU cache (`std::list` + `std::unordered_map`) modeling hot/cold keyspace locality and downstream database offload.
  - Pluggable load-balancing strategies: **Round-Robin**, **Weighted Round-Robin**, and **Least-Connections** with health-aware failover.
  - 7 infrastructure primitives: `client`, `load_balancer`, `api_server`, `cache`, `database`, `message_queue`, and `worker`.
  - Horizontal scaling (`replicas`), bounded queues with backpressure drops, scheduled node failure/recovery windows, exact P50/P95/P99 latency percentiles, time-series telemetry, and bottleneck diagnostics.
  - Portable CMake build producing native binary (`scalelab_cli`), unit test suite (`scalelab_tests`), benchmark runner (`scalelab_bench`), and an Emscripten WebAssembly bridge (`wasm_bridge.cpp`).
- **Interactive Architecture Studio (`web/`)**:
  - Next.js 15, React 18, TypeScript, Tailwind CSS, and Recharts.
  - Interactive drag-and-drop canvas with edge creation, zoom/pan, undo, JSON import/export, dark/light themes, and live property inspector.
  - 5 reproducible prebuilt architecture templates (`Basic Client-Server`, `Load-Balanced Web App`, `Cache-Backed High-Read API`, `Async Worker Queue`, `Read-Heavy DB Bottleneck`).
  - Side-by-side **Architecture Comparison** running two designs under the exact same workload and random seed.

---

## Verified C++20 Engine Benchmarks

Measured locally on AppleClang 21 (`-std=c++20 -O2`) via `./engine/build/scalelab_bench` (3-tier load-balanced + LRU cache + primary DB topology, 10-second simulated window, seed `42`):

| Workload | Simulated Requests | Discrete Events Processed | Wall-Clock Time | Event Throughput | P50 / P95 / P99 Latency | Cache Hit Ratio |
|---|---:|---:|---:|---:|---:|---:|
| **500 RPS** | 4,983 | 40,051 | 12.09 ms | 3.31M events/sec | 8.85 / 23.98 / 24.86 ms | 71.60% |
| **2,000 RPS** | 19,895 | 155,048 | 32.90 ms | 4.71M events/sec | 8.67 / 23.86 / 24.82 ms | 78.20% |
| **5,000 RPS** | 50,264 | 388,770 | 47.90 ms | 8.12M events/sec | 8.69 / 23.90 / 24.84 ms | 79.20% |

See [`docs/BENCHMARKS.md`](docs/BENCHMARKS.md) for reproduction commands and template baselines.

---

## Repository Structure

```text
ScaleLab/
├── engine/                     # C++20 discrete-event simulation engine (zero external deps)
│   ├── CMakeLists.txt
│   ├── include/scalelab/       # json, types, event_queue, lru_cache, load_balancer, simulator
│   ├── src/                    # engine core, CLI entrypoint, Emscripten WASM bridge
│   ├── tests/                  # 11 CTest unit & correctness tests
│   └── bench/                  # reproducible C++20 performance benchmark harness
├── web/                        # Next.js + TypeScript interactive architecture studio
│   └── src/
│       ├── app/                # Studio UI + /api/simulate bridge to C++20 binary
│       ├── components/         # ArchitectureCanvas, PropertyInspector, MetricsPanel, ComparisonModal
│       └── lib/                # Shared JSON schema types & 5 reproducible templates
├── scripts/
│   ├── dev.sh                  # Builds C++ engine if needed, checks port 3200, starts Studio
│   └── verify_e2e.mjs          # End-to-end template & determinism verification against C++ binary
├── docs/
│   ├── ARCHITECTURE.md         # System architecture & JSON engine contract
│   ├── SIMULATION_MODEL.md     # Mathematical assumptions, units, and simplifications
│   └── BENCHMARKS.md           # Benchmark methodology and reproducible numbers
└── .github/workflows/ci.yml    # Automated C++20 build/CTest + Next.js typecheck/build CI
```

---

## Quickstart

### Prerequisites
- CMake >= 3.16 and a C++20 compiler (`clang++` or `g++`)
- Node.js >= 20 and `npm`

### 1. Build and Test the C++20 Engine
```bash
cmake -S engine -B engine/build -DCMAKE_BUILD_TYPE=Release
cmake --build engine/build -j
ctest --test-dir engine/build --output-on-failure
./engine/build/scalelab_bench
```

### 2. Launch ScaleLab Studio
```bash
cd web && npm ci && cd ..
./scripts/dev.sh
```
Open **http://127.0.0.1:3200** (override port via `SCALELAB_PORT=3200 ./scripts/dev.sh`).

### 3. Run End-to-End Verification
```bash
node scripts/verify_e2e.mjs
cd web && npm run typecheck && npm run build
```

---

## Documentation
- [System Architecture & Engine Contract](docs/ARCHITECTURE.md)
- [Simulation Model & Assumptions](docs/SIMULATION_MODEL.md)
- [Reproducible Benchmarks](docs/BENCHMARKS.md)

## License
MIT

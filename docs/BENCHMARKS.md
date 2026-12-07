# ScaleLab Benchmarks & Reproducible Baselines

All measurements below are **actual execution results** from the compiled C++20 engine (`engine/build/scalelab_bench` and `scripts/verify_e2e.mjs`), built with AppleClang 21 (`-std=c++20 -O2`).

## 1. Engine Throughput Benchmarks (`scalelab_bench`)

Reproduce locally:
```bash
cmake -S engine -B engine/build -DCMAKE_BUILD_TYPE=Release
cmake --build engine/build -j
./engine/build/scalelab_bench
```

Topology: Client -> Load Balancer (Least-Connections) -> 2x API Server Pools -> LRU Cache (`capacity=200`) -> Primary Database (`replicas=2`), 10-second simulated duration, Poisson arrivals, seed `42`, 85% reads, 80/20 hot-key locality.

| Target RPS | Total Requests | Completed | Events Processed | Wall-Clock Runtime | Events / Sec | P50 Latency | P95 Latency | P99 Latency | Cache Hit Ratio |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 500 | 4,983 | 4,983 | 40,051 | 12.09 ms | 3.31M / sec | 8.85 ms | 23.98 ms | 24.86 ms | 71.60% |
| 2,000 | 19,895 | 19,895 | 155,048 | 32.90 ms | 4.71M / sec | 8.67 ms | 23.86 ms | 24.82 ms | 78.20% |
| 5,000 | 50,264 | 50,264 | 388,770 | 47.90 ms | 8.12M / sec | 8.69 ms | 23.90 ms | 24.84 ms | 79.20% |

## 2. Architecture Template Baselines (`verify_e2e.mjs`)

Reproduce locally:
```bash
node scripts/verify_e2e.mjs
```

Workload: `300 RPS`, `8,000 ms` simulated duration, Poisson arrivals, seed `42`, `85%` reads, keyspace `400` (`85%` traffic on `20%` hot keys).

| Template | Requests | Completed | Throughput (RPS) | P50 Latency | P99 Latency | Cache Hit Ratio | Error Rate | Bottlenecks |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `basic_client_server` | 2,424 | 2,424 | 303.0 | 25.65 ms | 47.68 ms | 0.0% | 0.00% | 0 |
| `load_balanced_web` | 2,379 | 2,379 | 297.4 | 17.73 ms | 27.13 ms | 0.0% | 0.00% | 0 |
| `cache_backed_api` | 2,466 | 2,466 | 308.3 | 9.21 ms | 28.28 ms | 84.9% | 0.00% | 0 |
| `async_worker_queue` | 2,374 | 2,374 | 296.8 | 26.30 ms | 32.05 ms | 0.0% | 0.00% | 0 |
| `read_heavy_db_bottleneck` | 2,398 | 1,607 | 200.9 | 261.63 ms | 290.45 ms | 0.0% | 33.00% | 1 |

Key observation: Adding an LRU cache tier (`cache_backed_api`) cuts median latency from `25.65 ms` to `9.21 ms` (**64.1% reduction**) and completely eliminates the `33.0%` backpressure drop rate observed in `read_heavy_db_bottleneck`.

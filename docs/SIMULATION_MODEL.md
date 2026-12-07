# ScaleLab Simulation Model & Engineering Assumptions

ScaleLab prioritizes **clarity, determinism, and mathematical transparency**. Every simulated metric derives directly from the discrete-event model below.

## 1. Time Units & Clock Discipline
- **Simulation clock**: Continuous `double` measured in **milliseconds (`ms`)**.
- **Event ordering**: Min-heap keyed by `(timestamp_ms, sequence_id)`. Equal timestamps always execute in strict FIFO insertion order (`sequence_id`), guaranteeing deterministic execution across platforms.
- **Safety caps**: Simulations enforce upper bounds on duration (`<= 60,000 ms`), RPS (`<= 20,000`), and total events (`<= 2,000,000`) to prevent runaway execution.

## 2. Workload Arrival Patterns
Generated from a deterministic 64-bit Mersenne Twister (`std::mt19937_64`) initialized with `workload.seed`:
- **`poisson`**: Exponential inter-arrival times with mean `1000.0 / requests_per_second` ms.
- **`steady`**: Constant inter-arrival spacing `1000.0 / requests_per_second` ms.
- **`burst`**: Applies `burst_multiplier` to the arrival rate during the middle 30% of the simulation window (`35%..65%` of `duration_ms`).

Each request is assigned:
- Operation type (`read` vs `write`) via Bernoulli trial with probability `read_ratio`.
- Key ID drawn from `[0, keyspace_size)` using a two-tier hot/cold locality distribution (`hot_traffic_share` of traffic targets `hot_key_fraction` of keys).

## 3. Component Service & Queueing Model
- **Effective Concurrency**: `effective_concurrency = max(1, replicas) * max(1, concurrency)`.
- **Queue Discipline**: FIFO bounded queue of size `max(0, replicas * queue_capacity)`.
- **Backpressure**: When `in_flight == effective_concurrency` and `queue.size() >= effective_queue_capacity`, newly arriving requests are immediately **dropped** and counted under `dropped_requests` and `error_rate`.
- **Service Time**: `max(0.05 ms, base_or_op_latency_ms + U(-jitter_ms, +jitter_ms))`. Databases distinguish `read_latency_ms` from `write_latency_ms`.
- **Network Delay**: Each traversed edge adds `max(0.0 ms, network_latency_ms + U(-network_jitter_ms, +network_jitter_ms))`.

## 4. Load Balancing Semantics
- **`round_robin`**: Cycles uniformly across healthy downstream targets.
- **`weighted_round_robin`**: Expands target slots proportionally to integer `weight` (bounded safely) across healthy downstream targets.
- **`least_connections`**: Selects the healthy downstream target minimizing `(in_flight + queued_requests) / effective_concurrency`.
- **Failover**: Nodes inside an active failure window `[start_ms, end_ms)` are skipped if another healthy target exists; if all targets are failed, the request fails.

## 5. LRU Cache Semantics
- Implemented as an exact `O(1)` doubly-linked list + hash map with `cache_capacity` key slots.
- **Read hit**: Short-circuits downstream database hops and completes immediately after cache service time.
- **Read miss**: Forwards to downstream node(s) and inserts the key into the LRU cache (evicting least-recently-used key when full).
- **Write**: Invalidates/updates key and forwards to downstream database (write-through approximation).

## 6. Known Simplifications vs. Production Systems
ScaleLab models queueing theory and architectural bottlenecks faithfully, while intentionally simplifying lower-level OS/hardware phenomena:
1. No TCP slow-start, packet fragmentation, TLS handshake overhead, or OS scheduler preemption.
2. No GC stop-the-world pauses or NUMA/CPU-cache effects.
3. Cache TTL expiration, thundering-herd lock coalescing, and distributed cache coherency across replicas are modeled as a unified logical cache tier.
4. Message queues model bounded FIFO buffering and asynchronous consumer handoff, not disk fsync replication lags.

These boundaries are explicit so engineers can reason accurately about *why* a design saturates or improves under simulation.

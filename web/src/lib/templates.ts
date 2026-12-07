import type { ArchitectureSpec, NodeType, WorkloadConfig } from "./types";

export const DEFAULT_WORKLOAD: WorkloadConfig = {
  requests_per_second: 300,
  duration_ms: 8000,
  seed: 42,
  pattern: "poisson",
  read_ratio: 0.85,
  keyspace_size: 400,
  hot_key_fraction: 0.2,
  hot_traffic_share: 0.85,
  burst_multiplier: 2.5,
};

export const NODE_DEFAULTS: Record<NodeType, { label: string; concurrency: number; queue_capacity: number; base_latency_ms: number; read_latency_ms: number; write_latency_ms: number; cache_capacity: number }> = {
  client: { label: "Traffic Client", concurrency: 1, queue_capacity: 64, base_latency_ms: 0.5, read_latency_ms: 0.5, write_latency_ms: 0.5, cache_capacity: 0 },
  load_balancer: { label: "Load Balancer", concurrency: 64, queue_capacity: 512, base_latency_ms: 0.8, read_latency_ms: 0.8, write_latency_ms: 0.8, cache_capacity: 0 },
  api_server: { label: "API Server", concurrency: 8, queue_capacity: 128, base_latency_ms: 6.0, read_latency_ms: 6.0, write_latency_ms: 6.0, cache_capacity: 0 },
  cache: { label: "LRU Cache", concurrency: 32, queue_capacity: 256, base_latency_ms: 1.0, read_latency_ms: 1.0, write_latency_ms: 1.0, cache_capacity: 200 },
  database: { label: "Primary DB", concurrency: 6, queue_capacity: 128, base_latency_ms: 12.0, read_latency_ms: 10.0, write_latency_ms: 20.0, cache_capacity: 0 },
  message_queue: { label: "Message Queue", concurrency: 32, queue_capacity: 512, base_latency_ms: 1.2, read_latency_ms: 1.2, write_latency_ms: 1.2, cache_capacity: 0 },
  worker: { label: "Worker Pool", concurrency: 6, queue_capacity: 128, base_latency_ms: 14.0, read_latency_ms: 14.0, write_latency_ms: 14.0, cache_capacity: 0 },
};

export const ARCHITECTURE_TEMPLATES: Record<string, ArchitectureSpec> = {
  basic_client_server: {
    name: "Basic Client-Server",
    description: "Minimal single API server connected directly to a primary database — useful baseline to observe queueing saturation.",
    nodes: [
      { id: "client-1", label: "Web Clients", type: "client", x: 50, y: 170, replicas: 1, weight: 1, concurrency: 1, queue_capacity: 64, base_latency_ms: 0.5, read_latency_ms: 0.5, write_latency_ms: 0.5, jitter_ms: 0.1, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "api-1", label: "API Server", type: "api_server", x: 310, y: 170, replicas: 1, weight: 1, concurrency: 6, queue_capacity: 96, base_latency_ms: 8.0, read_latency_ms: 8.0, write_latency_ms: 8.0, jitter_ms: 1.5, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "db-1", label: "Postgres Primary", type: "database", x: 580, y: 170, replicas: 1, weight: 1, concurrency: 4, queue_capacity: 96, base_latency_ms: 12.0, read_latency_ms: 10.0, write_latency_ms: 18.0, jitter_ms: 2.0, cache_capacity: 0, lb_strategy: "round_robin" },
    ],
    edges: [
      { id: "e-1", source: "client-1", target: "api-1", network_latency_ms: 2.0, network_jitter_ms: 0.4 },
      { id: "e-2", source: "api-1", target: "db-1", network_latency_ms: 1.5, network_jitter_ms: 0.3 },
    ],
    failures: [],
  },
  load_balanced_web: {
    name: "Load-Balanced Web App",
    description: "Distributes traffic across two heterogeneous API pools using Least-Connections or Weighted Round-Robin with failover.",
    nodes: [
      { id: "client-1", label: "Web Clients", type: "client", x: 40, y: 175, replicas: 1, weight: 1, concurrency: 1, queue_capacity: 64, base_latency_ms: 0.5, read_latency_ms: 0.5, write_latency_ms: 0.5, jitter_ms: 0.1, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "lb-1", label: "Edge Load Balancer", type: "load_balancer", x: 230, y: 175, replicas: 1, weight: 1, concurrency: 64, queue_capacity: 512, base_latency_ms: 0.8, read_latency_ms: 0.8, write_latency_ms: 0.8, jitter_ms: 0.2, cache_capacity: 0, lb_strategy: "least_connections" },
      { id: "api-a", label: "API Pool A", type: "api_server", x: 440, y: 80, replicas: 2, weight: 2, concurrency: 8, queue_capacity: 128, base_latency_ms: 6.0, read_latency_ms: 6.0, write_latency_ms: 6.0, jitter_ms: 1.0, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "api-b", label: "API Pool B", type: "api_server", x: 440, y: 270, replicas: 2, weight: 1, concurrency: 8, queue_capacity: 128, base_latency_ms: 6.5, read_latency_ms: 6.5, write_latency_ms: 6.5, jitter_ms: 1.0, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "db-1", label: "Primary DB", type: "database", x: 670, y: 175, replicas: 2, weight: 1, concurrency: 8, queue_capacity: 160, base_latency_ms: 9.0, read_latency_ms: 7.0, write_latency_ms: 15.0, jitter_ms: 1.5, cache_capacity: 0, lb_strategy: "round_robin" },
    ],
    edges: [
      { id: "e-1", source: "client-1", target: "lb-1", network_latency_ms: 1.5, network_jitter_ms: 0.3 },
      { id: "e-2", source: "lb-1", target: "api-a", network_latency_ms: 0.8, network_jitter_ms: 0.2 },
      { id: "e-3", source: "lb-1", target: "api-b", network_latency_ms: 0.8, network_jitter_ms: 0.2 },
      { id: "e-4", source: "api-a", target: "db-1", network_latency_ms: 1.2, network_jitter_ms: 0.2 },
      { id: "e-5", source: "api-b", target: "db-1", network_latency_ms: 1.2, network_jitter_ms: 0.2 },
    ],
    failures: [],
  },
  cache_backed_api: {
    name: "Cache-Backed High-Read API",
    description: "Places an O(1) LRU cache in front of the primary database, absorbing hot reads and cutting downstream database utilization.",
    nodes: [
      { id: "client-1", label: "Clients", type: "client", x: 35, y: 175, replicas: 1, weight: 1, concurrency: 1, queue_capacity: 64, base_latency_ms: 0.5, read_latency_ms: 0.5, write_latency_ms: 0.5, jitter_ms: 0.1, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "lb-1", label: "API Gateway LB", type: "load_balancer", x: 205, y: 175, replicas: 1, weight: 1, concurrency: 64, queue_capacity: 512, base_latency_ms: 0.8, read_latency_ms: 0.8, write_latency_ms: 0.8, jitter_ms: 0.2, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "api-1", label: "API Cluster", type: "api_server", x: 380, y: 175, replicas: 3, weight: 1, concurrency: 8, queue_capacity: 128, base_latency_ms: 4.5, read_latency_ms: 4.5, write_latency_ms: 4.5, jitter_ms: 0.8, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "cache-1", label: "Redis LRU Cache", type: "cache", x: 555, y: 100, replicas: 1, weight: 1, concurrency: 48, queue_capacity: 256, base_latency_ms: 1.0, read_latency_ms: 1.0, write_latency_ms: 1.0, jitter_ms: 0.2, cache_capacity: 180, lb_strategy: "round_robin" },
      { id: "db-1", label: "Postgres Primary", type: "database", x: 725, y: 175, replicas: 1, weight: 1, concurrency: 6, queue_capacity: 128, base_latency_ms: 12.0, read_latency_ms: 10.0, write_latency_ms: 18.0, jitter_ms: 2.0, cache_capacity: 0, lb_strategy: "round_robin" },
    ],
    edges: [
      { id: "e-1", source: "client-1", target: "lb-1", network_latency_ms: 1.2, network_jitter_ms: 0.2 },
      { id: "e-2", source: "lb-1", target: "api-1", network_latency_ms: 0.8, network_jitter_ms: 0.1 },
      { id: "e-3", source: "api-1", target: "cache-1", network_latency_ms: 0.6, network_jitter_ms: 0.1 },
      { id: "e-4", source: "cache-1", target: "db-1", network_latency_ms: 1.2, network_jitter_ms: 0.2 },
      { id: "e-5", source: "api-1", target: "db-1", network_latency_ms: 1.2, network_jitter_ms: 0.2 },
    ],
    failures: [],
  },
  async_worker_queue: {
    name: "Asynchronous Worker Architecture",
    description: "Decouples write-heavy ingestion with a bounded Message Queue feeding horizontally scaled background Workers.",
    nodes: [
      { id: "client-1", label: "Producers", type: "client", x: 35, y: 175, replicas: 1, weight: 1, concurrency: 1, queue_capacity: 64, base_latency_ms: 0.5, read_latency_ms: 0.5, write_latency_ms: 0.5, jitter_ms: 0.1, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "api-1", label: "Ingest API", type: "api_server", x: 220, y: 175, replicas: 2, weight: 1, concurrency: 12, queue_capacity: 160, base_latency_ms: 3.0, read_latency_ms: 3.0, write_latency_ms: 3.0, jitter_ms: 0.5, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "mq-1", label: "Kafka Broker", type: "message_queue", x: 410, y: 175, replicas: 1, weight: 1, concurrency: 32, queue_capacity: 512, base_latency_ms: 1.2, read_latency_ms: 1.2, write_latency_ms: 1.2, jitter_ms: 0.2, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "worker-1", label: "Worker Pool", type: "worker", x: 595, y: 175, replicas: 3, weight: 1, concurrency: 6, queue_capacity: 128, base_latency_ms: 12.0, read_latency_ms: 12.0, write_latency_ms: 12.0, jitter_ms: 2.0, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "db-1", label: "Event Store DB", type: "database", x: 760, y: 175, replicas: 1, weight: 1, concurrency: 10, queue_capacity: 160, base_latency_ms: 8.0, read_latency_ms: 6.0, write_latency_ms: 10.0, jitter_ms: 1.0, cache_capacity: 0, lb_strategy: "round_robin" },
    ],
    edges: [
      { id: "e-1", source: "client-1", target: "api-1", network_latency_ms: 1.2, network_jitter_ms: 0.2 },
      { id: "e-2", source: "api-1", target: "mq-1", network_latency_ms: 0.8, network_jitter_ms: 0.2 },
      { id: "e-3", source: "mq-1", target: "worker-1", network_latency_ms: 0.8, network_jitter_ms: 0.2 },
      { id: "e-4", source: "worker-1", target: "db-1", network_latency_ms: 1.0, network_jitter_ms: 0.2 },
    ],
    failures: [],
  },
  read_heavy_db_bottleneck: {
    name: "Read-Heavy DB Bottleneck",
    description: "Demonstrates a saturated single database under 300+ RPS read traffic — compare against Cache-Backed API to quantify the gain.",
    nodes: [
      { id: "client-1", label: "Read Clients", type: "client", x: 50, y: 175, replicas: 1, weight: 1, concurrency: 1, queue_capacity: 64, base_latency_ms: 0.5, read_latency_ms: 0.5, write_latency_ms: 0.5, jitter_ms: 0.1, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "api-1", label: "API Cluster", type: "api_server", x: 310, y: 175, replicas: 3, weight: 1, concurrency: 12, queue_capacity: 160, base_latency_ms: 4.0, read_latency_ms: 4.0, write_latency_ms: 4.0, jitter_ms: 0.5, cache_capacity: 0, lb_strategy: "round_robin" },
      { id: "db-1", label: "Single DB (Constrained)", type: "database", x: 580, y: 175, replicas: 1, weight: 1, concurrency: 3, queue_capacity: 48, base_latency_ms: 14.0, read_latency_ms: 14.0, write_latency_ms: 24.0, jitter_ms: 2.5, cache_capacity: 0, lb_strategy: "round_robin" },
    ],
    edges: [
      { id: "e-1", source: "client-1", target: "api-1", network_latency_ms: 1.2, network_jitter_ms: 0.2 },
      { id: "e-2", source: "api-1", target: "db-1", network_latency_ms: 1.5, network_jitter_ms: 0.3 },
    ],
    failures: [],
  },
};

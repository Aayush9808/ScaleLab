export type NodeType =
  | "client"
  | "load_balancer"
  | "api_server"
  | "cache"
  | "database"
  | "message_queue"
  | "worker";

export type LoadBalancerStrategy =
  | "round_robin"
  | "least_connections"
  | "weighted_round_robin";

export type WorkloadPattern = "poisson" | "steady" | "burst";

export interface ArchNode {
  id: string;
  label: string;
  type: NodeType;
  x: number;
  y: number;
  replicas: number;
  weight: number;
  concurrency: number;
  queue_capacity: number;
  base_latency_ms: number;
  read_latency_ms: number;
  write_latency_ms: number;
  jitter_ms: number;
  cache_capacity: number;
  lb_strategy: LoadBalancerStrategy;
}

export interface ArchEdge {
  id: string;
  source: string;
  target: string;
  network_latency_ms: number;
  network_jitter_ms: number;
}

export interface WorkloadConfig {
  requests_per_second: number;
  duration_ms: number;
  seed: number;
  pattern: WorkloadPattern;
  read_ratio: number;
  keyspace_size: number;
  hot_key_fraction: number;
  hot_traffic_share: number;
  burst_multiplier: number;
}

export interface FailureWindow {
  node_id: string;
  start_ms: number;
  end_ms: number;
}

export interface ArchitectureSpec {
  name: string;
  description: string;
  nodes: ArchNode[];
  edges: ArchEdge[];
  failures: FailureWindow[];
}

export interface ComponentMetrics {
  node_id: string;
  label: string;
  type: NodeType;
  requests_received: number;
  requests_completed: number;
  requests_dropped: number;
  requests_failed: number;
  cache_hits: number;
  cache_misses: number;
  cache_evictions: number;
  max_queue_depth: number;
  avg_queue_depth: number;
  avg_service_ms: number;
  utilization: number;
  is_bottleneck: boolean;
}

export interface TimeSeriesPoint {
  time_ms: number;
  throughput_rps: number;
  avg_latency_ms: number;
  p95_latency_ms: number;
  error_rate: number;
  max_queue_depth: number;
}

export interface BottleneckFinding {
  node_id: string;
  label: string;
  severity: "warning" | "critical";
  reason: string;
  recommendation: string;
}

export interface SimulationResult {
  valid: boolean;
  validation_errors: string[];
  seed: number;
  duration_ms: number;
  events_processed: number;
  event_limit_reached: boolean;
  total_requests: number;
  completed_requests: number;
  failed_requests: number;
  dropped_requests: number;
  target_rps: number;
  throughput_rps: number;
  avg_latency_ms: number;
  p50_latency_ms: number;
  p95_latency_ms: number;
  p99_latency_ms: number;
  error_rate: number;
  cache_hit_ratio: number;
  peak_queue_depth: number;
  components: ComponentMetrics[];
  timeline: TimeSeriesPoint[];
  bottlenecks: BottleneckFinding[];
  edge_traffic: Record<string, number>;
  engine_runtime_ms?: number;
}

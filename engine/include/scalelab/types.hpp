#pragma once

#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>

namespace scalelab {

enum class NodeType {
    Client,
    LoadBalancer,
    ApiServer,
    Cache,
    Database,
    MessageQueue,
    Worker
};

enum class LoadBalancerStrategy {
    RoundRobin,
    LeastConnections,
    WeightedRoundRobin
};

enum class WorkloadPattern {
    Steady,
    Poisson,
    Burst
};

struct FailureWindow {
    std::string node_id;
    double start_ms{0.0};
    double end_ms{0.0};
};

struct NodeConfig {
    std::string id;
    std::string label;
    NodeType type{NodeType::ApiServer};
    int replicas{1};
    int weight{1};
    int concurrency{8};
    int queue_capacity{128};
    double base_latency_ms{5.0};
    double read_latency_ms{4.0};
    double write_latency_ms{12.0};
    double jitter_ms{1.0};
    int cache_capacity{256};
    double cache_hit_rate_override{-1.0};  // <0 uses actual O(1) LRU cache with key locality
    LoadBalancerStrategy lb_strategy{LoadBalancerStrategy::RoundRobin};
};

struct EdgeConfig {
    std::string id;
    std::string source;
    std::string target;
    double network_latency_ms{1.5};
    double network_jitter_ms{0.5};
};

struct WorkloadConfig {
    double requests_per_second{120.0};
    double duration_ms{10000.0};
    std::uint64_t seed{42};
    WorkloadPattern pattern{WorkloadPattern::Poisson};
    double read_ratio{0.8};
    int keyspace_size{500};
    double hot_key_fraction{0.2};     // 20% of keys receive hot_traffic_share of reads
    double hot_traffic_share{0.8};    // 80/20 locality
    double burst_multiplier{2.5};
    std::uint64_t max_events{500000};
};

struct SimulationRequest {
    std::vector<NodeConfig> nodes;
    std::vector<EdgeConfig> edges;
    WorkloadConfig workload;
    std::vector<FailureWindow> failures;
};

struct ComponentMetrics {
    std::string node_id;
    std::string label;
    std::string type;
    std::uint64_t requests_received{0};
    std::uint64_t requests_completed{0};
    std::uint64_t requests_dropped{0};
    std::uint64_t requests_failed{0};
    std::uint64_t cache_hits{0};
    std::uint64_t cache_misses{0};
    std::uint64_t cache_evictions{0};
    int max_queue_depth{0};
    double avg_queue_depth{0.0};
    double avg_service_ms{0.0};
    double utilization{0.0};
    bool is_bottleneck{false};
};

struct TimeSeriesPoint {
    double time_ms{0.0};
    double throughput_rps{0.0};
    double avg_latency_ms{0.0};
    double p95_latency_ms{0.0};
    double error_rate{0.0};
    int max_queue_depth{0};
};

struct BottleneckFinding {
    std::string node_id;
    std::string label;
    std::string severity;
    std::string reason;
    std::string recommendation;
};

struct SimulationSummary {
    bool valid{true};
    std::vector<std::string> validation_errors;
    std::uint64_t seed{42};
    double duration_ms{0.0};
    std::uint64_t events_processed{0};
    bool event_limit_reached{false};
    std::uint64_t total_requests{0};
    std::uint64_t completed_requests{0};
    std::uint64_t failed_requests{0};
    std::uint64_t dropped_requests{0};
    double target_rps{0.0};
    double throughput_rps{0.0};
    double avg_latency_ms{0.0};
    double p50_latency_ms{0.0};
    double p95_latency_ms{0.0};
    double p99_latency_ms{0.0};
    double error_rate{0.0};
    double cache_hit_ratio{0.0};
    int peak_queue_depth{0};
    std::vector<ComponentMetrics> components;
    std::vector<TimeSeriesPoint> timeline;
    std::vector<BottleneckFinding> bottlenecks;
    std::unordered_map<std::string, std::uint64_t> edge_traffic;
};

inline std::string node_type_to_string(NodeType t) {
    switch (t) {
        case NodeType::Client: return "client";
        case NodeType::LoadBalancer: return "load_balancer";
        case NodeType::ApiServer: return "api_server";
        case NodeType::Cache: return "cache";
        case NodeType::Database: return "database";
        case NodeType::MessageQueue: return "message_queue";
        case NodeType::Worker: return "worker";
    }
    return "api_server";
}

inline NodeType string_to_node_type(const std::string& s) {
    if (s == "client") return NodeType::Client;
    if (s == "load_balancer") return NodeType::LoadBalancer;
    if (s == "api_server") return NodeType::ApiServer;
    if (s == "cache") return NodeType::Cache;
    if (s == "database") return NodeType::Database;
    if (s == "message_queue") return NodeType::MessageQueue;
    if (s == "worker") return NodeType::Worker;
    return NodeType::ApiServer;
}

inline LoadBalancerStrategy string_to_lb_strategy(const std::string& s) {
    if (s == "least_connections") return LoadBalancerStrategy::LeastConnections;
    if (s == "weighted_round_robin") return LoadBalancerStrategy::WeightedRoundRobin;
    return LoadBalancerStrategy::RoundRobin;
}

inline WorkloadPattern string_to_workload_pattern(const std::string& s) {
    if (s == "steady") return WorkloadPattern::Steady;
    if (s == "burst") return WorkloadPattern::Burst;
    return WorkloadPattern::Poisson;
}

}  // namespace scalelab

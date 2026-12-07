#include <cmath>
#include <iostream>
#include <stdexcept>
#include <string>
#include <vector>

#include "scalelab/event_queue.hpp"
#include "scalelab/load_balancer.hpp"
#include "scalelab/lru_cache.hpp"
#include "scalelab/simulator.hpp"

namespace {

int tests_passed = 0;

void assert_true(bool cond, const std::string& msg) {
    if (!cond) {
        throw std::runtime_error("ASSERTION FAILED: " + msg);
    }
}

void run_test(const std::string& name, void (*fn)()) {
    fn();
    tests_passed++;
    std::cout << "[PASS] " << name << '\n';
}

void test_event_queue_ordering_and_tie_breaking() {
    scalelab::EventQueue q;
    q.push({10.0, 0, scalelab::EventType::NodeArrive, 1, "a", ""});
    q.push({5.0, 0, scalelab::EventType::NodeArrive, 2, "b", ""});
    q.push({5.0, 0, scalelab::EventType::NodeComplete, 3, "c", ""});
    q.push({2.5, 0, scalelab::EventType::NodeArrive, 4, "d", ""});

    auto e1 = q.pop();
    auto e2 = q.pop();
    auto e3 = q.pop();
    auto e4 = q.pop();

    assert_true(e1.request_id == 4 && e1.timestamp_ms == 2.5, "lowest timestamp pops first");
    assert_true(e2.request_id == 2 && e2.timestamp_ms == 5.0, "tie-break preserves FIFO insertion sequence");
    assert_true(e3.request_id == 3 && e3.timestamp_ms == 5.0, "second equal-timestamp pops next");
    assert_true(e4.request_id == 1 && e4.timestamp_ms == 10.0, "highest timestamp pops last");
}

void test_lru_cache_eviction_and_recency() {
    scalelab::LruCache cache(2);
    assert_true(!cache.get(1), "empty cache misses");
    cache.put(1);
    cache.put(2);
    assert_true(cache.get(1), "key 1 hits and becomes MRU");
    cache.put(3);  // Should evict key 2, keeping 1 and 3
    assert_true(!cache.get(2), "LRU key 2 evicted");
    assert_true(cache.get(1), "key 1 retained");
    assert_true(cache.get(3), "key 3 retained");
    assert_true(cache.evictions() == 1, "exactly one eviction recorded");
}

void test_load_balancer_strategies() {
    std::vector<scalelab::BackendTarget> targets = {
        {"s1", 3, 5, true},
        {"s2", 1, 1, true},
        {"s3", 1, 0, false},  // unhealthy
    };

    scalelab::LoadBalancerState rr(scalelab::LoadBalancerStrategy::RoundRobin);
    assert_true(rr.select_index(targets) == 0, "RR skips unhealthy and starts at s1");
    assert_true(rr.select_index(targets) == 1, "RR moves to s2");
    assert_true(rr.select_index(targets) == 0, "RR wraps to s1");

    scalelab::LoadBalancerState lc(scalelab::LoadBalancerStrategy::LeastConnections);
    assert_true(lc.select_index(targets) == 1, "Least-Connections picks healthy target with fewest connections (s2)");

    scalelab::LoadBalancerState wrr(scalelab::LoadBalancerStrategy::WeightedRoundRobin);
    int s1_count = 0, s2_count = 0;
    for (int i = 0; i < 8; ++i) {
        int idx = wrr.select_index(targets);
        if (idx == 0) s1_count++;
        if (idx == 1) s2_count++;
    }
    assert_true(s1_count == 6 && s2_count == 2, "Weighted RR distributes 3:1 exactly across 8 requests");
}

void test_deterministic_execution_identical_seed() {
    scalelab::SimulationRequest req;
    req.nodes = {
        {"client", "Client", scalelab::NodeType::Client, 1, 1, 1, 64, 1.0, 1.0, 1.0, 0.0},
        {"api", "API", scalelab::NodeType::ApiServer, 2, 1, 8, 128, 6.0, 6.0, 6.0, 2.0},
        {"db", "DB", scalelab::NodeType::Database, 1, 1, 6, 128, 8.0, 5.0, 14.0, 2.0},
    };
    req.edges = {
        {"e1", "client", "api", 2.0, 0.5},
        {"e2", "api", "db", 1.5, 0.5},
    };
    req.workload.requests_per_second = 150.0;
    req.workload.duration_ms = 5000.0;
    req.workload.seed = 2026;

    auto r1 = scalelab::run_simulation(req);
    auto r2 = scalelab::run_simulation(req);

    assert_true(r1.valid && r2.valid, "both runs valid");
    assert_true(r1.completed_requests == r2.completed_requests, "identical completed count");
    assert_true(r1.p95_latency_ms == r2.p95_latency_ms, "identical p95 latency");
    assert_true(r1.p99_latency_ms == r2.p99_latency_ms, "identical p99 latency");
    assert_true(r1.events_processed == r2.events_processed, "identical event count");
}

void test_analytical_steady_single_server_latency_and_throughput() {
    // Steady arrival at 50 RPS (interarrival = 20ms), single server with exact 5ms service & 2ms network, 0 jitter:
    // Queue never forms -> every completed request must have exact latency = 7.0ms and throughput ~50 RPS.
    scalelab::SimulationRequest req;
    req.nodes = {
        {"client", "Client", scalelab::NodeType::Client, 1, 1, 1, 32, 0.0, 0.0, 0.0, 0.0},
        {"api", "API", scalelab::NodeType::ApiServer, 1, 1, 1, 32, 5.0, 5.0, 5.0, 0.0},
    };
    req.edges = {{"e1", "client", "api", 2.0, 0.0}};
    req.workload.requests_per_second = 50.0;
    req.workload.duration_ms = 2000.0;
    req.workload.pattern = scalelab::WorkloadPattern::Steady;
    req.workload.seed = 1;

    auto res = scalelab::run_simulation(req);
    assert_true(res.valid, "steady analytical run valid");
    assert_true(res.completed_requests == 100, "exact 100 requests generated in 2s at 50 RPS");
    assert_true(std::fabs(res.avg_latency_ms - 7.0) < 0.01, "exact analytical 7.0ms latency");
    assert_true(std::fabs(res.p99_latency_ms - 7.0) < 0.01, "exact p99 7.0ms latency");
    assert_true(res.dropped_requests == 0, "zero drops when rho = 0.25");
}

void test_cache_reduces_downstream_database_load() {
    auto build_req = [](bool with_cache) {
        scalelab::SimulationRequest req;
        req.nodes.push_back({"client", "Client", scalelab::NodeType::Client, 1, 1, 1, 64, 0.5, 0.5, 0.5, 0.0});
        req.nodes.push_back({"api", "API", scalelab::NodeType::ApiServer, 2, 1, 8, 128, 2.0, 2.0, 2.0, 0.5});
        if (with_cache) {
            scalelab::NodeConfig cache{"cache", "Redis LRU", scalelab::NodeType::Cache, 1, 1, 16, 128, 1.0, 1.0, 1.0, 0.2, 200};
            req.nodes.push_back(cache);
        }
        req.nodes.push_back({"db", "Postgres", scalelab::NodeType::Database, 1, 1, 4, 128, 12.0, 10.0, 18.0, 1.0});

        req.edges.push_back({"e1", "client", "api", 1.0, 0.1});
        if (with_cache) {
            req.edges.push_back({"e2", "api", "cache", 0.5, 0.1});
            req.edges.push_back({"e3", "cache", "db", 1.0, 0.1});
        } else {
            req.edges.push_back({"e2", "api", "db", 1.0, 0.1});
        }
        req.workload.requests_per_second = 300.0;
        req.workload.duration_ms = 4000.0;
        req.workload.read_ratio = 0.9;
        req.workload.keyspace_size = 500;
        req.workload.hot_key_fraction = 0.2;
        req.workload.hot_traffic_share = 0.85;
        req.workload.seed = 77;
        return req;
    };

    auto without_cache = scalelab::run_simulation(build_req(false));
    auto with_cache = scalelab::run_simulation(build_req(true));

    auto find_db = [](const scalelab::SimulationSummary& s) {
        for (const auto& c : s.components) {
            if (c.node_id == "db") return c;
        }
        throw std::runtime_error("db not found");
    };

    auto db_no_cache = find_db(without_cache);
    auto db_with_cache = find_db(with_cache);
    assert_true(with_cache.cache_hit_ratio > 0.5, "LRU cache achieves >50% hit ratio under 85/20 locality");
    assert_true(db_with_cache.requests_received < db_no_cache.requests_received / 2, "cache cuts DB request load by >50%");
    assert_true(with_cache.avg_latency_ms < without_cache.avg_latency_ms, "cache reduces end-to-end latency");
}

void test_backpressure_and_queue_drops_under_saturation() {
    // 400 RPS into single server with 20ms service time (capacity 50 RPS) and tiny queue capacity 5 -> drops guaranteed
    scalelab::SimulationRequest req;
    req.nodes = {
        {"client", "Client", scalelab::NodeType::Client, 1, 1, 1, 32, 0.0, 0.0, 0.0, 0.0},
        {"api", "Saturated API", scalelab::NodeType::ApiServer, 1, 1, 1, 5, 20.0, 20.0, 20.0, 0.0},
    };
    req.edges = {{"e1", "client", "api", 1.0, 0.0}};
    req.workload.requests_per_second = 400.0;
    req.workload.duration_ms = 2000.0;
    req.workload.pattern = scalelab::WorkloadPattern::Steady;
    req.workload.seed = 9;

    auto res = scalelab::run_simulation(req);
    assert_true(res.dropped_requests > 100, "bounded queue drops excess traffic under saturation");
    assert_true(res.error_rate > 0.5, "error rate reflects dropped requests");
    assert_true(!res.bottlenecks.empty(), "bottleneck detector flags saturated API server");
}

void test_failure_injection_and_recovery_failover() {
    scalelab::SimulationRequest req;
    req.nodes = {
        {"client", "Client", scalelab::NodeType::Client, 1, 1, 1, 64, 0.0, 0.0, 0.0, 0.0},
        {"lb", "LB", scalelab::NodeType::LoadBalancer, 1, 1, 32, 256, 1.0, 1.0, 1.0, 0.0, 0, -1.0, scalelab::LoadBalancerStrategy::RoundRobin},
        {"s1", "Server 1", scalelab::NodeType::ApiServer, 1, 1, 8, 64, 4.0, 4.0, 4.0, 0.0},
        {"s2", "Server 2", scalelab::NodeType::ApiServer, 1, 1, 8, 64, 4.0, 4.0, 4.0, 0.0},
    };
    req.edges = {
        {"e0", "client", "lb", 1.0, 0.0},
        {"e1", "lb", "s1", 1.0, 0.0},
        {"e2", "lb", "s2", 1.0, 0.0},
    };
    req.failures = {{"s1", 1000.0, 2500.0}};  // s1 fails for 1.5s then recovers
    req.workload.requests_per_second = 100.0;
    req.workload.duration_ms = 4000.0;
    req.workload.pattern = scalelab::WorkloadPattern::Steady;
    req.workload.seed = 123;

    auto res = scalelab::run_simulation(req);
    assert_true(res.valid, "failover simulation valid");
    assert_true(res.error_rate < 0.05, "LB fails over traffic cleanly to healthy s2 during s1 outage");
    auto s1 = res.components[2];
    auto s2 = res.components[3];
    assert_true(s2.requests_completed > s1.requests_completed, "healthy s2 absorbs extra traffic during s1 outage");
}

void test_message_queue_and_worker_pipeline() {
    scalelab::SimulationRequest req;
    req.nodes = {
        {"client", "Client", scalelab::NodeType::Client, 1, 1, 1, 64, 0.0, 0.0, 0.0, 0.0},
        {"api", "Ingest API", scalelab::NodeType::ApiServer, 1, 1, 16, 128, 2.0, 2.0, 2.0, 0.2},
        {"mq", "Kafka Queue", scalelab::NodeType::MessageQueue, 1, 1, 16, 512, 1.0, 1.0, 1.0, 0.2},
        {"worker", "Async Workers", scalelab::NodeType::Worker, 3, 1, 4, 128, 10.0, 10.0, 10.0, 1.0},
    };
    req.edges = {
        {"e1", "client", "api", 1.0, 0.1},
        {"e2", "api", "mq", 1.0, 0.1},
        {"e3", "mq", "worker", 1.0, 0.1},
    };
    req.workload.requests_per_second = 200.0;
    req.workload.duration_ms = 3000.0;
    req.workload.read_ratio = 0.0;  // all writes -> routed to MQ -> Workers
    req.workload.seed = 55;

    auto res = scalelab::run_simulation(req);
    assert_true(res.valid, "MQ+Worker pipeline valid");
    assert_true(res.completed_requests > 500, "workers process queued jobs cleanly");
    assert_true(res.error_rate < 0.02, "sufficient worker replicas absorb workload");
}

void test_invalid_topology_validation() {
    std::string out = scalelab::run_simulation_json(R"({"nodes":[{"id":"api","type":"api_server"}],"edges":[]})");
    auto parsed = scalelab::JsonValue::parse(out);
    assert_true(parsed.find("valid")->as_bool() == false, "topology missing client rejected");
    assert_true(!parsed.find("validation_errors")->as_array().empty(), "validation errors populated");
}

void test_json_roundtrip_contract() {
    const std::string payload = R"({
        "nodes": [
            {"id":"c1","label":"Web Client","type":"client"},
            {"id":"api1","label":"API","type":"api_server","replicas":2,"concurrency":4,"base_latency_ms":5}
        ],
        "edges": [{"id":"e1","source":"c1","target":"api1","network_latency_ms":2}],
        "workload": {"requests_per_second":80,"duration_ms":2000,"seed":42,"pattern":"poisson"}
    })";
    std::string out = scalelab::run_simulation_json(payload);
    auto parsed = scalelab::JsonValue::parse(out);
    assert_true(parsed.find("valid")->as_bool() == true, "JSON contract valid");
    assert_true(parsed.find("completed_requests")->as_int() > 100, "JSON contract returns actual completed requests");
    assert_true(parsed.find("p95_latency_ms")->as_number() > 0.0, "JSON contract computes p95 latency");
}

}  // namespace

int main() {
    try {
        run_test("event_queue_ordering_and_tie_breaking", test_event_queue_ordering_and_tie_breaking);
        run_test("lru_cache_eviction_and_recency", test_lru_cache_eviction_and_recency);
        run_test("load_balancer_strategies", test_load_balancer_strategies);
        run_test("deterministic_execution_identical_seed", test_deterministic_execution_identical_seed);
        run_test("analytical_steady_single_server_latency_and_throughput", test_analytical_steady_single_server_latency_and_throughput);
        run_test("cache_reduces_downstream_database_load", test_cache_reduces_downstream_database_load);
        run_test("backpressure_and_queue_drops_under_saturation", test_backpressure_and_queue_drops_under_saturation);
        run_test("failure_injection_and_recovery_failover", test_failure_injection_and_recovery_failover);
        run_test("message_queue_and_worker_pipeline", test_message_queue_and_worker_pipeline);
        run_test("invalid_topology_validation", test_invalid_topology_validation);
        run_test("json_roundtrip_contract", test_json_roundtrip_contract);
        std::cout << "\nAll " << tests_passed << " ScaleLab C++20 engine tests PASSED.\n";
        return 0;
    } catch (const std::exception& exc) {
        std::cerr << "\nTEST FAILURE: " << exc.what() << '\n';
        return 1;
    }
}

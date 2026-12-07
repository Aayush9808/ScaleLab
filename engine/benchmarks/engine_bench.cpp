#include <chrono>
#include <iomanip>
#include <iostream>

#include "scalelab/simulator.hpp"

int main() {
    struct Scenario {
        const char* name;
        double rps;
        double duration_ms;
    };
    const Scenario scenarios[] = {
        {"Cache-Backed API (500 RPS, 10s)", 500.0, 10000.0},
        {"Cache-Backed API (2000 RPS, 10s)", 2000.0, 10000.0},
        {"High-Load Stress (5000 RPS, 10s)", 5000.0, 10000.0},
    };

    std::cout << "ScaleLab C++20 Discrete-Event Simulation Engine Benchmark\n";
    std::cout << "---------------------------------------------------------\n";
    for (const auto& sc : scenarios) {
        scalelab::SimulationRequest req;
        req.nodes = {
            {"client", "Client", scalelab::NodeType::Client, 1, 1, 1, 128, 0.5, 0.5, 0.5, 0.0},
            {"lb", "Load Balancer", scalelab::NodeType::LoadBalancer, 1, 1, 64, 512, 0.8, 0.8, 0.8, 0.2, 0, -1.0, scalelab::LoadBalancerStrategy::LeastConnections},
            {"api1", "API Pool A", scalelab::NodeType::ApiServer, 4, 1, 16, 256, 4.0, 4.0, 4.0, 1.0},
            {"api2", "API Pool B", scalelab::NodeType::ApiServer, 4, 1, 16, 256, 4.0, 4.0, 4.0, 1.0},
            {"cache", "Redis LRU", scalelab::NodeType::Cache, 1, 1, 64, 512, 1.0, 1.0, 1.0, 0.2, 500},
            {"db", "Primary DB", scalelab::NodeType::Database, 2, 1, 16, 256, 8.0, 6.0, 14.0, 1.5},
        };
        req.edges = {
            {"e0", "client", "lb", 1.0, 0.2},
            {"e1", "lb", "api1", 0.8, 0.1},
            {"e2", "lb", "api2", 0.8, 0.1},
            {"e3", "api1", "cache", 0.5, 0.1},
            {"e4", "api2", "cache", 0.5, 0.1},
            {"e5", "cache", "db", 1.0, 0.2},
        };
        req.workload.requests_per_second = sc.rps;
        req.workload.duration_ms = sc.duration_ms;
        req.workload.seed = 42;
        req.workload.max_events = 1000000;

        auto t0 = std::chrono::steady_clock::now();
        auto res = scalelab::run_simulation(req);
        auto t1 = std::chrono::steady_clock::now();
        double wall_ms = std::chrono::duration<double, std::milli>(t1 - t0).count();
        double events_per_sec = static_cast<double>(res.events_processed) / (wall_ms / 1000.0);

        std::cout << std::fixed << std::setprecision(2)
                  << sc.name << "\n"
                  << "  Wall time: " << wall_ms << " ms | Events: " << res.events_processed
                  << " (" << static_cast<std::uint64_t>(events_per_sec) << " events/sec)\n"
                  << "  Completed: " << res.completed_requests << "/" << res.total_requests
                  << " | P50=" << res.p50_latency_ms << "ms P95=" << res.p95_latency_ms
                  << "ms P99=" << res.p99_latency_ms << "ms | Cache Hit=" << (res.cache_hit_ratio * 100.0) << "%\n";
    }
    return 0;
}

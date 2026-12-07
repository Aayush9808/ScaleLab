#include "scalelab/simulator.hpp"

#include <algorithm>
#include <cmath>
#include <deque>
#include <memory>
#include <random>
#include <unordered_set>

#include "scalelab/event_queue.hpp"
#include "scalelab/load_balancer.hpp"
#include "scalelab/lru_cache.hpp"

namespace scalelab {

namespace {

struct RequestState {
    std::uint64_t id{0};
    double created_ms{0.0};
    bool is_read{true};
    std::uint64_t key{0};
    int hops{0};
    bool failed{false};
    bool dropped{false};
    bool completed{false};
};

struct NodeRuntime {
    NodeConfig config;
    int active_in_flight{0};
    std::deque<std::uint64_t> wait_queue;
    std::unique_ptr<LruCache> cache;
    std::unique_ptr<LoadBalancerState> lb;
    std::vector<EdgeConfig> outgoing;
    std::vector<FailureWindow> failure_windows;

    std::uint64_t received{0};
    std::uint64_t completed{0};
    std::uint64_t dropped{0};
    std::uint64_t failed{0};
    int max_queue_depth{0};
    double queue_depth_area{0.0};
    double last_queue_change_ms{0.0};
    double total_service_ms{0.0};
    double busy_slot_ms{0.0};
    double last_busy_change_ms{0.0};

    int effective_concurrency() const {
        int reps = std::max(1, config.replicas);
        int conc = std::max(1, config.concurrency);
        return reps * conc;
    }

    int effective_queue_capacity() const {
        if (config.type == NodeType::MessageQueue) {
            return std::max(1, config.queue_capacity);
        }
        return std::max(1, config.queue_capacity) * std::max(1, config.replicas);
    }

    bool is_down(double now_ms) const {
        for (const auto& fw : failure_windows) {
            if (now_ms >= fw.start_ms && now_ms <= fw.end_ms) {
                return true;
            }
        }
        return false;
    }

    void account_time(double now_ms) {
        if (now_ms > last_queue_change_ms) {
            queue_depth_area += static_cast<double>(wait_queue.size()) * (now_ms - last_queue_change_ms);
            last_queue_change_ms = now_ms;
        }
        if (now_ms > last_busy_change_ms) {
            busy_slot_ms += static_cast<double>(active_in_flight) * (now_ms - last_busy_change_ms);
            last_busy_change_ms = now_ms;
        }
    }
};

double percentile_sorted(const std::vector<double>& sorted, double p) {
    if (sorted.empty()) return 0.0;
    double idx = (p / 100.0) * static_cast<double>(sorted.size() - 1);
    std::size_t lo = static_cast<std::size_t>(std::floor(idx));
    std::size_t hi = static_cast<std::size_t>(std::ceil(idx));
    if (lo == hi) return sorted[lo];
    double frac = idx - static_cast<double>(lo);
    return sorted[lo] * (1.0 - frac) + sorted[hi] * frac;
}

double round3(double v) {
    return std::round(v * 1000.0) / 1000.0;
}

}  // namespace

SimulationRequest parse_simulation_request(const JsonValue& root) {
    SimulationRequest req;
    if (const auto* nodes = root.find("nodes"); nodes && nodes->is_array()) {
        for (const auto& item : nodes->as_array()) {
            NodeConfig n;
            if (const auto* v = item.find("id")) n.id = v->as_string();
            if (const auto* v = item.find("label")) n.label = v->as_string();
            if (n.label.empty()) n.label = n.id;
            if (const auto* v = item.find("type")) n.type = string_to_node_type(v->as_string());
            if (const auto* v = item.find("replicas")) n.replicas = std::max(1, v->as_int(1));
            if (const auto* v = item.find("weight")) n.weight = std::max(1, v->as_int(1));
            if (const auto* v = item.find("concurrency")) n.concurrency = std::max(1, v->as_int(8));
            if (const auto* v = item.find("queue_capacity")) n.queue_capacity = std::max(1, v->as_int(128));
            if (const auto* v = item.find("base_latency_ms")) n.base_latency_ms = std::max(0.05, v->as_number(5.0));
            if (const auto* v = item.find("read_latency_ms")) n.read_latency_ms = std::max(0.05, v->as_number(4.0));
            if (const auto* v = item.find("write_latency_ms")) n.write_latency_ms = std::max(0.05, v->as_number(12.0));
            if (const auto* v = item.find("jitter_ms")) n.jitter_ms = std::max(0.0, v->as_number(1.0));
            if (const auto* v = item.find("cache_capacity")) n.cache_capacity = std::max(0, v->as_int(256));
            if (const auto* v = item.find("lb_strategy")) n.lb_strategy = string_to_lb_strategy(v->as_string());
            req.nodes.push_back(std::move(n));
        }
    }
    if (const auto* edges = root.find("edges"); edges && edges->is_array()) {
        int idx = 0;
        for (const auto& item : edges->as_array()) {
            EdgeConfig e;
            if (const auto* v = item.find("id")) e.id = v->as_string();
            if (e.id.empty()) e.id = "e_" + std::to_string(idx++);
            if (const auto* v = item.find("source")) e.source = v->as_string();
            if (const auto* v = item.find("target")) e.target = v->as_string();
            if (const auto* v = item.find("network_latency_ms")) e.network_latency_ms = std::max(0.0, v->as_number(1.5));
            if (const auto* v = item.find("network_jitter_ms")) e.network_jitter_ms = std::max(0.0, v->as_number(0.5));
            req.edges.push_back(std::move(e));
        }
    }
    if (const auto* wl = root.find("workload"); wl && wl->is_object()) {
        if (const auto* v = wl->find("requests_per_second")) req.workload.requests_per_second = std::clamp(v->as_number(120.0), 1.0, 50000.0);
        if (const auto* v = wl->find("duration_ms")) req.workload.duration_ms = std::clamp(v->as_number(10000.0), 100.0, 120000.0);
        if (const auto* v = wl->find("seed")) req.workload.seed = v->as_u64(42);
        if (const auto* v = wl->find("pattern")) req.workload.pattern = string_to_workload_pattern(v->as_string());
        if (const auto* v = wl->find("read_ratio")) req.workload.read_ratio = std::clamp(v->as_number(0.8), 0.0, 1.0);
        if (const auto* v = wl->find("keyspace_size")) req.workload.keyspace_size = std::clamp(v->as_int(500), 1, 1000000);
        if (const auto* v = wl->find("hot_key_fraction")) req.workload.hot_key_fraction = std::clamp(v->as_number(0.2), 0.01, 1.0);
        if (const auto* v = wl->find("hot_traffic_share")) req.workload.hot_traffic_share = std::clamp(v->as_number(0.8), 0.0, 1.0);
        if (const auto* v = wl->find("burst_multiplier")) req.workload.burst_multiplier = std::clamp(v->as_number(2.5), 1.0, 10.0);
        if (const auto* v = wl->find("max_events")) req.workload.max_events = std::clamp(v->as_u64(500000), std::uint64_t{1000}, std::uint64_t{2000000});
    }
    if (const auto* failures = root.find("failures"); failures && failures->is_array()) {
        for (const auto& item : failures->as_array()) {
            FailureWindow fw;
            if (const auto* v = item.find("node_id")) fw.node_id = v->as_string();
            if (const auto* v = item.find("start_ms")) fw.start_ms = std::max(0.0, v->as_number(0.0));
            if (const auto* v = item.find("end_ms")) fw.end_ms = std::max(fw.start_ms, v->as_number(0.0));
            if (!fw.node_id.empty()) req.failures.push_back(std::move(fw));
        }
    }
    return req;
}

SimulationSummary run_simulation(const SimulationRequest& request) {
    SimulationSummary summary;
    summary.seed = request.workload.seed;
    summary.duration_ms = request.workload.duration_ms;
    summary.target_rps = request.workload.requests_per_second;

    if (request.nodes.empty()) {
        summary.valid = false;
        summary.validation_errors.push_back("Architecture must contain at least one node.");
        return summary;
    }

    std::unordered_map<std::string, std::unique_ptr<NodeRuntime>> nodes;
    std::vector<std::string> node_order;
    std::vector<std::string> client_ids;

    for (const auto& cfg : request.nodes) {
        if (cfg.id.empty()) {
            summary.valid = false;
            summary.validation_errors.push_back("All nodes must have a non-empty id.");
            continue;
        }
        if (nodes.count(cfg.id)) {
            summary.valid = false;
            summary.validation_errors.push_back("Duplicate node id: " + cfg.id);
            continue;
        }
        auto rt = std::make_unique<NodeRuntime>();
        rt->config = cfg;
        if (cfg.type == NodeType::Cache) {
            rt->cache = std::make_unique<LruCache>(static_cast<std::size_t>(std::max(0, cfg.cache_capacity)));
        }
        if (cfg.type == NodeType::LoadBalancer) {
            rt->lb = std::make_unique<LoadBalancerState>(cfg.lb_strategy);
        }
        if (cfg.type == NodeType::Client) {
            client_ids.push_back(cfg.id);
        }
        node_order.push_back(cfg.id);
        nodes[cfg.id] = std::move(rt);
    }

    for (const auto& edge : request.edges) {
        if (!nodes.count(edge.source) || !nodes.count(edge.target)) {
            summary.valid = false;
            summary.validation_errors.push_back("Edge references unknown node: " + edge.source + " -> " + edge.target);
            continue;
        }
        if (edge.source == edge.target) {
            summary.valid = false;
            summary.validation_errors.push_back("Self-loop edge is not permitted on node: " + edge.source);
            continue;
        }
        nodes[edge.source]->outgoing.push_back(edge);
    }

    for (const auto& fw : request.failures) {
        if (nodes.count(fw.node_id)) {
            nodes[fw.node_id]->failure_windows.push_back(fw);
        }
    }

    if (client_ids.empty()) {
        summary.valid = false;
        summary.validation_errors.push_back("Architecture must contain at least one Client node to generate traffic.");
    } else {
        bool any_client_connected = false;
        for (const auto& cid : client_ids) {
            if (!nodes[cid]->outgoing.empty()) {
                any_client_connected = true;
                break;
            }
        }
        if (!any_client_connected) {
            summary.valid = false;
            summary.validation_errors.push_back("Client node must be connected to at least one downstream component.");
        }
    }

    if (!summary.valid) {
        return summary;
    }

    std::mt19937_64 rng(request.workload.seed);
    std::uniform_real_distribution<double> uni01(0.0, 1.0);
    EventQueue queue;

    const double base_rps = request.workload.requests_per_second;
    const double duration_ms = request.workload.duration_ms;

    // Schedule request arrivals per client node (split traffic evenly across clients)
    const double per_client_rps = base_rps / static_cast<double>(client_ids.size());
    for (const auto& cid : client_ids) {
        SimEvent gen;
        gen.timestamp_ms = 0.0;
        gen.type = EventType::RequestGenerate;
        gen.node_id = cid;
        queue.push(std::move(gen));
    }

    std::unordered_map<std::uint64_t, RequestState> requests;
    std::uint64_t next_request_id = 1;
    std::vector<double> completed_latencies;

    const int num_buckets = 20;
    const double bucket_ms = std::max(50.0, duration_ms / static_cast<double>(num_buckets));
    struct BucketAgg {
        std::vector<double> latencies;
        std::uint64_t completed{0};
        std::uint64_t errors{0};
        int max_queue{0};
    };
    std::vector<BucketAgg> buckets(num_buckets);

    auto bucket_index = [&](double t_ms) -> int {
        int idx = static_cast<int>(t_ms / bucket_ms);
        return std::clamp(idx, 0, num_buckets - 1);
    };

    auto sample_jitter = [&](double jitter_ms) -> double {
        if (jitter_ms <= 0.0) return 0.0;
        return (uni01(rng) * 2.0 - 1.0) * jitter_ms;
    };

    auto sample_service_ms = [&](const NodeConfig& cfg, bool is_read) -> double {
        double mean = cfg.base_latency_ms;
        if (cfg.type == NodeType::Database) {
            mean = is_read ? cfg.read_latency_ms : cfg.write_latency_ms;
        }
        if (cfg.jitter_ms <= 0.0) {
            return std::max(0.05, mean);
        }
        // Exponential / shifted service time when jitter >= mean, else bounded uniform around mean
        double sampled = mean + sample_jitter(cfg.jitter_ms);
        return std::max(0.05, sampled);
    };

    auto sample_interarrival_ms = [&](double now_ms) -> double {
        double rps = per_client_rps;
        if (request.workload.pattern == WorkloadPattern::Burst) {
            double phase = now_ms / duration_ms;
            if (phase >= 0.30 && phase <= 0.55) {
                rps *= request.workload.burst_multiplier;
            }
        }
        double mean_ms = 1000.0 / std::max(0.1, rps);
        if (request.workload.pattern == WorkloadPattern::Steady) {
            return mean_ms;
        }
        std::exponential_distribution<double> exp_dist(1.0 / mean_ms);
        return std::max(0.01, exp_dist(rng));
    };

    auto sample_key = [&]() -> std::uint64_t {
        int ks = std::max(1, request.workload.keyspace_size);
        int hot_count = std::max(1, static_cast<int>(std::round(ks * request.workload.hot_key_fraction)));
        if (uni01(rng) < request.workload.hot_traffic_share) {
            return static_cast<std::uint64_t>(uni01(rng) * hot_count);
        }
        if (hot_count >= ks) return 0;
        return static_cast<std::uint64_t>(hot_count + static_cast<int>(uni01(rng) * (ks - hot_count)));
    };

    auto complete_request = [&](RequestState& req_state, double now_ms) {
        if (req_state.completed || req_state.failed || req_state.dropped) return;
        req_state.completed = true;
        double lat = std::max(0.0, now_ms - req_state.created_ms);
        completed_latencies.push_back(lat);
        summary.completed_requests++;
        int b = bucket_index(now_ms);
        buckets[b].completed++;
        buckets[b].latencies.push_back(lat);
    };

    auto fail_request = [&](RequestState& req_state, double now_ms, bool dropped) {
        if (req_state.completed || req_state.failed || req_state.dropped) return;
        if (dropped) {
            req_state.dropped = true;
            summary.dropped_requests++;
        } else {
            req_state.failed = true;
            summary.failed_requests++;
        }
        int b = bucket_index(now_ms);
        buckets[b].errors++;
    };

    auto route_to_edge = [&](const EdgeConfig& edge, std::uint64_t req_id, double now_ms) {
        summary.edge_traffic[edge.id]++;
        double net_delay = std::max(0.0, edge.network_latency_ms + sample_jitter(edge.network_jitter_ms));
        SimEvent arrive;
        arrive.timestamp_ms = now_ms + net_delay;
        arrive.type = EventType::NodeArrive;
        arrive.request_id = req_id;
        arrive.node_id = edge.target;
        arrive.from_node_id = edge.source;
        queue.push(std::move(arrive));
    };

    auto start_service = [&](NodeRuntime& nr, std::uint64_t req_id, double now_ms) {
        nr.account_time(now_ms);
        nr.active_in_flight++;
        const auto& req_state = requests[req_id];
        double svc = sample_service_ms(nr.config, req_state.is_read);
        nr.total_service_ms += svc;
        SimEvent done;
        done.timestamp_ms = now_ms + svc;
        done.type = EventType::NodeComplete;
        done.request_id = req_id;
        done.node_id = nr.config.id;
        queue.push(std::move(done));
    };

    // Main discrete-event loop
    while (!queue.empty()) {
        if (summary.events_processed >= request.workload.max_events) {
            summary.event_limit_reached = true;
            break;
        }
        SimEvent ev = queue.pop();
        summary.events_processed++;
        const double now = ev.timestamp_ms;

        if (ev.type == EventType::RequestGenerate) {
            if (now >= duration_ms) continue;
            auto& client_rt = *nodes[ev.node_id];
            std::uint64_t rid = next_request_id++;
            RequestState st;
            st.id = rid;
            st.created_ms = now;
            st.is_read = (uni01(rng) < request.workload.read_ratio);
            st.key = sample_key();
            requests[rid] = st;
            summary.total_requests++;
            client_rt.received++;
            client_rt.completed++;

            if (!client_rt.outgoing.empty()) {
                const auto& edge = client_rt.outgoing[rid % client_rt.outgoing.size()];
                route_to_edge(edge, rid, now);
            } else {
                fail_request(requests[rid], now, false);
            }

            double next_t = now + sample_interarrival_ms(now);
            if (next_t < duration_ms) {
                SimEvent next_gen;
                next_gen.timestamp_ms = next_t;
                next_gen.type = EventType::RequestGenerate;
                next_gen.node_id = ev.node_id;
                queue.push(std::move(next_gen));
            }
            continue;
        }

        auto& nr = *nodes[ev.node_id];
        auto req_it = requests.find(ev.request_id);
        if (req_it == requests.end()) continue;
        auto& req_state = req_it->second;

        if (ev.type == EventType::NodeArrive) {
            nr.received++;
            req_state.hops++;
            if (req_state.hops > 24) {
                nr.failed++;
                fail_request(req_state, now, false);
                continue;
            }
            if (nr.is_down(now)) {
                nr.failed++;
                fail_request(req_state, now, false);
                continue;
            }

            nr.account_time(now);
            if (nr.active_in_flight < nr.effective_concurrency()) {
                start_service(nr, req_state.id, now);
            } else if (static_cast<int>(nr.wait_queue.size()) < nr.effective_queue_capacity()) {
                nr.wait_queue.push_back(req_state.id);
                int qd = static_cast<int>(nr.wait_queue.size());
                if (qd > nr.max_queue_depth) nr.max_queue_depth = qd;
                if (qd > summary.peak_queue_depth) summary.peak_queue_depth = qd;
                int b = bucket_index(now);
                if (qd > buckets[b].max_queue) buckets[b].max_queue = qd;
            } else {
                nr.dropped++;
                fail_request(req_state, now, true);
            }
            continue;
        }

        if (ev.type == EventType::NodeComplete) {
            nr.account_time(now);
            nr.active_in_flight = std::max(0, nr.active_in_flight - 1);

            if (nr.is_down(now)) {
                nr.failed++;
                fail_request(req_state, now, false);
            } else {
                nr.completed++;
                // Route downstream based on component semantics
                if (nr.config.type == NodeType::LoadBalancer) {
                    if (nr.outgoing.empty()) {
                        nr.failed++;
                        fail_request(req_state, now, false);
                    } else {
                        std::vector<BackendTarget> targets;
                        targets.reserve(nr.outgoing.size());
                        for (const auto& edge : nr.outgoing) {
                            const auto& dst = *nodes[edge.target];
                            targets.push_back(BackendTarget{
                                dst.config.id,
                                dst.config.weight * std::max(1, dst.config.replicas),
                                dst.active_in_flight + static_cast<int>(dst.wait_queue.size()),
                                !dst.is_down(now)
                            });
                        }
                        int chosen = nr.lb->select_index(targets);
                        if (chosen < 0) {
                            nr.failed++;
                            fail_request(req_state, now, false);
                        } else {
                            route_to_edge(nr.outgoing[static_cast<std::size_t>(chosen)], req_state.id, now);
                        }
                    }
                } else if (nr.config.type == NodeType::Cache) {
                    if (req_state.is_read) {
                        bool hit = nr.cache->get(req_state.key);
                        if (hit) {
                            complete_request(req_state, now);
                        } else {
                            // Cache miss: populate cache and forward to downstream DB if connected
                            nr.cache->put(req_state.key);
                            if (nr.outgoing.empty()) {
                                complete_request(req_state, now);
                            } else {
                                route_to_edge(nr.outgoing[req_state.id % nr.outgoing.size()], req_state.id, now);
                            }
                        }
                    } else {
                        // Write invalidates/updates cache and writes through to DB
                        nr.cache->invalidate(req_state.key);
                        if (nr.outgoing.empty()) {
                            complete_request(req_state, now);
                        } else {
                            route_to_edge(nr.outgoing[req_state.id % nr.outgoing.size()], req_state.id, now);
                        }
                    }
                } else if (nr.config.type == NodeType::ApiServer) {
                    if (nr.outgoing.empty()) {
                        complete_request(req_state, now);
                    } else {
                        // Prefer Cache for reads when both Cache and DB are wired; prefer MQ for writes if MQ exists
                        const EdgeConfig* chosen_edge = nullptr;
                        if (req_state.is_read) {
                            for (const auto& edge : nr.outgoing) {
                                if (nodes[edge.target]->config.type == NodeType::Cache) {
                                    chosen_edge = &edge;
                                    break;
                                }
                            }
                        } else {
                            for (const auto& edge : nr.outgoing) {
                                if (nodes[edge.target]->config.type == NodeType::MessageQueue) {
                                    chosen_edge = &edge;
                                    break;
                                }
                            }
                            if (!chosen_edge) {
                                for (const auto& edge : nr.outgoing) {
                                    if (nodes[edge.target]->config.type == NodeType::Database) {
                                        chosen_edge = &edge;
                                        break;
                                    }
                                }
                            }
                        }
                        if (!chosen_edge) {
                            chosen_edge = &nr.outgoing[req_state.id % nr.outgoing.size()];
                        }
                        route_to_edge(*chosen_edge, req_state.id, now);
                    }
                } else if (nr.config.type == NodeType::MessageQueue) {
                    if (nr.outgoing.empty()) {
                        complete_request(req_state, now);
                    } else {
                        // Dispatch to least-loaded healthy worker
                        const EdgeConfig* best = nullptr;
                        int best_load = 1e9;
                        for (const auto& edge : nr.outgoing) {
                            const auto& dst = *nodes[edge.target];
                            if (dst.is_down(now)) continue;
                            int load = dst.active_in_flight + static_cast<int>(dst.wait_queue.size());
                            if (load < best_load) {
                                best_load = load;
                                best = &edge;
                            }
                        }
                        if (!best) {
                            nr.failed++;
                            fail_request(req_state, now, false);
                        } else {
                            route_to_edge(*best, req_state.id, now);
                        }
                    }
                } else {
                    // Database or Worker: forward if further edges exist, otherwise finish request
                    if (nr.outgoing.empty()) {
                        complete_request(req_state, now);
                    } else {
                        route_to_edge(nr.outgoing[req_state.id % nr.outgoing.size()], req_state.id, now);
                    }
                }
            }

            // Dequeue next waiting request immediately if capacity is now free
            if (!nr.wait_queue.empty() && !nr.is_down(now)) {
                std::uint64_t next_rid = nr.wait_queue.front();
                nr.wait_queue.pop_front();
                start_service(nr, next_rid, now);
            }
        }
    }

    // Finalize metrics
    std::sort(completed_latencies.begin(), completed_latencies.end());
    if (!completed_latencies.empty()) {
        double sum_lat = 0.0;
        for (double l : completed_latencies) sum_lat += l;
        summary.avg_latency_ms = round3(sum_lat / static_cast<double>(completed_latencies.size()));
        summary.p50_latency_ms = round3(percentile_sorted(completed_latencies, 50.0));
        summary.p95_latency_ms = round3(percentile_sorted(completed_latencies, 95.0));
        summary.p99_latency_ms = round3(percentile_sorted(completed_latencies, 99.0));
    }
    summary.throughput_rps = round3(
        static_cast<double>(summary.completed_requests) / std::max(0.001, duration_ms / 1000.0)
    );
    std::uint64_t total_err = summary.failed_requests + summary.dropped_requests;
    summary.error_rate = summary.total_requests > 0
        ? round3(static_cast<double>(total_err) / static_cast<double>(summary.total_requests))
        : 0.0;

    std::uint64_t total_cache_hits = 0;
    std::uint64_t total_cache_misses = 0;

    for (const auto& nid : node_order) {
        auto& nr = *nodes[nid];
        nr.account_time(duration_ms);
        ComponentMetrics cm;
        cm.node_id = nr.config.id;
        cm.label = nr.config.label;
        cm.type = node_type_to_string(nr.config.type);
        cm.requests_received = nr.received;
        cm.requests_completed = nr.completed;
        cm.requests_dropped = nr.dropped;
        cm.requests_failed = nr.failed;
        cm.max_queue_depth = nr.max_queue_depth;
        cm.avg_queue_depth = round3(nr.queue_depth_area / std::max(1.0, duration_ms));
        cm.avg_service_ms = nr.completed > 0
            ? round3(nr.total_service_ms / static_cast<double>(nr.completed))
            : round3(nr.config.base_latency_ms);
        double capacity_ms = duration_ms * static_cast<double>(nr.effective_concurrency());
        cm.utilization = nr.config.type == NodeType::Client
            ? 0.0
            : round3(std::clamp(nr.busy_slot_ms / std::max(1.0, capacity_ms), 0.0, 1.0));

        if (nr.cache) {
            cm.cache_hits = nr.cache->hits();
            cm.cache_misses = nr.cache->misses();
            cm.cache_evictions = nr.cache->evictions();
            total_cache_hits += cm.cache_hits;
            total_cache_misses += cm.cache_misses;
        }

        // Automated bottleneck detection based on actual utilization, drops, and queueing
        if (nr.config.type != NodeType::Client) {
            if (cm.requests_dropped > 0 || cm.utilization >= 0.85 || cm.max_queue_depth > nr.effective_queue_capacity() / 2) {
                cm.is_bottleneck = true;
                BottleneckFinding bf;
                bf.node_id = cm.node_id;
                bf.label = cm.label;
                bf.severity = (cm.requests_dropped > 0 || cm.utilization >= 0.95) ? "critical" : "warning";
                if (cm.requests_dropped > 0) {
                    bf.reason = "Queue saturated with " + std::to_string(cm.requests_dropped) +
                                " dropped requests (utilization " + std::to_string(static_cast<int>(cm.utilization * 100)) + "%).";
                } else {
                    bf.reason = "High saturation (" + std::to_string(static_cast<int>(cm.utilization * 100)) +
                                "% utilization, peak queue " + std::to_string(cm.max_queue_depth) + ").";
                }
                if (nr.config.type == NodeType::Database) {
                    bf.recommendation = "Introduce an LRU Cache in front of the Database for reads or increase DB concurrency/replicas.";
                } else if (nr.config.type == NodeType::ApiServer || nr.config.type == NodeType::Worker) {
                    bf.recommendation = "Scale horizontally by increasing replicas or add a Load Balancer across multiple instances.";
                } else {
                    bf.recommendation = "Increase capacity/concurrency or add an asynchronous Message Queue to absorb bursts.";
                }
                summary.bottlenecks.push_back(std::move(bf));
            }
        }
        summary.components.push_back(std::move(cm));
    }

    if (total_cache_hits + total_cache_misses > 0) {
        summary.cache_hit_ratio = round3(
            static_cast<double>(total_cache_hits) / static_cast<double>(total_cache_hits + total_cache_misses)
        );
    }

    for (int i = 0; i < num_buckets; ++i) {
        auto& b = buckets[i];
        std::sort(b.latencies.begin(), b.latencies.end());
        TimeSeriesPoint pt;
        pt.time_ms = round3(static_cast<double>(i + 1) * bucket_ms);
        pt.throughput_rps = round3(static_cast<double>(b.completed) / std::max(0.001, bucket_ms / 1000.0));
        if (!b.latencies.empty()) {
            double s = 0.0;
            for (double v : b.latencies) s += v;
            pt.avg_latency_ms = round3(s / static_cast<double>(b.latencies.size()));
            pt.p95_latency_ms = round3(percentile_sorted(b.latencies, 95.0));
        }
        std::uint64_t total_b = b.completed + b.errors;
        pt.error_rate = total_b > 0 ? round3(static_cast<double>(b.errors) / static_cast<double>(total_b)) : 0.0;
        pt.max_queue_depth = b.max_queue;
        summary.timeline.push_back(std::move(pt));
    }

    return summary;
}

JsonValue serialize_simulation_summary(const SimulationSummary& s) {
    JsonValue::Object root;
    root["valid"] = JsonValue(s.valid);
    JsonValue::Array errs;
    for (const auto& e : s.validation_errors) errs.emplace_back(e);
    root["validation_errors"] = JsonValue(std::move(errs));
    root["seed"] = JsonValue(s.seed);
    root["duration_ms"] = JsonValue(s.duration_ms);
    root["events_processed"] = JsonValue(s.events_processed);
    root["event_limit_reached"] = JsonValue(s.event_limit_reached);
    root["total_requests"] = JsonValue(s.total_requests);
    root["completed_requests"] = JsonValue(s.completed_requests);
    root["failed_requests"] = JsonValue(s.failed_requests);
    root["dropped_requests"] = JsonValue(s.dropped_requests);
    root["target_rps"] = JsonValue(s.target_rps);
    root["throughput_rps"] = JsonValue(s.throughput_rps);
    root["avg_latency_ms"] = JsonValue(s.avg_latency_ms);
    root["p50_latency_ms"] = JsonValue(s.p50_latency_ms);
    root["p95_latency_ms"] = JsonValue(s.p95_latency_ms);
    root["p99_latency_ms"] = JsonValue(s.p99_latency_ms);
    root["error_rate"] = JsonValue(s.error_rate);
    root["cache_hit_ratio"] = JsonValue(s.cache_hit_ratio);
    root["peak_queue_depth"] = JsonValue(s.peak_queue_depth);

    JsonValue::Array comps;
    for (const auto& c : s.components) {
        JsonValue::Object o;
        o["node_id"] = JsonValue(c.node_id);
        o["label"] = JsonValue(c.label);
        o["type"] = JsonValue(c.type);
        o["requests_received"] = JsonValue(c.requests_received);
        o["requests_completed"] = JsonValue(c.requests_completed);
        o["requests_dropped"] = JsonValue(c.requests_dropped);
        o["requests_failed"] = JsonValue(c.requests_failed);
        o["cache_hits"] = JsonValue(c.cache_hits);
        o["cache_misses"] = JsonValue(c.cache_misses);
        o["cache_evictions"] = JsonValue(c.cache_evictions);
        o["max_queue_depth"] = JsonValue(c.max_queue_depth);
        o["avg_queue_depth"] = JsonValue(c.avg_queue_depth);
        o["avg_service_ms"] = JsonValue(c.avg_service_ms);
        o["utilization"] = JsonValue(c.utilization);
        o["is_bottleneck"] = JsonValue(c.is_bottleneck);
        comps.emplace_back(std::move(o));
    }
    root["components"] = JsonValue(std::move(comps));

    JsonValue::Array tl;
    for (const auto& pt : s.timeline) {
        JsonValue::Object o;
        o["time_ms"] = JsonValue(pt.time_ms);
        o["throughput_rps"] = JsonValue(pt.throughput_rps);
        o["avg_latency_ms"] = JsonValue(pt.avg_latency_ms);
        o["p95_latency_ms"] = JsonValue(pt.p95_latency_ms);
        o["error_rate"] = JsonValue(pt.error_rate);
        o["max_queue_depth"] = JsonValue(pt.max_queue_depth);
        tl.emplace_back(std::move(o));
    }
    root["timeline"] = JsonValue(std::move(tl));

    JsonValue::Array bns;
    for (const auto& b : s.bottlenecks) {
        JsonValue::Object o;
        o["node_id"] = JsonValue(b.node_id);
        o["label"] = JsonValue(b.label);
        o["severity"] = JsonValue(b.severity);
        o["reason"] = JsonValue(b.reason);
        o["recommendation"] = JsonValue(b.recommendation);
        bns.emplace_back(std::move(o));
    }
    root["bottlenecks"] = JsonValue(std::move(bns));

    JsonValue::Object et;
    for (const auto& [k, v] : s.edge_traffic) {
        et[k] = JsonValue(v);
    }
    root["edge_traffic"] = JsonValue(std::move(et));

    return JsonValue(std::move(root));
}

std::string run_simulation_json(const std::string& input_json) {
    try {
        JsonValue parsed = JsonValue::parse(input_json);
        SimulationRequest req = parse_simulation_request(parsed);
        SimulationSummary res = run_simulation(req);
        return serialize_simulation_summary(res).dump();
    } catch (const std::exception& exc) {
        SimulationSummary err;
        err.valid = false;
        err.validation_errors.push_back(std::string("Invalid simulation payload: ") + exc.what());
        return serialize_simulation_summary(err).dump();
    }
}

}  // namespace scalelab

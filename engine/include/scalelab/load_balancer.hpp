#pragma once

#include <cstddef>
#include <limits>
#include <string>
#include <vector>

#include "scalelab/types.hpp"

namespace scalelab {

struct BackendTarget {
    std::string node_id;
    int weight{1};
    int active_connections{0};
    bool healthy{true};
};

class LoadBalancerState {
public:
    explicit LoadBalancerState(LoadBalancerStrategy strategy) : strategy_(strategy) {}

    int select_index(const std::vector<BackendTarget>& targets) {
        if (targets.empty()) return -1;

        std::vector<int> healthy_indices;
        healthy_indices.reserve(targets.size());
        for (std::size_t i = 0; i < targets.size(); ++i) {
            if (targets[i].healthy) {
                healthy_indices.push_back(static_cast<int>(i));
            }
        }
        if (healthy_indices.empty()) return -1;

        if (strategy_ == LoadBalancerStrategy::RoundRobin) {
            int chosen = healthy_indices[rr_cursor_ % healthy_indices.size()];
            rr_cursor_++;
            return chosen;
        }

        if (strategy_ == LoadBalancerStrategy::LeastConnections) {
            int best_idx = healthy_indices[0];
            int best_conn = targets[best_idx].active_connections;
            for (int idx : healthy_indices) {
                if (targets[idx].active_connections < best_conn) {
                    best_conn = targets[idx].active_connections;
                    best_idx = idx;
                }
            }
            return best_idx;
        }

        // Smooth Weighted Round-Robin (deterministic, respects relative weights)
        if (current_weights_.size() != targets.size()) {
            current_weights_.assign(targets.size(), 0);
        }
        int total_weight = 0;
        int best_idx = healthy_indices[0];
        int best_weight = std::numeric_limits<int>::min();
        for (int idx : healthy_indices) {
            int w = targets[idx].weight > 0 ? targets[idx].weight : 1;
            current_weights_[idx] += w;
            total_weight += w;
            if (current_weights_[idx] > best_weight) {
                best_weight = current_weights_[idx];
                best_idx = idx;
            }
        }
        current_weights_[best_idx] -= total_weight;
        return best_idx;
    }

private:
    LoadBalancerStrategy strategy_;
    std::size_t rr_cursor_{0};
    std::vector<int> current_weights_;
};

}  // namespace scalelab

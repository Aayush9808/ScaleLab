#pragma once

#include <cstdint>
#include <queue>
#include <string>
#include <vector>

namespace scalelab {

enum class EventType {
    RequestGenerate,
    NodeArrive,
    NodeComplete
};

struct SimEvent {
    double timestamp_ms{0.0};
    std::uint64_t sequence_id{0};
    EventType type{EventType::NodeArrive};
    std::uint64_t request_id{0};
    std::string node_id;
    std::string from_node_id;
};

struct SimEventGreater {
    bool operator()(const SimEvent& a, const SimEvent& b) const {
        if (a.timestamp_ms != b.timestamp_ms) {
            return a.timestamp_ms > b.timestamp_ms;
        }
        return a.sequence_id > b.sequence_id;
    }
};

class EventQueue {
public:
    void push(SimEvent ev) {
        ev.sequence_id = next_seq_++;
        heap_.push(std::move(ev));
    }

    bool empty() const { return heap_.empty(); }
    std::size_t size() const { return heap_.size(); }

    SimEvent pop() {
        SimEvent top = heap_.top();
        heap_.pop();
        return top;
    }

private:
    std::uint64_t next_seq_{0};
    std::priority_queue<SimEvent, std::vector<SimEvent>, SimEventGreater> heap_;
};

}  // namespace scalelab

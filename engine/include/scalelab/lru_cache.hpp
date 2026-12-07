#pragma once

#include <cstddef>
#include <cstdint>
#include <list>
#include <unordered_map>

namespace scalelab {

class LruCache {
public:
    explicit LruCache(std::size_t capacity) : capacity_(capacity) {}

    bool get(std::uint64_t key) {
        if (capacity_ == 0) {
            misses_++;
            return false;
        }
        auto it = index_.find(key);
        if (it == index_.end()) {
            misses_++;
            return false;
        }
        order_.splice(order_.begin(), order_, it->second);
        hits_++;
        return true;
    }

    void put(std::uint64_t key) {
        if (capacity_ == 0) return;
        auto it = index_.find(key);
        if (it != index_.end()) {
            order_.splice(order_.begin(), order_, it->second);
            return;
        }
        if (order_.size() >= capacity_) {
            std::uint64_t victim = order_.back();
            order_.pop_back();
            index_.erase(victim);
            evictions_++;
        }
        order_.push_front(key);
        index_[key] = order_.begin();
    }

    void invalidate(std::uint64_t key) {
        auto it = index_.find(key);
        if (it != index_.end()) {
            order_.erase(it->second);
            index_.erase(it);
        }
    }

    std::size_t size() const { return order_.size(); }
    std::size_t capacity() const { return capacity_; }
    std::uint64_t hits() const { return hits_; }
    std::uint64_t misses() const { return misses_; }
    std::uint64_t evictions() const { return evictions_; }

private:
    std::size_t capacity_;
    std::list<std::uint64_t> order_;
    std::unordered_map<std::uint64_t, std::list<std::uint64_t>::iterator> index_;
    std::uint64_t hits_{0};
    std::uint64_t misses_{0};
    std::uint64_t evictions_{0};
};

}  // namespace scalelab

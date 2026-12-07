#include <iostream>
#include <sstream>
#include <string>

#include "scalelab/simulator.hpp"

int main() {
    std::ostringstream buffer;
    buffer << std::cin.rdbuf();
    std::string input = buffer.str();
    if (input.empty()) {
        std::cerr << "Expected simulation JSON on stdin.\n";
        return 1;
    }
    std::cout << scalelab::run_simulation_json(input) << '\n';
    return 0;
}

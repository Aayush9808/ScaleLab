#include <cstdlib>
#include <cstring>
#include <string>

#include "scalelab/simulator.hpp"

extern "C" {

char* scalelab_run_json(const char* input_json) {
    std::string output = scalelab::run_simulation_json(input_json ? std::string(input_json) : std::string());
    char* result = static_cast<char*>(std::malloc(output.size() + 1));
    if (result) {
        std::memcpy(result, output.c_str(), output.size() + 1);
    }
    return result;
}

}  // extern "C"

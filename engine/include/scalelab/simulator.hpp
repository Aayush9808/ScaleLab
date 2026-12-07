#pragma once

#include <string>
#include "scalelab/json.hpp"
#include "scalelab/types.hpp"

namespace scalelab {

SimulationRequest parse_simulation_request(const JsonValue& root);
JsonValue serialize_simulation_summary(const SimulationSummary& summary);
SimulationSummary run_simulation(const SimulationRequest& request);
std::string run_simulation_json(const std::string& input_json);

}  // namespace scalelab

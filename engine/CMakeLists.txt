cmake_minimum_required(VERSION 3.20)
project(ScaleLabEngine VERSION 0.1.0 LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

add_library(scalelab_engine STATIC
    src/json.cpp
    src/simulator.cpp
)

target_include_directories(scalelab_engine PUBLIC
    ${CMAKE_CURRENT_SOURCE_DIR}/include
)

if (MSVC)
    target_compile_options(scalelab_engine PRIVATE /W4 /O2)
else()
    target_compile_options(scalelab_engine PRIVATE -Wall -Wextra -Wpedantic -O2)
endif()

if (EMSCRIPTEN)
    add_executable(scalelab_wasm src/wasm_bridge.cpp)
    target_link_libraries(scalelab_wasm PRIVATE scalelab_engine)
    set_target_properties(scalelab_wasm PROPERTIES
        SUFFIX ".js"
        LINK_FLAGS "-s WASM=1 -s MODULARIZE=1 -s EXPORT_NAME=createScaleLabModule -s ALLOW_MEMORY_GROWTH=1 -s EXPORTED_FUNCTIONS=['_scalelab_run_json','_malloc','_free'] -s EXPORTED_RUNTIME_METHODS=['UTF8ToString','stringToUTF8','lengthBytesUTF8']"
    )
else()
    add_executable(scalelab_cli src/cli_main.cpp)
    target_link_libraries(scalelab_cli PRIVATE scalelab_engine)

    add_executable(scalelab_tests tests/engine_tests.cpp)
    target_link_libraries(scalelab_tests PRIVATE scalelab_engine)

    add_executable(scalelab_bench benchmarks/engine_bench.cpp)
    target_link_libraries(scalelab_bench PRIVATE scalelab_engine)

    enable_testing()
    add_test(NAME scalelab_unit_tests COMMAND scalelab_tests)
endif()

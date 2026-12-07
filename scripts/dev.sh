#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${SCALELAB_PORT:-3200}"
HOST="${SCALELAB_HOST:-127.0.0.1}"

if [[ ! -x "$ROOT_DIR/engine/build/scalelab_cli" ]]; then
  echo "Building C++20 simulation engine..."
  cmake -S "$ROOT_DIR/engine" -B "$ROOT_DIR/engine/build" -DCMAKE_BUILD_TYPE=Release
  cmake --build "$ROOT_DIR/engine/build" -j
fi

if command -v lsof >/dev/null 2>&1; then
  if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
    echo "ERROR: Port $PORT is already in use. Choose another port via SCALELAB_PORT=3201 ./scripts/dev.sh" >&2
    exit 1
  fi
fi

echo "Starting ScaleLab Studio on http://${HOST}:${PORT}"
cd "$ROOT_DIR/web"
export SCALELAB_PORT="$PORT"
export NEXT_TELEMETRY_DISABLED=1
export NEXT_IGNORE_INCORRECT_LOCKFILE=1
exec npx next dev -H "$HOST" -p "$PORT"

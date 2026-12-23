#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

(cd proxy && npm ci)
pack="${XDG_DATA_HOME:-$HOME/.local/share}/maki/site/pack/local/start"
mkdir -p "$pack"
ln -sfn "$SCRIPT_DIR" "$pack/cursor"

maki auth login cursor

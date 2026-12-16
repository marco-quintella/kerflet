#!/usr/bin/env bash
# Print the native path of the built CLI entry point.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
if ROOT_NATIVE="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then :; else ROOT_NATIVE="$ROOT"; fi
CLI="$ROOT_NATIVE/packages/kerflet/dist/cli/main.js"
if [ ! -f "$ROOT/packages/kerflet/dist/cli/main.js" ]; then
    echo "cli-path: $CLI is missing; run pnpm build first" >&2
    exit 1
fi
printf '%s\n' "$CLI"

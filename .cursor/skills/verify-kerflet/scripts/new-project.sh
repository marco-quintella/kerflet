#!/usr/bin/env bash
# Create an isolated Kerflet project for verification. Prints its path.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
NAME="${1:-project}"
WORK_ROOT="$ROOT/examples/todo-sqlite/data"
mkdir -p "$WORK_ROOT"
DIR="$(mktemp -d "$WORK_ROOT/$NAME-XXXXXX")"
mkdir -p "$DIR/src/db" "$DIR/migrations"
cp "$ROOT/examples/todo-sqlite/src/db/schema.ts" "$DIR/src/db/schema.ts"
cp "$ROOT/examples/todo-sqlite/src/script.ts" "$DIR/src/script.ts"
cp "$ROOT/examples/todo-sqlite/kerflet.config.ts" "$DIR/kerflet.config.ts"
printf '%s\n' "$DIR"

#!/usr/bin/env bash
# Build the Lean 4 model and check every theorem and conformance example.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LEAN_DIR="$SCRIPT_DIR/../formal/lean"

if ! command -v lake >/dev/null 2>&1; then
    if [ -x "$HOME/.elan/bin/lake" ]; then
        export PATH="$HOME/.elan/bin:$PATH"
    else
        echo "formal-lean: lake not found; install elan from https://leanprover.github.io/lean4/doc/setup.html" >&2
        exit 1
    fi
fi

cd "$LEAN_DIR"
LOG="$(mktemp)"
trap 'rm -f "$LOG"' EXIT
set +e
lake build 2>&1 | tee "$LOG"
status="${PIPESTATUS[0]}"
set -e
if [ "$status" -ne 0 ]; then
    echo "formal-lean: lake build exited with status $status" >&2
    exit 1
fi
if ! grep -q "Build completed successfully" "$LOG"; then
    echo "formal-lean: lake build did not report success" >&2
    exit 1
fi

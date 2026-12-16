#!/usr/bin/env bash
# Run the formal checks: conformance vectors, Lean build, TLC model check.
set -uo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
if ROOT_NATIVE="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then :; else ROOT_NATIVE="$ROOT"; fi
cd "$ROOT"

SYNC_COMMIT="dd1587be7fbbbbf9ecf51c4cd3f0889e0d06f012"
COVERED_FILES=(
  packages/mortise/src/client/queue.ts
  packages/mortise/src/client/client.ts
  packages/mortise/src/client/tx.ts
  packages/mortise/src/query/compile.ts
  packages/mortise/src/schema/ident.ts
  packages/mortise/src/codec/kinds.ts
)

echo "== coverage sync vs $SYNC_COMMIT =="
if command -v git >/dev/null 2>&1 && git rev-parse --git-dir >/dev/null 2>&1; then
  CHANGED="$(git diff --name-only "$SYNC_COMMIT" -- "${COVERED_FILES[@]}" 2>/dev/null || true)"
  if [ -n "$CHANGED" ]; then
    echo "covered files changed since the sync commit; review the mapping tables before trusting a pass:"
    printf '  %s\n' $CHANGED
  else
    echo "ok  covered files unchanged since the sync commit"
  fi
else
  echo "note  not a git checkout; skipping sync diff"
fi

echo "== conformance vectors (TypeScript vs Lean) =="
if [ ! -f "$ROOT/node_modules/vitest/vitest.mjs" ]; then
  echo "FAIL  node_modules/vitest missing; run pnpm install" >&2
  exit 1
fi
node "$ROOT_NATIVE/node_modules/vitest/vitest.mjs" run tests/formal/conformance.test.ts
conformance_status=$?

echo "== lean 4 build =="
bash "$ROOT/scripts/formal-lean.sh"
lean_status=$?

echo "== tla+ model check =="
bash "$ROOT/scripts/formal-tla.sh"
tla_status=$?

echo "== summary =="
echo "conformance=$conformance_status lean=$lean_status tla=$tla_status"
if [ "$conformance_status" -ne 0 ] || [ "$lean_status" -ne 0 ] || [ "$tla_status" -ne 0 ]; then
  echo "verify-mortise-formal: FAILED" >&2
  exit 1
fi
echo "verify-mortise-formal: passed"

#!/usr/bin/env bash
# Run the formal checks: conformance vectors, Lean build, TLC model check.
set -uo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"
if ROOT_NATIVE="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then :; else ROOT_NATIVE="$ROOT"; fi
cd "$ROOT"

SYNC_COMMIT="7e2258ab4b1471294da31a04fa005ead9f11e478"
COVERED_FILES=(
  packages/kerflet/src/client/queue.ts
  packages/kerflet/src/client/client.ts
  packages/kerflet/src/client/tx.ts
  packages/kerflet/src/query/compile.ts
  packages/kerflet/src/schema/ident.ts
  packages/kerflet/src/codec/kinds.ts
)

echo "== coverage sync vs $SYNC_COMMIT =="
if command -v git >/dev/null 2>&1 && git rev-parse --git-dir >/dev/null 2>&1; then
  if ! git cat-file -e "$SYNC_COMMIT^{commit}" 2>/dev/null; then
    echo "warn  sync commit $SYNC_COMMIT is unavailable in this checkout; coverage sync unknown"
  elif CHANGED="$(git diff --name-only "$SYNC_COMMIT" -- "${COVERED_FILES[@]}" 2>/dev/null)"; then
    if [ -n "$CHANGED" ]; then
      echo "covered files changed since the sync commit; review the mapping tables before trusting a pass:"
      printf '  %s\n' $CHANGED
    else
      echo "ok  covered files unchanged since the sync commit"
    fi
  else
    echo "warn  git diff against $SYNC_COMMIT failed; coverage sync unknown"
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
  echo "verify-kerflet-formal: FAILED" >&2
  exit 1
fi
echo "verify-kerflet-formal: passed"

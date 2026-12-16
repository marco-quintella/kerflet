#!/usr/bin/env bash
# Read-only readiness check for driving Mortise. Writes nothing.
set -euo pipefail
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/../../../.." && pwd)"

echo "check  node"
node -e "
const [major, minor] = process.versions.node.split('.').map(Number);
const ok = major > 22 || (major === 22 && minor >= 18);
if (!ok) { console.error('node ' + process.versions.node + ' is older than 22.18'); process.exit(1); }
console.log('ok  node ' + process.versions.node);
"

echo "check  build"
if [ ! -f "$ROOT/packages/mortise/dist/cli/main.js" ]; then
    echo "FAIL  packages/mortise/dist/cli/main.js is missing; run pnpm build" >&2
    exit 1
fi
echo "ok  dist/cli/main.js present"

echo "check  workspace link"
if [ ! -e "$ROOT/examples/todo-sqlite/node_modules/mortise-orm" ]; then
    echo "FAIL  examples/todo-sqlite/node_modules/mortise-orm is missing; run pnpm install" >&2
    exit 1
fi
echo "ok  example resolves mortise-orm"

echo "check  doctor command"
CLI="$(bash "$SCRIPT_DIR/cli-path.sh")"
OUT="$(cd "$ROOT/examples/todo-sqlite" && node "$CLI" doctor --json)"
node -e "
const envelope = JSON.parse(process.argv[1]);
if (envelope.command !== 'doctor') { console.error('unexpected command:', envelope.command); process.exit(1); }
if (envelope.info.nodeOk !== true) { console.error('nodeOk is not true:', JSON.stringify(envelope)); process.exit(1); }
console.log('ok  mortise doctor --json nodeOk=true databaseExists=' + envelope.info.databaseExists);
" "$OUT"

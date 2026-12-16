#!/usr/bin/env bash
# Run the README quickstart from a clean copy of the example project, without
# network access, using the freshly built local CLI and library.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
if ROOT_NATIVE="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then :; else ROOT_NATIVE="$ROOT"; fi
CLI="$ROOT_NATIVE/packages/kerflet/dist/cli/main.js"

if [ ! -f "$ROOT/packages/kerflet/dist/cli/main.js" ]; then
    echo "quickstart-check: build first (pnpm build)" >&2
    exit 1
fi

WORK_ROOT="$ROOT/examples/todo-sqlite/data"
mkdir -p "$WORK_ROOT"
WORK_DIR="$(mktemp -d "$WORK_ROOT/quickstart-XXXXXX")"
cleanup() { rm -rf "$WORK_DIR"; }
trap cleanup EXIT

mkdir -p "$WORK_DIR/src/db" "$WORK_DIR/migrations"
cp "$ROOT/examples/todo-sqlite/src/db/schema.ts" "$WORK_DIR/src/db/schema.ts"
cp "$ROOT/examples/todo-sqlite/src/script.ts" "$WORK_DIR/src/script.ts"
cp "$ROOT/examples/todo-sqlite/kerflet.config.ts" "$WORK_DIR/kerflet.config.ts"

cd "$WORK_DIR"

echo "quickstart: migrate create"
node "$CLI" migrate create --name init --json > create.json
node -e "const e=JSON.parse(require('fs').readFileSync('create.json','utf8')); if(!e.ok) process.exit(1); console.log('ok  wrote', e.info.file)"

echo "quickstart: schema edit and second migration"
node -e "
const fs = require('fs');
const path = 'src/db/schema.ts';
let s = fs.readFileSync(path, 'utf8');
s = s.replace('\tname: text(),', '\tname: text(),\n\tnickname: text().nullable(),');
fs.writeFileSync(path, s);
"
node "$CLI" migrate create --name add-users-nickname --json > create2.json
node -e "const e=JSON.parse(require('fs').readFileSync('create2.json','utf8')); if(!e.ok) process.exit(1); console.log('ok  wrote', e.info.file)"

echo "quickstart: migrate apply"
node "$CLI" migrate apply --json > apply.json
node -e "const e=JSON.parse(require('fs').readFileSync('apply.json','utf8')); if(!e.ok || e.info.totalApplied !== 2) { console.error(JSON.stringify(e)); process.exit(1); } console.log('ok  applied', e.info.applied.join(','));"

echo "quickstart: check"
node "$CLI" check --json > check.json
node -e "const e=JSON.parse(require('fs').readFileSync('check.json','utf8')); if(!e.ok || e.findings.length) { console.error(JSON.stringify(e)); process.exit(1); } console.log('clean', JSON.stringify(e.info));"

echo "quickstart: script"
node src/script.ts > script.out
node -e "const out=JSON.parse(require('fs').readFileSync('script.out','utf8')); if(!out.user || out.todos.length !== 3) process.exit(1); console.log('ok  script ran, todos', out.todos.length);"

echo "quickstart-check: passed"

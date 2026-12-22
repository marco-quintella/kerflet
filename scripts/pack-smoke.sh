#!/usr/bin/env bash
# Install the packed tarball into an empty project and run the README quickstart.
# Checks A1 (install + quickstart) and A6 (zero runtime dependencies).
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
if ROOT_NATIVE="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then :; else ROOT_NATIVE="$ROOT"; fi

if [ ! -f "$ROOT/packages/kerflet/dist/cli/main.js" ]; then
    echo "pack-smoke: build first (pnpm build)" >&2
    exit 1
fi

ROOT_TMP="$ROOT/examples/todo-sqlite/data"
mkdir -p "$ROOT_TMP"
TMP_DIR="$(mktemp -d "$ROOT_TMP/pack-smoke-XXXXXX")"
cleanup() { rm -rf "$TMP_DIR"; }
trap cleanup EXIT
if TMP_DIR_NATIVE="$(cd "$TMP_DIR" && pwd -W 2>/dev/null)"; then :; else TMP_DIR_NATIVE="$TMP_DIR"; fi

echo "pack-smoke: packing"
mkdir -p "$TMP_DIR/pack"
TARBALL_NAME="$(cd "$ROOT/packages/kerflet" && npm pack --pack-destination "$TMP_DIR_NATIVE/pack" --silent)"
TARBALL="$TMP_DIR_NATIVE/pack/$TARBALL_NAME"
echo "pack-smoke: tarball $TARBALL_NAME"

mkdir -p "$TMP_DIR/app"
cd "$TMP_DIR/app"
npm init -y >/dev/null
npm pkg set type=module >/dev/null
npm install "$TARBALL" --no-audit --no-fund --silent

echo "pack-smoke: checking zero dependencies (A6)"
node -e "
const pkg = require('./node_modules/@mq-dev/kerflet/package.json');
const deps = pkg.dependencies || {};
if (Object.keys(deps).length !== 0) { console.error('dependencies:', deps); process.exit(1); }
console.log('ok  kerflet has no runtime dependencies, version', pkg.version);
"

mkdir -p src/db migrations
cat > src/db/schema.ts <<'EOF'
import { boolean, defineSchema, id, index, integer, table, text, timestamp } from "@mq-dev/kerflet/schema";

export const users = table("users", {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	createdAt: timestamp().defaultNow(),
});

export const todos = table(
	"todos",
	{
		id: id.uuid(),
		userId: integer().references("users", { onDelete: "cascade" }),
		title: text(),
		done: boolean().default(false),
		createdAt: timestamp().defaultNow(),
	},
	[index("todos_user_done_idx", ["userId", "done"])],
);

export default defineSchema({ users, todos });
EOF

cat > kerflet.config.ts <<'EOF'
import { defineConfig } from "@mq-dev/kerflet/config";

export default defineConfig({
	schema: "./src/db/schema.ts",
	database: "./data/app.db",
	migrations: "./migrations",
});
EOF

echo "pack-smoke: quickstart commands"
npx kerflet migrate create --name create-tables --json > create.json
node -e "const e=JSON.parse(require('fs').readFileSync('create.json','utf8')); if(!e.ok) process.exit(1);"
npx kerflet migrate apply --json > apply.json
node -e "const e=JSON.parse(require('fs').readFileSync('apply.json','utf8')); if(!e.ok) process.exit(1);"
npx kerflet check --json > check.json
node -e "const e=JSON.parse(require('fs').readFileSync('check.json','utf8')); if(!e.ok || e.findings.length) { console.error(JSON.stringify(e)); process.exit(1); } console.log('ok  kerflet check clean', JSON.stringify(e.info));"

echo "pack-smoke: passed"

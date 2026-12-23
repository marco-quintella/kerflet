<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo/lockup-dark.svg">
  <img src="assets/logo/lockup-light.svg" alt="Kerflet" width="300">
</picture>

![CI](https://github.com/marco-quintella/kerflet/actions/workflows/ci.yml/badge.svg)

**The agent-friendly TypeScript ORM.** Schema, types, and migrations that fit, and fail loudly when they don't.

Docs site: <https://marco-quintella.github.io/kerflet/>.

> Status: v0.4.0 release. v0.1 scope in [docs/v0.1-scope.md](docs/v0.1-scope.md), rules in [docs/design.md](docs/design.md), agent guide in [docs/llms.txt](docs/llms.txt), roadmap in [docs/roadmap.md](docs/roadmap.md).

## What Kerflet is

Kerflet is an ORM for codebases that AI agents write and maintain. It makes three bets.

1. A small, explicit API gives an agent fewer wrong patterns to copy.
2. Types derived from one schema file turn drift into a compile error. There is no generate step, so there is no stale client.
3. One command, `kerflet check`, replays every migration in a real SQLite or PostgreSQL database and reports every mismatch with the exact command that fixes it.

It does not compete on query features. It competes on how few silent failures an agent can ship.

## What it stops

| Mistake an agent makes | Gate |
| --- | --- |
| Uses a column that does not exist | `tsc` error from the schema-derived row type |
| Treats a nullable column as always set | `T \| null` in the type |
| Calls `update` or `delete` without `where` | Compile error, plus `KRF4001` at runtime |
| Loads relations in a loop | No lazy loading. `with` runs one batched query per relation, up to two levels |
| Shares a lookup for two tables' ids | Branded id types on row values |
| Edits the schema and forgets the migration | `kerflet check` replays migrations and reports `KRF3006` |
| Edits a migration that already ran | Checksum ledger reports `KRF3002` |
| Writes bad data into a row | Boundary parse reports `KRF4004` with the column and row id |

The full list has 41 entries in [docs/failure-modes.md](docs/failure-modes.md). Each one names its gate and the release that ships it.

## Quickstart

Needs Node 22.18+ on the 22 line, or Node 24+, and ESM.

```console
mkdir todo-app && cd todo-app
npm init -y
npm pkg set type=module
npm install @mq-dev/kerflet
```

Or run `npx kerflet init --dialect sqlite` (or `--dialect postgres`) to create `kerflet.config.ts`, `src/db/schema.ts`, and `migrations/0001_init.sql`, then skip to `kerflet check`.

Create `src/db/schema.ts`:

```ts
import { defineSchema, table, id, text, integer, boolean, timestamp, index } from '@mq-dev/kerflet/schema';

export const users = table('users', {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	createdAt: timestamp().defaultNow(),
});

export const todos = table(
	'todos',
	{
		id: id.uuid(),
		userId: integer().references('users', { onDelete: 'cascade' }),
		title: text(),
		done: boolean().default(false),
		createdAt: timestamp().defaultNow(),
	},
	[index('todos_user_done_idx', ['userId', 'done'])],
);

export default defineSchema({ users, todos });
```

Create `kerflet.config.ts`:

```ts
import { defineConfig } from '@mq-dev/kerflet/config';

export default defineConfig({
	schema: './src/db/schema.ts',
	database: './data/app.db',
	migrations: './migrations',
});
```

Create the first migration, apply it, and check:

```console
$ npx kerflet migrate create --name create-tables
ok  wrote migrations/0001_create-tables.sql
$ npx kerflet migrate apply
ok  applied 1 migration, 1 total
$ npx kerflet check
ok  schema valid, migrations replay clean, 0 pending
```

Change the schema, then run the same loop. If the change drops or alters an existing column, `migrate create` exits 1 with `KRF3005` and names the hand-written SQL you need.

```ts
// src/server.ts
import { createClient } from '@mq-dev/kerflet';
import schema from './db/schema.ts';

const db = createClient({ schema, database: './data/app.db' });

const page = await db.todos.findMany({
	where: { done: false },
	orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
	limit: 20,
	with: { user: true },
});
```

```console
$ kerflet check
error  KRF3006  database differs from schema
  missing column  users.bio    (text, nullable)
  fix: kerflet migrate create --name add-users-bio
```

v0.4.0 supports SQLite through built-in `node:sqlite` and PostgreSQL through `pg`, installed by the app, on Node 22.18+ on the 22 line or 24+, ESM. It keeps zero runtime dependencies for SQLite apps, loads relations up to two levels, and ships `kerflet init` scaffolding. Table counts and numeric aggregates are available as `count({ where? })`, `sum({ column, where? })` and `avg({ column, where? })`. `findMany` and `findOne` accept `select` for table columns and nested relation trees up to two levels; relation `true` returns the full target row and `{ select: { ... } }` projects it, with hidden join keys kept out of results and types. Inside a `transaction()` callback, `tx.transaction` opens a nested savepoint. `groupBy({ by, aggregates, where?, having?, orderBy?, limit?, offset? })` returns typed named aggregates with typed `having` predicates, aggregate ordering and paging. Upsert remains planned for later.

## Agents

Read [docs/llms.txt](docs/llms.txt) first. It lists every public export, the canonical workflow, and the error-code families.

## Repository layout

| Path | What lives there |
| --- | --- |
| `packages/kerflet` | The `kerflet` package and the `kerflet` CLI |
| `examples/todo-sqlite` | Example app with four migrations and a script |
| `tests` | Unit, integration, CLI, type fixtures, and `agent-bugs` tests named after failure ids, plus the lint and docs tests that carry `F13`, `F37`, and `F38` (all 38 v0.1 ids have a test; v0.2 adds F39 to F41; v0.4 adds F42 to F44) |
| `formal/tla` | TLA+ model of the client queue and transaction boundary, checked by TLC |
| `formal/lean` | Lean 4 proofs for identifier, guard, and codec rules, plus shared conformance vectors |
| `scripts` | Acceptance checks, quickstart and pack smoke, performance probes, formal runners |
| `bench/agent-eval` | Ten feature tasks, `kerflet` and raw SQL fixtures, protected-file integrity checks, deterministic fixture self-check, protocol and report |
| `.cursor/skills/verify-kerflet` | Project skill for driving the CLI as a user |
| `.cursor/skills/verify-kerflet-formal` | Project skill for the formal checks and their coverage record |

## Checks

```console
pnpm install
pnpm check                 # typecheck, lint, build, tests, type fixtures
node scripts/verify-v0.1.ts # acceptance checks A2 to A7
node scripts/verify-v0.2.ts # v0.2 failure modes, docs, Postgres CI wiring
node scripts/verify-v0.3.ts # v0.3 release contract, package contents and new API behavior
node scripts/verify-v0.4.ts # v0.4 select relation trees, groupBy modifiers and release contract
node scripts/verify-eval.ts # deterministic agent-eval fixture self-check (no model)
bash scripts/quickstart-check.sh
bash scripts/pack-smoke.sh
bash scripts/formal-tla.sh
bash scripts/formal-lean.sh
node scripts/bench-runtime.ts
node scripts/bench-check.ts
node bench/agent-eval/runner.ts --help # agent evaluation harness; see bench/agent-eval/README.md
```

## Docs

| Document | What it covers |
| --- | --- |
| [docs/llms.txt](docs/llms.txt) | One-page agent guide: exports, rules, workflow, error families |
| [docs/v0.1-scope.md](docs/v0.1-scope.md) | In scope, out of scope, twelve PR units with dependencies and verification, acceptance criteria, risks |
| [docs/roadmap.md](docs/roadmap.md) | Draft version policy, patch policy, version map through 1.0 and open product decisions |
| [docs/plan-v0.3.md](docs/plan-v0.3.md) | 0.3 release scope, formal/package work and acceptance checklist |
| [docs/plan-v0.4.md](docs/plan-v0.4.md) | 0.4 release scope, relation projection/groupBy decisions and acceptance checklist |
| [docs/failure-modes.md](docs/failure-modes.md) | The 44 failure modes Kerflet is designed to stop, with their gates |
| [docs/design.md](docs/design.md) | Data model, type contract, schema DSL, client API, CLI, migration format, determinism rules |
| [docs/errors.md](docs/errors.md) | Error codes `KRF1xxx` to `KRF5xxx` with messages and fixes |
| [formal/tla/README.md](formal/tla/README.md) | Model, invariants, bounds, and how to run TLC |
| [formal/lean/README.md](formal/lean/README.md) | Theorems, scope, and conformance vectors |
| [docs/identity.md](docs/identity.md) | Name story, pronunciation, taglines, voice, palette, mark |
| [docs/naming.md](docs/naming.md) | Availability evidence for the Kerflet name and rejected candidates |
| [assets/brand-preview.html](assets/brand-preview.html) | Visual brand preview: lockup, mark sizes, palette, type, voice, product mock |

## Contributing

Read [docs/v0.1-scope.md](docs/v0.1-scope.md) and [docs/design.md](docs/design.md) first. One pull request covers one unit from the plan. Run `pnpm check` and the relevant formal check before opening it.

## License

MIT. See [LICENSE](LICENSE).

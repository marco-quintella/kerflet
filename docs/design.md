# Design

This document is the v0.4 contract. It records the decisions the scope plan depends on. When a rule changes, change it here first, then update the plan and the code in the same wave.

## Tenets

1. One schema, no generate step. TypeScript derives row types from the schema module. Nothing is emitted, so nothing can go stale.
2. One way to do each thing. No second query style, no lazy loading, no `db push`. Fewer idioms give an agent fewer wrong patterns to copy.
3. Explicit over implicit. Relation loads are named. Writes name their columns. `update` and `delete` name their `where`.
4. Fail at the earliest gate. Types first, then `kerflet check`, then migration preconditions, then the runtime boundary.
5. Diagnostics an agent can act on. Every failure has a stable code, a one-line message, detail lines, a fix command, and a docs link.
6. The migration history is the database. Diffs and drift checks replay the real migration files in a disposable SQLite or PostgreSQL schema and read the schema back. There are no snapshot files to drift.
7. Zero runtime dependencies for SQLite. The package uses Node built-ins only; PostgreSQL apps install `pg` themselves; Kerflet loads it lazily.

## Runtime

| Item | v0.1 requirement |
| --- | --- |
| Node.js | 22.18 or newer on the 22 line, or 24 or newer |
| Modules | ESM only |
| TypeScript | 5.8 or newer, `erasableSyntaxOnly` on, `.ts` import extensions, `rewriteRelativeImportExtensions` for builds |
| SQLite | `node:sqlite` (`DatabaseSync`), synchronous driver, no native module |
| PostgreSQL | `pg` installed by the app, async driver, loaded only when `dialect: "postgres"` |
| Runtime dependencies | none (PostgreSQL apps install `pg` themselves) |

Node 22.18 runs erasable TypeScript without a loader, and `node:sqlite` ships in the binary. The CLI imports `kerflet.config.ts` and `schema.ts` directly. Schema and config files use erasable syntax only.

## Module map

```
packages/kerflet/src/
  schema/      model, builders, parse, defineSchema     export ./schema
  config/      defineConfig, config parse                export ./config
  codec/       column kinds, encode, validate, decode, row parse
  query/       query plan types, where compiler, SQL compile for both dialects
  client/      createClient, per-client queue, transaction context, raw sql
  driver.ts    Dialect, Driver contract (sync or Promise results), placeholder helpers
  sqlite/      synchronous driver over node:sqlite, introspection
  postgres/    lazy pg driver, PostgreSQL introspection
  migrate/     diff, emit, checksum, ledger, apply, status
  check/       runCheck: schema, replay, drift, live database, pending
  cli/         argument parsing, config load, commands, output, exit codes
  lint/        ESLint flat preset                               export ./lint
  errors.ts    KRF codes, KerfletError, docs URLs
  index.ts     public runtime exports                           export .
```

Dependency rule: `schema`, `codec`, `query`, and the diff and emit functions in `migrate/` are pure functions over data. Only `sqlite/driver.ts` imports `node:sqlite`; only `postgres/driver.ts` imports `pg`, dynamically. File reads and writes live in `migrate/` for migration files and the ledger, in `check/` for replaying files through `migrate/`, and in `cli/` for config and output. A module never imports from `cli/`.

## Core data model

### Schema model

```ts
type SchemaModel = {
	readonly tables: ReadonlyMap<string, TableModel>;
};

type TableModel = {
	readonly name: string;
	readonly columns: readonly ColumnModel[];
	readonly primaryKey: 'id';
	readonly indexes: readonly IndexModel[];
	readonly foreignKeys: readonly ForeignKeyModel[];
};

type ColumnKind =
	| 'text' | 'integer' | 'real' | 'boolean'
	| 'timestamp' | 'uuid' | 'json' | 'enum';

type ColumnModel = {
	readonly name: string;
	readonly kind: ColumnKind;
	readonly nullable: boolean;
	readonly hasDefault: boolean;
	readonly defaultValue?: unknown; // present when the default is a static value
	readonly enumValues?: readonly string[];  // enum only
	readonly unique: boolean;
	readonly parser?: (raw: unknown) => unknown; // json only
};

type ForeignKeyModel = {
	readonly column: string;
	readonly table: string;
	readonly onDelete: 'cascade' | 'restrict' | 'set null';
	readonly relation: string;  // forward name on this table
	readonly inverse: string;   // name on the target table
};

type IndexModel = {
	readonly name: string;
	readonly columns: readonly string[];
	readonly unique: boolean;
};
```

The schema parser builds this model from the builders and raises `KRF1xxx` for every rule it breaks. The model is the only input to the SQL compiler, the type helpers, the diff, and the introspection comparison. Functions such as `parser` stay in memory only.

### Column kinds

| Kind | TypeScript value | SQLite declared type | Stored as |
| --- | --- | --- | --- |
| text | `string` | `KERFLET_TEXT` | UTF-8 text |
| integer | `number` | `KERFLET_INT` | 64-bit integer, safe integers only |
| real | `number` | `KERFLET_REAL` | finite float |
| boolean | `boolean` | `KERFLET_INT_BOOL` | `0` or `1` |
| timestamp | `Date` | `KERFLET_INT_TIME` | UTC milliseconds since epoch |
| uuid | `string` | `KERFLET_TEXT_UUID` | canonical lowercase UUID |
| enum | union of literals | `KERFLET_TEXT_ENUM` | one of the declared strings |
| json | parser return type | `KERFLET_TEXT_JSON` | JSON text, validated by the parser |

The `KERFLET_*` type names are valid SQLite type names with the affinity each kind needs: `TEXT` affinity for text kinds, `INT` affinity for integer kinds, `REAL` affinity for reals. Reading them back through `PRAGMA table_info` returns the kind exactly, so a kind change such as `text()` to `enumOf(...)` shows up as drift.

Rule: Kerflet owns the schema of the database file it points at. Tables written by other tools show up as extra tables in drift reports. Point Kerflet at its own database or make the other tool write through migrations.

Defaults are evaluated by the client on insert. `defaultNow()` resolves to `Date.now()` at insert time and leaves `defaultValue` empty, so the schema diff never compares defaults. A static default is stored in `defaultValue`. When the planner adds a NOT NULL column to an existing table, it emits the SQL `DEFAULT` clause from `defaultValue` and raises `KRF3008` when it is absent.

### Query plan and conditions

```ts
type QueryPlan =
	| { kind: 'select'; table: string; columns: readonly string[]; where?: Condition; orderBy: readonly OrderTerm[]; limit?: number; offset?: number }
	| { kind: 'insert'; table: string; values: Readonly<Record<string, unknown>> }
	| { kind: 'insertMany'; table: string; rows: readonly Readonly<Record<string, unknown>>[] }
	| { kind: 'update'; table: string; set: Readonly<Record<string, unknown>>; where: Condition }
	| { kind: 'delete'; table: string; where: Condition };

type Condition =
	| { op: 'cmp'; column: string; operator: '=' | '!=' | '<' | '<=' | '>' | '>=' | 'like'; value: unknown }
	| { op: 'in'; column: string; values: readonly unknown[]; negate: boolean }
	| { op: 'null'; column: string; equals: boolean }
	| { op: 'and'; terms: readonly Condition[] }
	| { op: 'or'; terms: readonly Condition[] };

type OrderTerm = { column: string; direction: 'asc' | 'desc' };
```

`compileSqlite(plan, model)` returns `{ sql, params }`. Every identifier comes from the schema model after the identifier check, and is quoted. Every value becomes a `?` parameter. A value never appears in the SQL text.

Runtime guards in the compiler: `update` and `delete` with no condition throw `KRF4001`, and `update` with an empty `set` throws `KRF4006`. `where` with no key and no `or` also throws `KRF4001`.

### Relations

Relations come from foreign keys on `id` columns.

- Forward relation: on the table that holds the foreign key. The name is the column name without the `Id` or `_id` suffix, or the column name when it has no suffix. The value is the target row or `null` when the key is null.
- Inverse relation: on the target table. The name is the source table name by default.
- Both names can be overridden with `relation` and `inverse` in `.references()`.

`with` loads up to two relation levels. For each requested relation the client runs one extra query with `WHERE key IN (?, ...)` (`$1, ...` on PostgreSQL), where the keys are the distinct ids from the parent rows. Each relation at each level costs one query, never one per row. A third level is a compile error and throws `KRF4002` at runtime.

## Type-level contract

Types are derived from the schema module through `defineSchema`. The exported helpers are `InferSelect<Table>`, `InferInsert<Table>`, `TableId<Table>`, `Client<Schema>`, and the builders under `kerflet/schema`.

| Rule | Compile-time result |
| --- | --- |
| Select row | Every column with its TypeScript value. Nullable column adds `\| null`. Timestamp is `Date`. Json is the parser return type. |
| Insert object | Required keys are columns with no default, no auto id, and not nullable. Keys that are not columns are errors. |
| Id columns | Row values carry a brand, `UserId` or `PostId`. Where and insert inputs accept the brand or the plain `number` or `string`, so literals work and derived values stay checked. Passing a `PostId` where a `UserId` belongs is an error. |
| `where` | At least one key among the filterable columns and `or`. `{}` is an error. Nullable columns accept `null` for `IS NULL`. |
| Filter operators | text: value, `in`, `notIn`, `like`. integer and real: value, `in`, `notIn`, `gt`, `gte`, `lt`, `lte`. timestamp: the same operators with `Date`. boolean: value, `in`, `notIn`. enum: declared literals, `in`, `notIn`. json columns are not filterable. |
| `orderBy` | Array of `{ column: 'asc' \| 'desc' }`. Paged queries need it. |
| Paging | `limit` or `offset` present requires `orderBy`. `offset` requires `limit`. `limit` is an integer of 1 or more. |
| `with` | Keys are relation names of that table; nesting loads up to two relation levels and a third is `KRF4002`. Forward relation is `Target \| null` when the key column is nullable. Inverse relation is `Target[]`. |
| `update` `data` | At least one writable column. `id` is not writable. |
| `select` | Keys are table columns set to `true`, or relation names set to `true` for the full target row or `{ select: { ... } }` for a projected target row. Relation trees stop at two levels. Results are `Pick` columns plus selected relation values; hidden join keys never appear in results or types. `findMany` returns an array; `findOne` returns one row or null. Unknown columns/relations, empty objects, non-`true` column values, invalid relation values, a third relation level and `select` with `with` are errors. `select: undefined` counts as absent. |
| `groupBy` | `by` is a non-empty array of distinct non-json table columns. `aggregates` is a non-empty object of unique names that cannot collide with `by`; each value is `{ count: true }`, `{ sum: numeric column }` or `{ avg: numeric column }`. `having` maps aggregate names to numeric predicates `eq`, `gt`, `gte`, `lt` or `lte`; `orderBy` accepts group keys and aggregate names with `asc` or `desc`; `limit`/`offset` follow the existing paging rules. Returns `Pick<InferSelect<Table>, by keys> & named aggregate values` rows with count as `number` and sum/avg as `number \| null`. Explicit null ordering is `NULLS LAST` for asc and `NULLS FIRST` for desc. Empty keys, aggregates, having or predicates, unknown keys/aggregates, group keys in `having`, non-numeric sum/avg columns, invalid predicates/directions, extra keys and collisions are errors. |

Proof lives in `tests/types/`. Each rule has a positive fixture and a `@ts-expect-error` fixture. The acceptance script removes each marker one at a time and requires `tsc` to fail.

## Schema DSL

```ts
// src/db/schema.ts
import { defineSchema, table, id, text, integer, boolean, timestamp, json, enumOf, index } from '@mq-dev/kerflet/schema';

const parsePostMeta = (raw: unknown): PostMeta => {
	if (typeof raw !== 'object' || raw === null) throw new Error('post meta must be an object');
	return raw as PostMeta;
};

export const users = table('users', {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	role: enumOf('admin', 'member').default('member'),
	createdAt: timestamp().defaultNow(),
});

export const posts = table('posts', {
	id: id.uuid(),
	authorId: integer().references('users', { onDelete: 'cascade' }),
	title: text(),
	published: boolean().default(false),
	meta: json(parsePostMeta).nullable(),
	createdAt: timestamp().defaultNow(),
}, [index('posts_author_created_idx', ['authorId', 'createdAt'])]);

export default defineSchema({ users, posts });
```

Rules:

- Every table has exactly one primary key column named `id`, built with `id.integer()` or `id.uuid()`.
- Every other column is built with `text()`, `integer()`, `real()`, `boolean()`, `timestamp()`, `json(parser)`, or `enumOf(...values)`.
- A column is NOT NULL unless `.nullable()` is present.
- `.default(value)`, `.defaultNow()`, and auto ids make the insert key optional. `.defaultNow()` exists on `timestamp()` only.
- `.unique()` creates a unique index named `<table>_<column>_key`.
- `.references(table, options)` is valid on `integer()` when the target id is `id.integer()`, and on `text()` when the target id is `id.uuid()`. `onDelete` defaults to `restrict`. `relation` and `inverse` default as described under Relations.
- `index(name, columns)` takes columns of the same table. Table names are unique case-insensitively (`KRF1001`). Index names, including generated `<table>_<column>_key` names, are unique case-insensitively across the schema and share SQLite's namespace with table names (`KRF1010`).
- `defineSchema({ ... })` keys must equal the table names (`KRF1009`).
- Table and column names match `[a-z_][a-zA-Z0-9_]*`.

## Client API

```ts
import { createClient } from '@mq-dev/kerflet';
import schema from './db/schema.ts';

const db = createClient({ schema, database: process.env.DATABASE_PATH ?? './data/app.db' });
```

| Call | Returns |
| --- | --- |
| `db.users.findMany({ where?, orderBy?, limit?, offset?, select?, with? })` | `Promise<User[]>`, or `Promise<Pick<User, selected keys>[]>` with selected relation values when `select` is present |
| `db.users.findOne({ where, orderBy?, select?, with? })` | `Promise<User \| null>`, or `Promise<Pick<User, selected keys> \| null>` with selected relation values when `select` is present |
| `db.users.insert({ email, name })` | `Promise<User>` |
| `db.users.insertMany([...])` | `Promise<User[]>`, one statement in one transaction |
| `db.users.update({ where, data })` | `Promise<User[]>`, the updated rows |
| `db.users.delete({ where })` | `Promise<User[]>`, the deleted rows |
| `db.users.count({ where? })` | `Promise<number>`, all rows when `where` is omitted |
| `db.posts.sum({ column, where? })` | `Promise<number \| null>`, numeric `integer` or `real` column, null when no rows match or every value is null |
| `db.posts.avg({ column, where? })` | `Promise<number \| null>`, numeric `integer` or `real` column, null when no rows match or every value is null |
| `db.posts.groupBy({ by, aggregates, where?, having?, orderBy?, limit?, offset? })` | `Promise<Array<Pick<Row, by columns> & named aggregate values>>`, count is `number`, sum and avg are `number \| null`; row order follows `orderBy` with explicit null placement, otherwise unspecified |
| `db.transaction(async (tx) => result)` | `Promise<typeof result>` |
| `tx.transaction(async (inner) => result)` | `Promise<typeof result>`, a SQL `SAVEPOINT` inside the open transaction |
| `db.sql\`...\`.all()` / `.get()` / `.run()` | `Promise<unknown[]>`, `Promise<unknown>`, `Promise<{ changes: number }>` |
| `db.close()` | `Promise<void>` |

`tx` has the same table and `sql` methods as `db`.

`select` narrows table columns and can include relation trees on `findMany` and `findOne`. Column keys are set to `true`; relation keys are `true` for the full target row or `{ select: { ... } }` for a projected target row, with at most two relation levels. `{}`, unknown columns or relations, `false` or invalid relation values, empty relation selections, a third relation level and combining `select` with `with` are compile errors and `KRF4005`/`KRF4002` runtime errors; `select: undefined` counts as absent. `where`, `orderBy`, `limit` and `offset` still operate on every table column. The SQL selects requested columns plus hidden join keys, which never appear in result rows or types. The base query fetches one query per relation level, so one relation uses two queries and a two-level tree uses three. Selected rows use the same column codecs as full rows; an invalid stored selected value throws `KRF4004` with table, column, expected and received, plus the row id only when `id` was selected.

`groupBy` groups rows by one or more non-json table columns named in `by` and computes named `count`, `sum` and `avg` aggregates. `by` is a non-empty array of distinct table column names; nullable keys include a null group. `aggregates` is a non-empty map whose names cannot collide with `by`; each value is exactly `{ count: true }`, `{ sum: "column" }` or `{ avg: "column" }` on integer or real columns. `where` filters rows before grouping with the existing where grammar. `having` is a non-empty map keyed by aggregate names; each predicate has one or more finite numeric `eq`, `gt`, `gte`, `lt` or `lte` comparisons, compiled with repeated aggregate expressions rather than SQL aliases. `orderBy` is an array of single-key `{ groupKey | aggregateName: "asc" | "desc" }` terms; ascending uses `NULLS LAST` and descending uses `NULLS FIRST` on both dialects. `limit` and `offset` follow the existing paging rules. Result rows contain only the group keys and named aggregates; count counts every row in the group; sum and avg ignore nulls and return null when every value in the group is null. PostgreSQL results convert count, sum and avg values to numbers or null. Invalid arguments, keys, aggregates, predicates, order terms or paging throw `KRF4005`. `groupBy` still does not accept `with`, `select` or distinct.

Transactions:

- One client keeps one queue. Operations wait in arrival order, and `transaction()` holds the queue until its callback settles.
- The callback runs inside an async context. Calling the same `db` inside the callback throws `KRF4008`, because the call would wait on the open transaction. Call `tx` instead.
- Inside a callback, `tx.transaction(async (inner) => result)` opens a SQL `SAVEPOINT` with a unique name. On resolve it releases the savepoint. On throw it rolls back to the savepoint, releases it, and rethrows the original error, so the outer transaction can catch and continue. Nesting works to any depth.
- Calling `db.transaction` inside a transaction callback still throws `KRF4003`.
- A nested `tx` handle throws `KRF4008` after its nested transaction ends.
- `BEGIN IMMEDIATE` opens the transaction. Commit on resolve, `ROLLBACK` on throw, and the error propagates.

Errors: every rejection from the client is a `KerfletError` with `code`, `message`, `detail`, `hint`, `docs`, and `cause` for driver errors. SQLite rejections carry `KRF4007` and the constraint name in `detail`. The full table lives in [errors.md](errors.md).

## CLI

Config file at the project root:

```ts
// kerflet.config.ts
import { defineConfig } from '@mq-dev/kerflet/config';

export default defineConfig({
	schema: './src/db/schema.ts',
	database: './data/app.db',
	migrations: './migrations',
});
```

All three fields are optional paths with those defaults. A path is resolved from the config file directory. The config file passed with `--config` and all three resolved paths must stay inside the current working directory; a path that escapes it fails with `KRF5002` before the file is read or listed.

| Command | Flags | Purpose |
| --- | --- | --- |
| `kerflet check` | `--json`, `--config <path>`, `--offline` | Run the full gate |
| `kerflet migrate create` | `--name <slug>`, `--json`, `--config <path>` | Diff schema against replayed migrations and write `NNNN_slug.sql` |
| `kerflet migrate apply` | `--json`, `--config <path>` | Apply pending migrations in one transaction |
| `kerflet migrate status` | `--json`, `--config <path>` | List applied, pending, and unknown migrations |
| `kerflet doctor` | `--json`, `--config <path>` | Print resolved config, Node version, database file state |

`migrate create --name` must match `[a-z0-9][a-z0-9_-]*` in 1 to 64 characters; anything else is a usage error (exit 2).

Exit codes:

| Code | Meaning |
| --- | --- |
| 0 | Success, no error findings |
| 1 | At least one error finding with an `KRF` code |
| 2 | Bad usage: unknown command, unknown flag, missing required flag |
| 70 | Unexpected exception with no `KRF` code |

`--json` prints one JSON document on stdout and nothing else. Human output goes to stdout with `error`, `warn`, or `ok` prefixes.

JSON envelope:

```json
{
	"ok": true,
	"command": "check",
	"findings": [],
	"info": {
		"schemaTables": 2,
		"migrationFiles": 4,
		"replayed": true,
		"databaseChecked": true,
		"pending": 0
	}
}
```

`info` keys per command: `check` as above, `migrate create` `{ "file": "migrations/0005_add-users-bio.sql", "operations": 1 }`, `migrate apply` `{ "applied": ["0004_add-users-bio"], "totalApplied": 4 }`, `migrate status` `{ "applied": [], "pending": [], "unknown": [] }`, `doctor` `{ "node": "v22.18.0", "nodeOk": true, "configPath": "", "schemaPath": "", "databasePath": "", "databaseExists": false }`.

Human output:

```
error  KRF3006  database differs from schema
  src/db/schema.ts:12
  missing column   users.bio  (text, nullable)
  fix: kerflet migrate create --name add-users-bio
  docs: https://github.com/marco-quintella/kerflet/blob/main/docs/errors.md#krf3006
```

### What `check` runs, in order

1. Load config, then import the schema module, then parse the schema (`KRF5xxx`, `KRF1xxx`).
2. List `migrations/*.sql`. Require numbers 0001 to N with no gaps or repeats (`KRF3001`).
3. Replay every file in order inside one transaction in an in-memory SQLite database, or for PostgreSQL in a scratch schema created in one rolled-back transaction (`KRF3009`). With PostgreSQL and `--offline`, skip replay and live checks.
4. Introspect the replayed database and diff it against the schema model (`KRF3006`).
5. Unless `--offline`: for SQLite, if the configured database file exists, open it; for PostgreSQL, connect to the URL. Read `_kerflet_migrations` and report edited files (`KRF3002`), unknown versions (`KRF3003`), pending files (`KRF3004`), and a live schema diff (`KRF3006`). A missing SQLite database file is not a finding; the replay in step 4 already covers the schema.
6. Return findings and info. Exit 1 when any finding is an error.

### Migration files

- Name: `NNNN_slug.sql`, `NNNN` from `0001`, `slug` in `[a-z0-9][a-z0-9_-]*` in 1 to 64 characters.
- Content: plain SQL for the configured dialect in UTF-8 with LF line endings. No down section.
- Checksum: SHA-256 of the file bytes after CRLF to LF normalization.
- Ledger table: `_kerflet_migrations(version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)` (BIGINT version on PostgreSQL). `applied_at` is an ISO-8601 UTC string.

`migrate create`:

1. Replay the existing files in an in-memory SQLite database or a PostgreSQL scratch schema (no files needs no connection) and introspect it.
2. Diff the result against the schema model.
3. Supported automatic changes: create table, add column, create index, drop index. A NOT NULL column without a static default on a table with rows raises `KRF3008`.
4. Any drop table, drop column, kind change, nullability tightening, or foreign key change raises `KRF3005` and writes nothing. A human writes that file.
5. No difference raises `KRF3007`.
6. Write one file with deterministic bytes: operations sorted by table and column, uppercase SQL keywords, two-space indentation, trailing semicolons, no timestamps.

`migrate apply`:

1. Validate the ledger against the files (`KRF3001`, `KRF3002`, `KRF3003`).
2. Run preconditions for each pending file (`KRF3008`).
3. Open one transaction with `BEGIN IMMEDIATE` on SQLite or `BEGIN` on PostgreSQL, execute each pending file in order, insert its ledger row, then commit. Any error rolls back everything and reports `KRF3009` with the file name and the database message.

## Determinism

- Identical schema and migration history produce identical migration bytes. The emitter sorts every list.
- No generated files, snapshots, or timestamps in output files.
- Checksums normalize line endings only.
- JSON output keeps a fixed key order so snapshot tests and agents can diff it.

## Deliberately absent

| Feature | Status | Reason |
| --- | --- | --- |
| Code generation or generated clients | Never | Nothing to regenerate, nothing to go stale. `tsc` reads the schema module. |
| Lazy relations | Never | Lazy loading causes N+1 queries. `with` is explicit and batched. |
| `db push` or auto-sync | Never | Schema changes go through a reviewed migration file. |
| Destructive SQL generation | Never | A human writes drops and alters. Kerflet verifies the result. |
| Down migrations | No | Roll forward with a new migration. |
| Upsert | Later | Adds a second write path. Deferred until a reproducible atomic create-or-update failure needs it. |
| Nested `with` beyond two levels | Later | Loads up to two relation levels; a third level is rejected. |
| Nested transactions and savepoints | Shipped | `tx.transaction` uses a SQL `SAVEPOINT`; calling `db.transaction` inside a callback stays `KRF4003`. |
| Natural and composite primary keys | Later | One `id` column per table keeps ids, relations, and types simple. |
| `select` narrowing and relation trees | Shipped in v0.4 | Table-column projection and nested relation trees up to two levels on `findMany` and `findOne`; hidden join keys stay out of results and types; `select` cannot combine with `with`. |
| `groupBy` ordering, paging and `having` | Shipped in v0.4 | Typed `having`, `orderBy` over keys/aggregates, `limit`/`offset`, and explicit null ordering. `groupBy` `select`, `with` and distinct remain later. |
| Postgres driver | Shipped in v0.2 | App-installed `pg`, same typed surface, migrations, introspection, check and CLI. |
| `kerflet init` scaffolding | Shipped in v0.2 | Creates config, schema, first migration and validates for SQLite or PostgreSQL. |
| Agent evaluation harness | v0.2 | Task runner and report live in `bench/agent-eval`. |

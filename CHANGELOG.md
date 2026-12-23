# Changelog

## 0.4.0 (2026-12-23)

Query expressiveness.

### Added

- Nested `select` relation trees on `findMany` and `findOne`. A relation value is `true` for the full target row or `{ select: { ... } }` for a projected target row, up to two relation levels. Hidden join keys are fetched internally and never appear in result rows or types; partial rows use the existing codecs and report `KRF4004` with the selected columns. One relation adds one query, and a two-level tree uses three queries total.
- `groupBy` modifiers: typed `having` predicates by aggregate name (`eq`, `gt`, `gte`, `lt`, `lte`), `orderBy` over group keys and aggregate names, and `limit`/`offset` with the existing paging rules. `HAVING` compiles with repeated aggregate expressions, never aliases, so SQLite and PostgreSQL agree.
- Explicit group ordering null placement: ascending uses `NULLS LAST`, descending uses `NULLS FIRST`, on both dialects.

### Fixed

- Nested `with` loading inverse then forward relations (for example `users -> posts -> author`) no longer drops the inner relation. The forward loader now uses the source table for FK lookup and encoding.
- `KRF4002` relation-depth detail and hint no longer claim the limit belongs to v0.2.

### Compatibility

Additive release. `select` still rejects combination with `with`; `groupBy` still rejects `select`, `with` and distinct. Upsert and relation depth beyond two levels remain out of scope.

## 0.3.1 (2026-12-22)

Package identity and npm publication fix.

### Changed

- Package name is `@mq-dev/kerflet`. The unscoped name `kerflet` was rejected by npm as too similar to `leaflet`; the CLI binary remains `kerflet`, and imports/docs now use `@mq-dev/kerflet` and its subpaths.
- Examples, test fixtures, scaffolding templates, package README and release checks use the scoped package name.

## 0.3.0 (2026-12-22)

Query and transaction completion.

### Added

- Table aggregates: `count({ where? })`, `sum({ column, where? })` and
  `avg({ column, where? })`. `sum` and `avg` accept only `integer` and `real`
  columns and return `null` when no rows match or every value is null.
- Nested savepoints through `tx.transaction`. A nested transaction opens a SQL
  `SAVEPOINT`, releases it on success, and rolls back to it on throw before
  rethrowing. Top-level `db.transaction` inside a callback still raises
  `KRF4003`; calling the outer `db` inside a callback still raises `KRF4008`.
- `select: { column: true }` on `findMany` and `findOne`. Results are typed
  `Pick` rows with only the selected table columns. `select` cannot combine
  with `with`; empty or invalid selections raise `KRF4005`. A partial row
  parser applies the same column codecs and reports `KRF4004` with the row id
  only when `id` was selected.
- `groupBy({ by, aggregates, where? })` with named `count`, `sum` and `avg`
  aggregates, non-json group keys, preserved null groups, empty result `[]`,
  and PostgreSQL numeric conversion. `orderBy`, `limit`, `offset`, `having`,
  `with`, `select` and distinct remain deferred.

### Changed

- The TLA+ client model now covers nested savepoints up to depth 2, including
  savepoint rollback and `SpOnlyInTx`, with the formal coverage record synced
  to the release code.
- The published package includes a package README, LICENSE, repository,
  homepage, bugs and keywords metadata.
- Release acceptance adds `verify-v0.3.ts`, covering version and docs labels,
  package contents and runtime behavior for the new APIs.

### Known limits

- Upsert, `select` with relations, `groupBy` ordering/paging/`having`,
  natural/composite primary keys and nested `with` beyond two levels are not
  in 0.3.
- The TLA+ model bounds savepoint depth at 2; the implementation allows deeper
  nesting.
- npm publication is an explicit operator decision and is not part of the 0.3
  tag.

## 0.2.0 (2026-12-22)

Pre-0.3 baseline, implemented before this changelog was maintained and not
separately tagged.

### Added

- PostgreSQL dialect through app-installed `pg`, with the same typed client,
  migrations, introspection, `kerflet check` and CLI.
- Nested `with` up to two relation levels.
- `kerflet init` scaffolding for SQLite and PostgreSQL.
- Agent evaluation harness under `bench/agent-eval`, hardened task fixtures,
  integrity checks and deterministic self-check.

## 0.1.0 (2026-12-22)

First release baseline. SQLite only, through built-in `node:sqlite`, zero runtime
dependencies, ESM, Node 22.18+ on the 22 line or 24+.

### Added

- Schema DSL (`kerflet/schema`): `defineSchema`, `table`, `id.integer`,
  `id.uuid`, `text`, `integer`, `real`, `boolean`, `timestamp`, `json(parser)`,
  `enumOf`, `index`, modifiers `.nullable()`, `.default()`, `.defaultNow()`,
  `.unique()`, `.references()`. Schema errors `KRF1001` to `KRF1010`.
- Derived types with no generate step: `InferSelect`, `InferInsert`, `TableId`,
  `Client`, `QueryClient`, `RawQuery`, branded ids, at-least-one `where`,
  paging rules, non-filterable JSON columns, one-level `with`.
- Client (`kerflet`): `createClient`, `findMany`, `findOne`, `insert`,
  `insertMany`, `update`, `delete`, `transaction` with a per-client queue and
  async-context re-entry detection, `sql` tagged template, `close`.
- Codecs and boundary validation: rows parsed on read (`KRF4004`), writes
  validated (`KRF4005`), constraint failures wrapped (`KRF4007`), boolean and
  timestamp round trips, JSON parsers.
- Migrations: planner with introspection and deterministic emitter, ledger
  `_kerflet_migrations` with SHA-256 checksums, `migrate create`, `migrate
  apply`, `migrate status`, numbering checks, preconditions, no destructive SQL
  (`KRF3001` to `KRF3010`).
- `kerflet check` gate covering schema errors, numbering, replay drift, live
  database drift, pending migrations, `--offline` and `--json`.
- CLI with five commands, config via `kerflet/config`, JSON envelope,
  human output, exit codes 0, 1, 2, 70, `KRF5001` to `KRF5005`.
- Agent kit: `docs/llms.txt` kept in sync by test, ESLint preset
  (`kerflet/lint`), error catalog with hints and anchors.
- Example `examples/todo-sqlite` with four migrations and a script.
- Verification: 38 failure-mode tests named `F01` to `F38`, type fixtures with
  per-marker removal guard, TLA+ model of queue and transaction invariants,
  Lean 4 proofs for identifier, guard, and codec rules with conformance
  vectors, project skills `.cursor/skills/verify-kerflet` and
  `.cursor/skills/verify-kerflet-formal`.

### Known limits at 0.1

- SQLite only. No Postgres driver.
- One relation level in `with`; nested `with` is a compile error and `KRF4002`.
- No upsert, savepoints, down migrations, composite ids, or `kerflet init`.
- The README quickstart was exercised from the packed tarball on this machine
  (Node 26.7). CI covers Node 22.18 and 24 on Linux.

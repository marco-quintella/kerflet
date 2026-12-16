# Changelog

## 0.1.0 (unreleased, branch feat/v0.1)

First release. SQLite only, through built-in `node:sqlite`, zero runtime
dependencies, ESM, Node 22.18 or newer.

### Added

- Schema DSL (`kerflet/schema`): `defineSchema`, `table`, `id.integer`,
  `id.uuid`, `text`, `integer`, `real`, `boolean`, `timestamp`, `json(parser)`,
  `enumOf`, `index`, modifiers `.nullable()`, `.default()`, `.defaultNow()`,
  `.unique()`, `.references()`. Schema errors `KRF1001` to `KRF1008`.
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
  (`KRF3001` to `KRF3009`).
- `kerflet check` gate covering schema errors, numbering, replay drift, live
  database drift, pending migrations, `--offline` and `--json`.
- CLI with five commands, config via `kerflet/config`, JSON envelope,
  human output, exit codes 0, 1, 2, 70, `KRF5001` to `KRF5004`.
- Agent kit: `docs/llms.txt` kept in sync by test, ESLint preset
  (`kerflet/lint`), error catalog with hints and anchors.
- Example `examples/todo-sqlite` with four migrations and a script.
- Verification: 38 failure-mode tests named `F01` to `F38`, type fixtures with
  per-marker removal guard, TLA+ model of queue and transaction invariants,
  Lean 4 proofs for identifier, guard, and codec rules with conformance
  vectors, project skills `.cursor/skills/verify-kerflet` and
  `.cursor/skills/verify-kerflet-formal`.

### Known limits

- SQLite only. No Postgres driver.
- One relation level in `with`; nested `with` is a compile error and `KRF4002`.
- No upsert, savepoints, down migrations, composite ids, or `kerflet init`.
- The README quickstart was exercised from the packed tarball on this machine
  (Node 26.7). CI covers Node 22.18 and 24 on Linux.

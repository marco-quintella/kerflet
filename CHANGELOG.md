# Changelog

## 0.1.0 (unreleased, branch feat/v0.1)

First release. SQLite only, through built-in `node:sqlite`, zero runtime
dependencies, ESM, Node 22.18 or newer.

### Added

- Schema DSL (`mortise-orm/schema`): `defineSchema`, `table`, `id.integer`,
  `id.uuid`, `text`, `integer`, `real`, `boolean`, `timestamp`, `json(parser)`,
  `enumOf`, `index`, modifiers `.nullable()`, `.default()`, `.defaultNow()`,
  `.unique()`, `.references()`. Schema errors `MTS1001` to `MTS1008`.
- Derived types with no generate step: `InferSelect`, `InferInsert`, `TableId`,
  `Client`, `QueryClient`, `RawQuery`, branded ids, at-least-one `where`,
  paging rules, non-filterable JSON columns, one-level `with`.
- Client (`mortise-orm`): `createClient`, `findMany`, `findOne`, `insert`,
  `insertMany`, `update`, `delete`, `transaction` with a per-client queue and
  async-context re-entry detection, `sql` tagged template, `close`.
- Codecs and boundary validation: rows parsed on read (`MTS4004`), writes
  validated (`MTS4005`), constraint failures wrapped (`MTS4007`), boolean and
  timestamp round trips, JSON parsers.
- Migrations: planner with introspection and deterministic emitter, ledger
  `_mortise_migrations` with SHA-256 checksums, `migrate create`, `migrate
  apply`, `migrate status`, numbering checks, preconditions, no destructive SQL
  (`MTS3001` to `MTS3009`).
- `mortise check` gate covering schema errors, numbering, replay drift, live
  database drift, pending migrations, `--offline` and `--json`.
- CLI with five commands, config via `mortise-orm/config`, JSON envelope,
  human output, exit codes 0, 1, 2, 70, `MTS5001` to `MTS5004`.
- Agent kit: `docs/llms.txt` kept in sync by test, ESLint preset
  (`mortise-orm/lint`), error catalog with hints and anchors.
- Example `examples/todo-sqlite` with four migrations and a script.
- Verification: 38 failure-mode tests named `F01` to `F38`, type fixtures with
  per-marker removal guard, TLA+ model of queue and transaction invariants,
  Lean 4 proofs for identifier, guard, and codec rules with conformance
  vectors, project skills `.cursor/skills/verify-mortise` and
  `.cursor/skills/verify-mortise-formal`.

### Known limits

- SQLite only. No Postgres driver.
- One relation level in `with`; nested `with` is a compile error and `MTS4002`.
- No upsert, savepoints, down migrations, composite ids, or `mortise init`.
- The README quickstart was exercised from the packed tarball on this machine
  (Node 26.7). CI covers Node 22.18 and 24 on Linux.

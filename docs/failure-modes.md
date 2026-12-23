# Failure modes

AI agents write code that compiles and looks right. Around a database, the common mistakes are quiet: a column that does not exist, a `where` clause that went missing, a migration that never ran. This catalog is the design contract for Kerflet. Every entry names the mistake, the gate that stops it, and the release that ships the gate.

Gates, from earliest to latest:

| Gate | When it runs | What it means |
| --- | --- | --- |
| Type | `tsc` in the editor and in CI | The compiler rejects the code |
| Check | `kerflet check` | The CLI compares real artifacts: the schema, every migration file, a replayed database, and the live database |
| Migrate | `kerflet migrate create` or `apply` | The migration tool refuses to generate risky SQL, or refuses to run on bad preconditions |
| Runtime | A query or row crosses the client boundary | The client throws a typed error with an `KRF` code |
| Lint | The shipped ESLint preset | A standard rule flags the pattern |
| Docs | `docs/llms.txt` | The guide shows the one right way; a test keeps it in sync with the exports |

There are 44 entries: 38 shipped in v0.1, 3 added in v0.2 and 3 added in v0.4. Every entry marked `v0.1` has a test whose name carries the `F` id: most live in `tests/agent-bugs/`, while the Lint and Docs entries wrap their lint fixture or docs sync check in tests carrying `F13`, `F37`, and `F38`. The v0.4 query entries F42 to F44 are covered in the client and PostgreSQL suites.

## Schema and types

| ID | What the agent does | What goes wrong | Gate | Enforced by | Version |
| --- | --- | --- | --- | --- | --- |
| F01 | Writes a row interface by hand next to the schema | Types drift after the next schema edit | Type | Row types are derived from the schema module | v0.1 |
| F02 | Reads or writes a column the table does not have | Fails after deploy | Type | TypeScript error on the derived row type | v0.1 |
| F03 | Treats a nullable column as always set | Null crash | Type | Derived type is `T \| null` | v0.1 |
| F04 | Passes one table's id where another table's id belongs | Wrong row read or changed | Type | Branded id types such as `UserId` and `PostId` on values read from rows | v0.1 |
| F05 | Inserts a row missing a required column, or with a column the table lacks | Constraint failure or a silently ignored field | Type | `InferInsert<T>` | v0.1 |
| F06 | Stores a string in an enum column | Invalid value lands in the table | Type, Runtime | Literal union in the type, `KRF4005` at write | v0.1 |
| F07 | Relies on a generated client that no one regenerated | Compile passes, runtime fails | None needed | No generate step. `tsc` reads the schema module directly | v0.1 |

## Reads

| ID | What the agent does | What goes wrong | Gate | Enforced by | Version |
| --- | --- | --- | --- | --- | --- |
| F08 | Lets rows arrive as `any`, or casts them | Invented fields and wrong null handling | Runtime | Every row is parsed at the boundary; `KRF4004` | v0.1 |
| F09 | Loads relations lazily inside a loop | N+1 queries | Design | No lazy loading. `with` adds one batched query per relation | v0.1 |
| F10 | Uses `limit` or `offset` without `orderBy` | Unstable pages, skipped or repeated rows | Type | Paged queries require `orderBy`; `offset` also requires `limit` | v0.1 |
| F11 | Loads a relation of a relation | Wrong shape or extra round trips | Type, Runtime | `with` takes up to two levels; a third level is a compile error; `KRF4002` at runtime | v0.1 |
| F12 | Builds SQL by joining strings | Injection and broken quoting | Design, Runtime | One raw entry point, the `sql` tagged template, binds every value | v0.1 |
| F13 | Forgets `await` on a query | Missing data or an unhandled rejection | Lint | `no-floating-promises` in the shipped ESLint preset | v0.1 |
| F14 | Compares a `Date` column with an ISO string or a number | Rows missed, wrong sort order | Design | Column codecs convert once. Filter values for timestamp columns are `Date` | v0.1 |

## Writes

| ID | What the agent does | What goes wrong | Gate | Enforced by | Version |
| --- | --- | --- | --- | --- | --- |
| F15 | Calls `update` or `delete` with no `where` | Whole table changed or emptied | Type, Runtime | At-least-one condition type; `KRF4001` | v0.1 |
| F16 | Sends `where: {}` through a variable or spread | Type guard bypassed | Runtime | `KRF4001` | v0.1 |
| F17 | Runs a multi-step write without a transaction | Half-updated data on throw | Runtime | `transaction()` rolls back on throw | v0.1 |
| F18 | Calls `db.transaction` inside a transaction callback | Driver error or partial commit | Runtime | `KRF4003`; use `tx.transaction` for a nested savepoint | v0.1 |
| F19 | Runs part of the work on `db` inside a `transaction()` callback | The write lands outside the unit the agent meant to make atomic | Runtime | One queue per client plus re-entry detection; `KRF4008` | v0.1 |
| F20 | Writes a value with the wrong runtime shape (bad uuid, float in integer, unknown enum value) | Corrupt row | Runtime | `KRF4005` with column and expected type | v0.1 |
| F21 | Writes or reads JSON columns without a shape | Unchecked data spreads through the app | Schema, Runtime | `json(parser)` is required; `KRF1006`; a failed parse is `KRF4004` | v0.1 |
| F22 | Calls `insert` in a loop for a batch | Slow writes, partial batches | Design | `insertMany` runs one statement in one transaction | v0.1 |
| F23 | Mixes query styles (typed API, raw SQL, a second update path) | Rules applied in one place and skipped in another | Design | One write API. Raw SQL returns `unknown`, so it cannot mix in silently | v0.1 |
| F24 | Calls `update` with an empty `data` object through a spread | Silent no-op or invalid SQL | Runtime | `KRF4006` | v0.1 |

## Migrations

| ID | What the agent does | What goes wrong | Gate | Enforced by | Version |
| --- | --- | --- | --- | --- | --- |
| F25 | Edits the schema and forgets the migration | Production lacks a column | Check | `KRF3006` from a real replay of every migration file | v0.1 |
| F26 | Edits a migration that already ran | Environments diverge | Check | Checksums in `_kerflet_migrations`; `KRF3002` | v0.1 |
| F27 | Merges two branches that both added `0004_...`, or leaves a number gap | Ambiguous order | Check | `KRF3001` | v0.1 |
| F28 | Points at a database with an applied migration the repo lacks | Repo and database disagree | Check | `KRF3003` | v0.1 |
| F29 | Expects the tool to generate a drop, type change, or nullability tightening | Unreviewed data loss | Migrate | `migrate create` never emits those changes; `KRF3005` names the hand-written path | v0.1 |
| F30 | Renames a column and expects the data to move | A rename looks like drop plus add | Migrate | Renames are never inferred; `KRF3005`; the human writes `ALTER TABLE ... RENAME COLUMN` | v0.1 |
| F31 | Ships a migration that fails halfway | Partial schema | Runtime | All pending files run in one transaction; `KRF3009` | v0.1 |
| F32 | Adds a NOT NULL column with no default to a table with rows | Deploy fails on real data | Migrate | Precondition runs before the SQL; `KRF3008` | v0.1 |
| F33 | Deploys while migrations are pending | New code against an old schema | Check | `KRF3004` | v0.1 |
| F34 | Edits the database by hand with the `sqlite3` CLI | Schema drifts from the repo | Check | `kerflet check` compares the live database when its file exists; `KRF3006` | v0.1 |

## Runtime data and agent workflow

| ID | What the agent does | What goes wrong | Gate | Enforced by | Version |
| --- | --- | --- | --- | --- | --- |
| F35 | Reads a legacy or hand-edited row that breaks the declared type | Wrong value flows through the app | Runtime | `KRF4004` with table, column, and row id | v0.1 |
| F36 | Points at a missing database path or a broken env var | Cryptic driver error | Runtime, Config | `KRF5003`; `kerflet doctor` prints the resolved config | v0.1 |
| F37 | Invents an API remembered from another ORM | Wasted edit loops | Docs, Type | Small documented surface; `docs/llms.txt` lists every call; TypeScript lists the real members | v0.1 |
| F38 | Silences a type failure with `any` or `@ts-expect-error` | The guardrail is off | Lint | `no-explicit-any` and `ban-ts-comment` in the shipped ESLint preset | v0.1 |

## PostgreSQL dialect

| ID | What the agent does | What goes wrong | Gate | Enforced by | Version |
| --- | --- | --- | --- | --- | --- |
| F39 | Migrates tables whose foreign keys point at a table later in alphabetical order | PostgreSQL rejects the migration | Migrate | Emitter orders `CREATE TABLE` by foreign key dependencies; tested against a real database | v0.2 |
| F40 | Sends `id: null` to a PostgreSQL identity column | Identity inserts NULL instead of generating an id | Runtime | Integer ids are omitted on insert so the identity default fills them | v0.2 |
| F41 | Writes `?` placeholders in raw SQL for PostgreSQL | Syntax error or wrong bind order | Runtime | The `sql` template emits `$1..$n` for PostgreSQL and `?` for SQLite | v0.2 |

## Query expressiveness

| ID | What the agent does | What goes wrong | Gate | Enforced by | Version |
| --- | --- | --- | --- | --- | --- |
| F42 | Nests `with` from an inverse relation back into a forward relation, such as `users -> posts -> author` | The inner relation disappears silently and the query returns fewer fields | Runtime | Forward relation loading uses the source table for FK lookup and encoding; regression covered on SQLite and PostgreSQL | v0.4 |
| F43 | Projects a relation with `select` and relies on the result shape or query count | Hidden join keys leak into rows or types, an unselected `id` is required, or relations turn into N+1 queries | Type, Runtime | Relation tree plans fetch hidden keys internally, parse only selected columns with `KRF4004` on bad data, and use one query per relation level; type fixtures cover the shape | v0.4 |
| F44 | Uses a SQL alias in `HAVING` or relies on the database's default null ordering in `groupBy` | SQLite accepts the alias while PostgreSQL rejects it, and null groups sort differently across dialects | Type, Runtime | `having` compiles with repeated aggregate expressions, null ordering is explicit `NULLS LAST`/`NULLS FIRST`, and invalid inputs throw `KRF4005` | v0.4 |

## Adding an entry

Open a row, pick the earliest gate that can stop the mistake, and write the test first. An entry without a gate is a feature request, not a failure mode. An entry whose test only passes because the test never triggers the mistake is not covered.

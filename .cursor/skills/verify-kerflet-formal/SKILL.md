---
name: verify-kerflet-formal
description: Run and maintain Kerflet's formal checks against the client queue and transaction boundary (TLA+) and the pure identifier, guard, and codec rules (Lean 4 with conformance vectors). Use when packages/kerflet/src/client/, query/compile.ts, schema/ident.ts, codec/kinds.ts, or formal/ change, or when a change needs proof beyond tests.
---

# Verify Kerflet formally

Two checks cover the places where a bug costs the most and tests reach the
least. Each states the property, the harm it prevents, and what it does not
cover in plain words; the full models and bounds live in
`formal/tla/README.md` and `formal/lean/README.md`.

## What is verified

| Area | Property | Harm prevented | Tool | Files covered |
| --- | --- | --- | --- | --- |
| Client queue and transaction | `NoExternalDuringTx`: while a transaction holds the queue, no external write changes committed state. `AtomicTx`: rollback leaves nothing behind, commits are the only path that publishes, staged writes exist only inside a transaction. | A write from another caller lands between `BEGIN IMMEDIATE` and `COMMIT`/`ROLLBACK`, or a transaction commits partially. | TLA+ model `formal/tla/KerfletClient.tla`, checked by TLC | `packages/kerflet/src/client/queue.ts`, `packages/kerflet/src/client/client.ts`, `packages/kerflet/src/client/tx.ts` |
| Identifiers | No valid identifier contains a double quote, and quoting a valid identifier adds exactly two quotes. | A schema name breaks out of a quoted SQL identifier. | Lean 4 `formal/lean/Kerflet/Ident.lean` + conformance vectors | `packages/kerflet/src/schema/ident.ts` (`isValidIdentifier`, `IDENTIFIER_PATTERN`), `packages/kerflet/src/query/compile.ts` (`quoteIdent`) |
| Where and update guards | Every successful update or delete compilation has a well-formed `where`; every update sets at least one column; malformed guards compile to none. | Unbounded update or delete (`KRF4001`), empty update (`KRF4006`). | Lean 4 `formal/lean/Kerflet/Guards.lean` + conformance vectors | `packages/kerflet/src/query/compile.ts` (`hasAnyCondition`, `buildCondition`, update/delete arms and condition compilation of `compileSqlite`) |
| Boolean and timestamp codecs | Booleans round trip through 0/1 and nothing else is accepted; timestamps round trip inside the JS Date range and everything outside is rejected. | Corrupt or foreign integers read as booleans, out-of-range timestamps accepted. | Lean 4 `formal/lean/Kerflet/Codec.lean` + conformance vectors | `packages/kerflet/src/codec/kinds.ts` (`encodeBoolean`, `decodeBooleanNumber`, `decodeTimestampValue`), `packages/kerflet/src/schema/ident.ts` (`DATE_MIN_MS`, `DATE_MAX_MS`, `isDateInRange`) |

## Coverage sync

- Sync commit: `7e2258ab4b1471294da31a04fa005ead9f11e478`
- At that commit the models above describe the covered files, `lake build`
  succeeds with 13 jobs, TLC reports no invariant violation, and
  `tests/formal/conformance.test.ts` passes against `formal/lean/vectors.json`.

Before trusting a pass, check whether covered code moved:

```bash
git diff --name-only 7e2258ab4b1471294da31a04fa005ead9f11e478 -- \
  packages/kerflet/src/client/queue.ts packages/kerflet/src/client/client.ts \
  packages/kerflet/src/client/tx.ts packages/kerflet/src/query/compile.ts \
  packages/kerflet/src/schema/ident.ts packages/kerflet/src/codec/kinds.ts
```

If files are listed, read the diff and confirm the models still describe the
code (mapping tables in `formal/tla/README.md` and `formal/lean/README.md`).
Only then move the sync commit forward in this file, in the same change that
re-ran the checks. Never move it without a green run at the new commit.

## How to run

One command from the repository root:

```console
bash .cursor/skills/verify-kerflet-formal/scripts/check.sh
```

It runs, in order: the TypeScript conformance replay of `vectors.json`
(`node node_modules/vitest/vitest.mjs run tests/formal/conformance.test.ts`),
the Lean 4 build (`scripts/formal-lean.sh`, pinned `leanprover/lean4:v4.37.0`,
no Mathlib, no network after toolchain install), and TLC on the TLA+ model
(`scripts/formal-tla.sh`, pinned `tla2tools.jar` with sha256 check, Java 21).
It also prints the covered files changed since the sync commit. If the sync
commit is unavailable or `git diff` fails, that check prints a warning and
coverage sync is unknown, not clean. Exit code 0 means all three checks passed.

## Reading a result

- **Lean or conformance failure**: the TypeScript rule and the Lean rule
  disagree, or the model no longer compiles. Decide which side is right from
  `docs/design.md`. If the code is wrong, fix the code. If the rule changed on
  purpose, change `Kerflet/*.lean`, `Kerflet/Vectors.lean`,
  `vectors.json`, and `formal/lean/README.md` together, then re-run. Never
  delete a failing vector to get green.
- **TLC invariant violation**: read the counterexample with the pstack
  `/statechart` skill, by name. It turns the shortest violating path into plain
  steps. Compare those steps against the mapping table in
  `formal/tla/README.md`. If the code can take that path, it is a real bug: fix
  the queue or transaction code and re-run. If the model permits a step the
  code forbids, it is a modeling error: fix `KerfletClient.tla` and re-run.
- **Model drift with no failing check**: a change to a covered file that the
  models do not mention shows up only in the sync diff above. Review it before
  trusting a green run.

A pass covers the model or the bound, not the whole system.

## Bounds and what is not covered

- TLA+ models one client, one queue, one connection; values `{1, 2}`; one
  transaction at a time with no nesting; atomic external operations; no
  fairness and no liveness. SQLite locking, `SQLITE_BUSY`, multi-process
  behavior, error wrapping (`KRF4007`), and exact error paths (`KRF4003`,
  `KRF4008`) are outside it.
- Lean models ASCII identifier code points, `where` with direct column keys and
  nested `or` groups (values abstracted), `set` as a non-empty column list, and
  boolean/timestamp integer codecs. It does not model filter operators (`in`,
  `like`, `gt`), column existence, writability rules, SQL text assembly, or
  SQLite. Identifiers are ASCII-only; `é` is rejected, and camelCase after the
  first character is allowed.
- Conformance vectors bind the Lean rules to the real TypeScript functions for
  the listed examples; they are a bridge, not a proof that arbitrary inputs
  agree.
- No `sorry`; theorems use only Lean core axioms.

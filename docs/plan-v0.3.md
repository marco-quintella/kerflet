# Plan v0.3.0: query and transaction completion

Status: release candidate prepared on branch `release/v0.3.0`; all gates are verified before tag and npm publication remains an explicit operator decision. The code was already on `main`; this plan closes the release contract, verification and artifacts.

## Why 0.3.0

`a942f3e` is the last commit before the post-0.2 feature work and still carries version `0.2.0`. Five feature PRs landed after it: `count` (#12), nested savepoints (#13), `sum`/`avg` (#14), `select` without `with` (#15) and `groupBy` with `by`/`aggregates`/`where` (#16). These are backward-compatible public API additions, so the next version is a minor: `0.3.0`.

## Scope

Already implemented on `main` and to be released together:

- `db.<table>.count({ where? })`, `sum({ column, where? })`, `avg({ column, where? })` with typed numeric columns and null semantics.
- `tx.transaction` nested savepoints with release on success and rollback to savepoint on throw; top-level `db.transaction` inside a callback remains `KRF4003`.
- `select: { column: true }` on `findMany`/`findOne`, table columns only, typed `Pick`, partial row parser, no `with` with `select`.
- `groupBy({ by, aggregates, where? })` with named `count`/`sum`/`avg` aggregates, non-json keys, null groups, empty result `[]`, PostgreSQL numeric conversion, row order unspecified.

Out of scope for 0.3:

- Upsert; `select` with relations; `groupBy` ordering, paging, `having`, aggregate aliases, `with`, `select`, distinct; nested `with` beyond two levels; natural/composite primary keys; down migrations; code generation; lazy relations; `db push`; destructive SQL.

## Required work before release

1. **Version and changelog.** Bump `packages/kerflet/package.json` to `0.3.0`; add `0.2.0` and `0.3.0` entries to `CHANGELOG.md`; keep `0.1.0` history accurate.
2. **Docs alignment.** Update README status and version wording, `docs/design.md` header/version labels, and any stale `v0.2` claims for features that ship in 0.3. Check `docs/llms.txt`, `docs/errors.md` and `docs/failure-modes.md`; decide whether new failure-mode rows are needed for the new query APIs.
3. **Formal coverage gate.** The formal skill sync commit is `7e2258a`; covered files `client.ts` and `compile.ts` changed by 689 insertions/133 deletions since then, and the TLA+ model says no nesting while savepoints exist. Prototype savepoint coverage in the TLA+ model or record an explicit model bound; review the Lean mapping; run TLA+ and Lean; update `sync_commit` in a separate commit after a green run with drift zero.
4. **Package readiness.** Add README, LICENSE and repository/homepage/bugs/keywords metadata to `packages/kerflet`; confirm `npm pack --dry-run` includes them; keep `pack-smoke.sh` green from the tarball.
5. **Version verification.** Add `scripts/verify-v0.3.ts` (or extend the existing verification suite with a 0.3 acceptance check) covering the new query APIs, savepoint behavior, package contents and docs/version consistency. Keep `verify-v0.1.ts`, `verify-v0.2.ts` and `verify-eval.ts` green.
6. **Release artifacts.** After the operator approves the release, create annotated tag `v0.3.0` and GitHub release notes with measured counts and known limits. npm publication is a separate explicit decision and needs 2FA OTP.
7. **Open decisions.** Resolve the roadmap decisions that affect 0.3, especially the baseline release, formal bound, evaluation tasks and npm publication.

## Acceptance criteria

- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm test`, `pnpm typecheck:fixtures` pass.
- [x] `pnpm test` with live PostgreSQL passes all tests, including parity for the new APIs.
- [x] `node scripts/verify-v0.1.ts`, `node scripts/verify-v0.2.ts`, `node scripts/verify-v0.3.ts` and `node scripts/verify-eval.ts` pass.
- [x] TLA+ and Lean checks pass; formal `sync_commit` drift is zero or the reviewed bound is documented in the formal skill.
- [x] `bash scripts/pack-smoke.sh` passes from the packed tarball.
- [x] Package contains README, LICENSE and repository metadata; manifest is `0.3.0`.
- [x] README, design, changelog, errors and failure-modes contain no stale v0.2 claim for v0.3 features.
- [x] Docs site builds with the release labels.
- [ ] Annotated tag and release notes exist after approval.
- [ ] No npm publication without an explicit operator decision and OTP confirmation.

## Release checklist

- [x] Operator approves the 0.3 scope and the roadmap decisions that affect it.
- [x] Version bump commit to `0.3.0`; changelog entries for `0.2.0` and `0.3.0`.
- [x] Docs/version alignment commit.
- [x] Formal model review and separate `sync_commit` commit after green TLA+/Lean.
- [x] Package metadata/README/LICENSE commit; `npm pack --dry-run` verified.
- [x] `verify-v0.3.ts` added and wired into CI.
- [x] Full local and CI verification green on Node 22.18 and 24 with PostgreSQL 17.
- [ ] Annotated tag `v0.3.0` and GitHub release notes.
- [ ] Operator decides whether to publish to npm; if yes, publish with OTP and verify the registry tarball.
- [ ] Post-release check: `npm view` and install smoke from the published version, or record that publication was declined.

## Evidence measured on 2026-12-22

Formal model updated to cover nested savepoints up to `MaxSp = 2`; TLC passed with 326845 states generated and 43884 distinct states. The release branch carries the package metadata, verify-v0.3 and version/docs alignment.

- `main` at `168f2a4`; package version `0.2.0`; no git tags.
- `pnpm test` with live PostgreSQL 18: 20 files, 185 tests passed.
- `node scripts/verify-eval.ts`: 20 solved, 4 escaped, 2 invalid, 2 failing-agent cells excluded.
- `bash scripts/pack-smoke.sh`: passed with `kerflet-0.2.0.tgz`; `npm pack --dry-run`: 101 files, 45.8 kB packed, 215 kB unpacked, only `dist` and `package.json` outside dist.
- Formal drift: `client.ts` and `compile.ts` changed since sync commit `7e2258a` by 689 insertions/133 deletions.
- `npm whoami` = `mq-dev`; `npm view kerflet` returns 404; account has two-factor auth-and-writes; dry-run publish succeeds.
- Eval reports show a ceiling across three working models; the ten tasks do not cover the post-0.2 APIs.

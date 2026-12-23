# Plan v0.4.0: query expressiveness

Status: release candidate prepared on branch `feat/v0.4.0`; all gates are verified before tag and npm publication remains an explicit operator decision.

## Scope

1. **Nested relation select.** `select` accepts relation trees on `findMany` and `findOne`; `relation: true` selects the full target row and `{ select: { ... } }` selects a projected target row. Maximum two relation levels. Hidden join keys are fetched internally and never exposed in results or types. One query per relation level, with `parseSelectedRow` and `KRF4004` on corrupt selected values.
2. **GroupBy modifiers.** Typed `having` predicates by aggregate name (`eq`, `gt`, `gte`, `lt`, `lte`), `orderBy` over group keys and aggregate names, and `limit`/`offset` with the existing paging rules. `HAVING` repeats aggregate expressions and never uses aliases. Null ordering is explicit `NULLS LAST` for asc and `NULLS FIRST` for desc on both dialects.
3. **Relation loader fix.** `attachForward` uses the source table for FK lookup and encoding, fixing inverse-to-forward nested `with`.
4. **Errors.** Reuse `KRF4005` for invalid select/having/orderBy/paging; `KRF4002` for relation depth, with the version-pinned v0.2 wording removed.

## Out of scope

- Upsert, natural/composite keys and any write-path change.
- Relation depth beyond two levels.
- `groupBy` with `select`, `with` or distinct.
- Evaluation expansion (deferred to 0.6.0) and npm publication without explicit approval.

## Product decisions applied

- Nested relation tree is the single API; `select` still cannot combine with `with`.
- Maximum relation depth stays two.
- Null ordering is explicit `NULLS LAST`/`NULLS FIRST`.
- Release is additive; existing `select` and `with` behavior stays valid.
- Eval expansion is deferred.

## Acceptance checklist

- [x] `pnpm typecheck`, `pnpm lint`, `pnpm build`, `pnpm typecheck:fixtures` pass.
- [x] `pnpm test` with live PostgreSQL passes all tests, including F42 to F44 on both dialects.
- [x] `verify-v0.1.ts`, `verify-v0.2.ts`, `verify-v0.3.ts`, `verify-v0.4.ts` and `verify-eval.ts` pass.
- [x] `select` relation trees keep hidden join keys out of results and types, use one query per relation level and report `KRF4004` on corrupt selected rows.
- [x] `groupBy` having compiles repeated aggregate expressions; null ordering is explicit on both dialects; invalid inputs use `KRF4005`.
- [x] Relation depth messages no longer cite v0.2.
- [x] Package contains README, LICENSE and metadata; manifest is `0.4.0`.
- [x] README, design, changelog, llms, errors, failure-modes, roadmap and plan labels align with 0.4.0.
- [x] Docs site builds with v0.4.0 labels; `pack-smoke.sh` passes.
- [x] Formal TLA+ and Lean pass; `sync_commit` updated in a separate commit.
- [ ] CI green on Node 22.18 and 24 with PostgreSQL; tag `v0.4.0` and GitHub release created.

## Evidence

Measured on the release branch: 20 test files and 194 tests with live PostgreSQL; type fixtures report 76 markers across 58 F tags; `verify-v0.4.ts` exercises select relation trees, the inverse-to-forward `with` regression, query counts and groupBy modifiers on SQLite; formal TLC and Lean checks pass; package dry-run includes `README.md`, `LICENSE`, `dist/index.js` and `dist/cli/main.js`.

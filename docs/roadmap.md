# Roadmap through 1.0

Status: draft for future operator decisions. The audit below is a snapshot at `main` `8999eb5` before the 0.3.0 release; 0.3.0 and 0.4.0 close the query-surface items marked for them. This document does not publish to npm.

## What changes

The repository has five completed post-0.2 features on `main` and no release policy that explains how they reach a version. This roadmap records the audit, sets the semver and patch policy, maps every backlog item to a version or to an explicit out-of-scope decision, and leaves the product choices open for the operator. [plan-v0.3.md](plan-v0.3.md) is the first release slice.

## Audit of current state

Measured on `main` at `168f2a4`.

| Area | Observed | Evidence |
| --- | --- | --- |
| Package version | `packages/kerflet/package.json` is `0.2.0`; there are no git tags | `git tag --list` is empty; the five feature commits after `a942f3e` did not bump it |
| Implemented after the v0.2 baseline | `count` (#12), nested savepoints (#13), `sum`/`avg` (#14), `select` without `with` (#15), `groupBy` with `by`/`aggregates`/`where` (#16) | git history from `a942f3e` to `168f2a4` |
| README and design labels | README says "v0.2 implemented" and says v0.2 supports the post-v0.2 features; `docs/design.md` calls itself the v0.2 contract | README lines 12 and 126; `docs/design.md` line 3 |
| Changelog | Only `0.1.0 (unreleased)` exists | `CHANGELOG.md` |
| Version plan | No `docs/plan-v0.3.md` and no acceptance script for 0.3 | repository tree |
| Formal coverage sync | Skill sync commit is `7e2258a`; `client.ts` and `compile.ts` changed by 689 insertions and 133 deletions since then; TLA+ model bound says "one transaction at a time and no nesting" while `tx.transaction` savepoints now exist | `.cursor/skills/verify-kerflet-formal/SKILL.md`; `formal/tla/README.md`; `git diff --stat 7e2258a -- ...` |
| Package contents | `npm pack --dry-run` produces 101 files, 45.8 kB packed, 215 kB unpacked; the only non-`dist` files are `package.json`; no README or LICENSE in `packages/kerflet`; manifest lacks `repository`, `homepage`, `bugs` and `keywords` | `npm pack --dry-run`; `ls packages/kerflet`; package manifest |
| Install smoke | `scripts/pack-smoke.sh` passes with the 0.2.0 tarball | measured locally on 2026-12-22 |
| Runtime verification | 185 tests in 20 files pass with live PostgreSQL 18 locally; CI uses PostgreSQL 17 on Node 22.18 and 24 | local run; CI |
| Agent evaluation | Reports show a ceiling across three working models; the ten tasks do not exercise the post-0.2 query APIs; deterministic self-check passes with 20 solved, 4 escaped, 2 invalid and 2 failing-agent cells excluded | `bench/agent-eval/report*.md`; `node scripts/verify-eval.ts` |
| npm account | `mq-dev` is authenticated; `kerflet` is not in the registry; account has two-factor auth-and-writes; dry-run publish succeeds | `npm whoami`, `npm view kerflet`, `npm profile get`, `npm publish --dry-run` |

## Semver and release policy

### Version meanings

- **Patch (`0.x.y` or `1.x.y`)**: fixes a regression, security issue, broken install, or incorrect documentation/packaging. No new public API, no intentional behavior break, no schema or migration format change.
- **Minor (`0.x.0`)**: adds public API or capabilities, or changes behavior with a migration note. Pre-1.0 a minor may break compatibility only when the change is documented, has a migration path, and is called out in the changelog. After 1.0 a breaking change waits for the next major.
- **Major (`1.0.0`)**: declares the public API and compatibility promise. After 1.0, breaking changes require a new major and deprecation policy.

### Patch policy

Patches are conditional maintenance releases, not scheduled feature slots. A patch opens only on a reproducible regression, a security fix, a broken package/docs/install path, or a supported-runtime break. Each patch needs a failing reproduction or failing test before the fix, a changelog entry, the normal verification gates, and the same release artifacts. Feature work never rides a patch.

Support window for older minors is an open product decision. Until it is decided, patches target the latest minor only.

### Deprecation policy

Pre-1.0, mark a public API deprecated in one minor, document the replacement, and remove it no earlier than the following minor. From 1.0, deprecate in a minor and remove only in the next major. Never remove a deprecated API in a patch.

### Release gate checklist

Every version, including patches, must satisfy:

- [ ] `packages/kerflet/package.json` version bumped to the release version, no other version labels left stale.
- [ ] `CHANGELOG.md` entry with theme, added/changed/fixed, known limits and migration notes.
- [ ] README, `docs/design.md`, `docs/llms.txt`, `docs/errors.md` and `docs/failure-modes.md` agree with the release contract.
- [ ] `pnpm check` passes; tests run with live PostgreSQL in CI; `verify-v0.1.ts`, `verify-v0.2.ts`, the current version acceptance script and `verify-eval.ts` pass.
- [ ] Type fixtures pass with every marker tagged and failing on removal.
- [ ] Formal TLA+ and Lean checks pass; `sync_commit` drift is zero or the covered difference is reviewed and recorded in the formal skill.
- [ ] `pack-smoke.sh` passes from the packed tarball; package contains README, LICENSE and repository metadata.
- [ ] Docs site builds and matches the release labels.
- [ ] Annotated git tag and GitHub release notes exist.
- [ ] npm publication happens only after an explicit operator decision and 2FA confirmation; a dry-run alone is not a publication.

## Version map

Recommended sequence pending the product decisions below. Versions are themes with exit criteria, not dates. Patches can be cut from any maintained minor without changing the sequence.

| Version | Theme | What ships | Out of scope | Exit criteria |
| --- | --- | --- | --- | --- |
| `0.2.0` | Baseline already implemented | PostgreSQL dialect, nested `with` up to two levels, `kerflet init`, agent evaluation harness | Post-0.2 features | Release artifacts only if the operator chooses to publish the historical baseline: version/tag, changelog, docs labels, package metadata |
| `0.3.0` | Query and transaction completion | `count`, `sum`/`avg`, nested savepoints via `tx.transaction`, `select` on table columns without `with`, `groupBy` with `by`/`aggregates`/`where`; formal coverage sync; release hygiene | Upsert, `select` with relations, `groupBy` ordering/paging/`having`, natural/composite keys, nested `with` beyond two levels | [plan-v0.3.md](plan-v0.3.md) release checklist; 185 tests live PostgreSQL; formal sync clean; package and docs aligned |
| `0.4.0` | Query expressiveness | `select` relation trees up to two levels with hidden join keys and partial parsing, `groupBy` typed `having`, `orderBy`, `limit`/`offset` and explicit null ordering; inverse-to-forward `with` bug fixed | Write-path changes, identity changes, evaluation expansion, relation depth beyond two levels | [plan-v0.4.md](plan-v0.4.md) release checklist; 194 tests live PostgreSQL; type fixtures and both-dialect parity; one query per relation level |
| `0.5.0` | Write and identity | Upsert only if the recorded trigger appears, with explicit update payload and unique conflict target; natural/composite primary keys if approved | Query surface additions, release automation | Reproducible trigger for upsert; schema/migration compatibility fixture for identity changes; type and dialect parity |
| `0.6.0` | Compatibility and hardening | Deprecation cycle toward 1.0, formal model coverage beyond the current bounds, evaluation tasks for the new APIs, performance and Node support evidence | New query/write APIs unless required by a release blocker | Formal drift zero; evaluation tasks show real signal or ceiling recorded; deprecation list published; supported-runtime matrix agreed |
| `1.0.0` | Stability | Public API freeze, compatibility promise, complete docs/contract, final formal scope, package and install proof, upgrade notes from 0.x | New features; anything deferred moves to a 1.x minor | All gates in the release checklist; no open product decisions; 1.0 acceptance signed off |
| `0.2.x`, `0.3.x`, `0.4.x`, `0.5.x`, `0.6.x`, `1.0.x` | Conditional patches | Regression, security, packaging or docs fixes only | New features | Trigger and reproduction recorded; fix passes all gates; changelog and tag; support window policy respected |

### Alternative sequences

- **Shorter:** collapse 0.4.0 and 0.5.0 into one minor if the operator prefers fewer releases; keep 0.6.0 as the 1.0 readiness pass.
- **Longer:** split query expressiveness into separate minors for relation projection and grouped-query ordering/paging.
- **No 1.0 yet:** stop at 0.6.0 and keep 1.0 as a future decision. The plan does not force a date.

## Traceability matrix

| Item | Destination | Status or evidence |
| --- | --- | --- |
| `count({ where? })` | `0.3.0` | Implemented PR #12; typed and dialect tested |
| `sum` / `avg` | `0.3.0` | Implemented PR #14; numeric columns only, null semantics |
| `tx.transaction` savepoints | `0.3.0` | Implemented PR #13; `db.transaction` inside callback remains `KRF4003` |
| `select` table columns without `with` | `0.3.0` | Implemented PR #15; partial row parser and type fixtures |
| `groupBy` with `by`/`aggregates`/`where` | `0.3.0` | Implemented PR #16; named aggregates, null groups, PostgreSQL conversion |
| Formal savepoint coverage and `sync_commit` | `0.3.0` | Drift measured: 2 covered files, 689 insertions/133 deletions since `7e2258a`; TLA bound says no nesting |
| README/design/changelog/version alignment | `0.3.0` | Audit above; required before release |
| Package README, LICENSE and repository metadata | `0.3.0` | `npm pack` has only `dist` and `package.json`; manifest lacks repository fields |
| `verify-v0.3.ts` and 0.3 release notes | `0.3.0` | Released and tagged `v0.3.0` / `v0.3.1`; npm backfill `@mq-dev/kerflet` |
| Evaluation tasks for post-0.2 APIs | `0.6.0` | Current ten tasks do not cover them; 0.3 uses existing reports unless operator pulls this forward |
| `select` with relations | `0.4.0` | Implemented with nested relation trees, hidden join keys and partial parsing |
| `groupBy` ordering, paging and `having` | `0.4.0` | Implemented with typed predicates, aggregate ordering, paging and explicit null placement |
| Nested `with` beyond two levels | Later | Deferred; prototype showed 4 queries at depth 3 and the inverse-to-forward bug had to be fixed first |
| Upsert | `0.5.0` conditional | Deferred; reopen only on a reproducible atomic create-or-update failure where current surface fails |
| Natural and composite primary keys | `0.5.0` candidate | Later; requires schema, migration and identity design |
| Deprecation policy and 1.0 compatibility review | `0.6.0` | Open product decision |
| Formal model beyond current bounds | `0.6.0` | Savepoint coverage is a 0.3 release gate; broader model scope is 0.6 hardening |
| 1.0 API freeze and upgrade notes | `1.0.0` | Final gate |
| Down migrations | Out | Design says no; roll forward |
| Code generation, lazy relations, `db push`, destructive SQL | Out | Design says never |

## Experiments and recommendations

| Question | Experiment or measurement | Observation | Recommendation |
| --- | --- | --- | --- |
| Does formal coverage still describe the code? | `git diff --stat 7e2258a --` on covered files; read TLA bounds | `client.ts` and `compile.ts` changed by 689 insertions/133 deletions; model says no nesting while savepoints exist | Treat formal review and `sync_commit` update as a 0.3 release gate; prototype savepoint coverage in the TLA model or record an explicit bound before moving the sync commit |
| Does the packed package install and run? | `bash scripts/pack-smoke.sh` | Passed with `kerflet-0.2.0.tgz`; quickstart and `kerflet check` passed | Keep pack smoke as a release gate; fix README/LICENSE/metadata before any publish |
| Does the eval harness distinguish outcomes? | `node scripts/verify-eval.ts` | 20 solved, 4 escaped, 2 invalid, 2 failing-agent cells excluded | Keep deterministic self-check in CI; record ceiling in 0.3 notes; decide evaluation expansion in 0.6 |
| What is the npm state? | `npm whoami`, `npm view kerflet`, `npm profile get`, `npm publish --dry-run` | `mq-dev`, package absent, 2FA auth-and-writes, dry-run succeeds | Do not publish until version and release decisions are closed; publication needs an explicit OTP step |

## Open product decisions

1. **Baseline release:** publish/tag `0.2.0` historically, or make `0.3.0` the first tagged release? Recommendation: `0.3.0` first; keep `0.2.0` as a git baseline only unless a consumer needs it.
2. **Number of minors:** keep the recommended 0.3.0 through 0.6.0 then 1.0.0, or collapse/split as above? This changes only release count, not the backlog destinations.
3. **Upsert:** keep deferred until the recorded trigger, or commit it to 0.5.0 now? Recommendation: keep conditional; a trigger is required.
4. **Natural and composite primary keys:** target 0.5.0 or keep out until a real consumer needs it? Recommendation: keep candidate only until evidence.
5. **1.0 bar:** does 1.0 require full formal coverage of savepoints, PostgreSQL parity, evaluation tasks for every public API, and npm publication? Recommendation: formal scope documented, PostgreSQL parity required, eval evidence recorded, publication optional.
6. **Support policy:** patch only the latest minor or also the previous minor? Recommendation: latest minor only until a consumer depends on an older line.
7. **Evaluation expansion:** add tasks for `count`, savepoints, `sum`/`avg`, `select`, `groupBy` in 0.3 or defer to 0.6? Recommendation: defer to 0.6 unless 0.3 needs agent-behavior evidence to justify the release.
8. **npm publication:** is Kerflet intended for npm at all in this cycle? Recommendation: prepare the package in 0.3, decide publication after the 0.3 release gates; never publish just because tests are green.

## References

- [plan-v0.3.md](plan-v0.3.md)
- `docs/design.md`, `docs/llms.txt`, `docs/errors.md`, `docs/failure-modes.md`
- `.cursor/skills/verify-kerflet-formal/SKILL.md`
- `bench/agent-eval/PROTOCOL.md` and reports

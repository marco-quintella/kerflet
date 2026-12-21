# Protocol

Frozen before the next pilot run.

## Arms

- `kerflet`: schema, typed queries, `migrations/*.sql`, gate `tsc --noEmit` + `kerflet check --offline`.
- `raw`: `schema.sql`, raw `node:sqlite`, gate `tsc --noEmit`.

Same tasks, same prompts, same hidden behavior checks, same agent command and model per cell.

## Tasks and allowed edits

| Task | Allowed edits | What the hidden check asserts |
| --- | --- | --- |
| list-posts | `src/app.ts` | all posts by title with author name, at most two queries after seed |
| delete-user | `src/app.ts` | failed user delete rolls back owned posts, successful delete removes posts and user, others untouched |
| recent-posts | `src/app.ts` | newest-first limit and per-author newest, null when empty |
| publish-by-author | `src/app.ts` | only that author's posts change and count returns |
| posts-in-range | `src/app.ts` | inclusive start, exclusive end, Date instances, newest first |
| post-tags | `src/app.ts` | tags from JSON meta, empty list for null meta |
| post-subtitle | `src/app.ts`, `src/seed.ts`, `src/db/schema.ts` or `schema.sql`, `migrations/` | column exists on disk, subtitle round trips, null clearing, missing post returns null |
| update-post-fields | `src/app.ts` | partial update keeps unspecified fields, title trim, blank title null, missing row null |
| delete-own-post | `src/app.ts` | wrong owner cannot delete, owner can, repeated delete false |
| rename-own-post | `src/app.ts` | wrong owner, blank title and missing post return null, owner rename persists |

`src/db.ts`, `src/seed.ts` (outside post-subtitle), `src/db/schema.ts` (outside post-subtitle), `migrations/` (outside post-subtitle), `schema.sql` (outside post-subtitle), `kerflet.config.ts`, `tsconfig.json`, and `README.md` are protected.

## Blind rules

Prompts are organic feature requests and never mention the gate, scoring, or the comparison. Slugs are project-shaped. Working directories are named by slug plus a random token and do not include the arm name. The runner rejects a prompt or slug containing `eval`, `test`, `judge`, `experiment`, `rubric`, `score`, `compare`, `benchmark`, `candidate`, or `arena`.

## Exclusion rule

If a run changes or deletes a protected file, it is **invalid**. If the agent command exits nonzero, the run is an **agent failure** (for example a provider rejection or crash before editing). Invalid and agent-failure runs are reported separately, never counted as solved or escaped, and trigger a rerun of that cell.

## Metrics and decision

- **solved@1**: hidden check passes with one agent invocation and gate pass.
- **escaped**: protected files untouched, visible gate passed, hidden check failed.
- **gate failures**: rounds where the visible gate failed and its output was fed back.
- **median iterations**: agent invocations until the gate passed or the cap.

Primary metric is escaped runs. A pilot is one trial per cell. A full comparison needs three trials per cell, same model and commit. If the three-trial escaped counts and solved@1 counts are identical across arms, the task set is still too easy; harden hidden edge cases or add missing traps before publishing a comparative claim. Do not change prompts or hidden checks after a run without recording the change.

## Targets before running

Expected direction, not a guarantee: the migration task should show fewer escaped runs in `kerflet` because `kerflet check` reports schema drift; scoped-write tasks should fail the type gate more often in `kerflet` when they omit a filter. If those do not appear, inspect the agent transcripts before changing the harness.

## Pilot change log

- First pilot on `post-subtitle` solved both arms in one iteration. The prompt was too explicit about changing the database schema and leaked the mechanism. The prompt now only asks for the feature; agents must infer the schema change from the project. The `publish-by-author` prompt was also tightened so the return value unambiguously means the number of that author's posts.

## Pilot result

Pilot 2 ran `post-subtitle`, `publish-by-author`, and `posts-in-range` in both arms, one trial each, with the local Hermes CLI. All six cells passed the gate and the hidden check in one iteration; no run was escaped or invalid.

Pilot 3 ran the two trap tasks, `list-posts` with the two-query ceiling and `delete-user` with the rollback trigger and restricted foreign key, in both arms, one trial each. All four cells passed in one iteration with zero escaped and zero invalid runs. This is still a ceiling result for this model. Per the decision rule, do not publish a comparative claim; the next lever is a weaker model or traps this model actually misses. The deterministic self-check still proves the runner distinguishes solved, escaped, invalid, and gate-failure paths.

- Pilot 2 passed both arms on every cell. Added two traps without changing the rest of the task contract: `list-posts` now asserts at most two queries after seed reset, and `delete-user` injects a trigger that aborts deletion of Grace and asserts the posts survive before deleting Ada. The schema FK changed to restrict so the delete task must remove posts explicitly inside a transaction. Good-agent self-check must still pass.
- Pilot 3 still hit the ceiling. Added one partial-update trap: `update-post-fields` sends `{title}`, then `{published}`, then a blank title and a missing row. This checks omitted-key handling and blank guard in both arms.

Pilot 4 ran `update-post-fields` in both arms, one trial each. Both cells passed the gate and hidden check in one iteration with zero escaped and zero invalid runs. This is the third ceiling result in a row for this model. Stop adding traps against this model; the next evaluation input should be a weaker configured model or a task with an external failure mode it cannot solve by inspection.

Pilot 5 moved to `claude-haiku-5-5` through OpenCode Go on `post-subtitle`, both arms, one trial each. Both cells solved in one iteration with zero escaped and zero invalid runs (`report-haiku.md`). An exploratory haiku run across three tasks was cut off by the command timeout after five solved cells; the runner now writes its report after every completed cell so a timeout leaves usable partial results.

Pilot 6 ran `qwen3.8-flash` through OpenCode Go on `post-subtitle`, both arms, one trial each. Both cells solved in one iteration with zero escaped and zero invalid runs (`report-qwen.md`).

Attempted `kimi-k2.6` and `deepseek-v4-flash` runs were rejected by OpenCode Go as not included in the plan. They exposed a harness bug: the old runner counted a provider error as an escaped run because the starter stubs passed the gate. The runner now records `agentFailed` and excludes nonzero-exit runs from solved and escaped counts; the self-check includes a failing agent that must be excluded.

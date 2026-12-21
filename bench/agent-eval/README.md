# Agent evaluation harness

This directory measures whether the gates stop coding agent mistakes on real projects. The frozen task set, blind rules, exclusion rule and decision rule live in [PROTOCOL.md](PROTOCOL.md).

## Method

Each task is a small TypeScript blog data layer with the same exports in two fixtures:

- `kerflet` uses `createClient`, typed queries, `with`, and migrations read by `openDb`.
- `raw` uses `node:sqlite`, hand-written SQL, and `schema.sql` read by `openDb`.

The runner copies a fixture into a project-shaped workspace named by slug plus a random token, so the candidate does not see the arm name. It runs the agent command, then the project gate. The kerflet gate is `tsc --noEmit` plus `kerflet check --offline`; the raw gate is `tsc --noEmit`. A failed gate feeds its output back into the next iteration, up to `--max-iterations`. After the loop the runner verifies protected-file hashes, then runs a hidden behavior check. A hidden failure after a passing gate, with protected files untouched, is an **escaped bug**. A protected-file change marks the run **invalid**.

The runner rejects prompts or slugs that contain benchmark vocabulary. Prompts are plain feature requests and never mention gates, hidden checks or the comparison.

## Run

Build first (`pnpm build`). The command runs with the workspace as cwd and the request on stdin, in `REQUEST_FILE`, and in `REQUEST_TEXT`.

POSIX shell:

```console
node bench/agent-eval/runner.ts \
  --agent 'hermes chat --query-file "$REQUEST_FILE" --oneshot -Q' \
  --modes kerflet,raw --trials 3 \
  --out bench/agent-eval/report.json
```

Windows cmd:

```console
node bench/agent-eval/runner.ts --agent "hermes chat --query-file \"%REQUEST_FILE%\" --oneshot -Q" --modes kerflet,raw --trials 3 --out bench/agent-eval/report.json
```

The runner writes `report.json` and `report.md`. Agent logs go to `bench/agent-eval/.runs/<run>/`, outside the candidate workspace. Working copies live under `examples/todo-sqlite/data/projects/<run>/` so the `kerflet` workspace link resolves.

## Reading the numbers

- **solved@1**: hidden check passed with one agent invocation and a passing gate.
- **escaped**: protected files untouched, visible gate passed, hidden check failed. Primary metric.
- **invalid**: protected file changed or deleted; excluded from solved and escaped, must be rerun.
- **agent failure**: agent command exited nonzero, such as a provider rejection; excluded from solved and escaped, must be rerun.
- **gate failures**: rounds where the visible gate failed and its output was fed back.
- **median iterations**: agent invocations until the gate passed or the cap.

`node scripts/verify-eval.ts` is the deterministic self-check. A correct fake agent solves every cell; a no-op fake agent leaves every cell escaped; a tamper fake agent makes every cell invalid. CI runs it without a model, so a broken runner or fixture fails before a benchmark run.

## Current baseline

`report.md` is the trap pilot over `list-posts` and `delete-user`, both arms, one trial per cell. Both arms solved every cell on the first iteration with zero gate failures and zero escaped runs. An earlier pilot over `post-subtitle`, `publish-by-author`, and `posts-in-range` also solved every cell, and a later `update-post-fields` trap pilot passed both arms as well. That is a ceiling for this model, not a comparative result. The protocol requires three trials per cell on a fixed model and commit; if both arms stay identical, move to a weaker model or traps the model misses before publishing a comparison. `report-haiku.md` and `report-qwen.md` record the second and third model pilots on `post-subtitle`, also ceilings. `report.json` carries per-run `integrityOk`, `violations`, `agentStatus`, and `escapedBug`. The runner rewrites both report files after every completed cell, so an external timeout leaves partial results.

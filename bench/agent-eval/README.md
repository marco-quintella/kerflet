# Agent evaluation harness

This directory measures whether the gates stop coding agents' mistakes on real projects.

## Method

Each task is a small app with the same `src/db.ts` and `src/app.ts` exports in two fixtures:

- `kerflet` uses `createClient`, typed queries, and `with`.
- `raw` uses `node:sqlite` directly and hand-written SQL.

The runner runs an agent command in a copy of the fixture, then runs the project gate. The kerflet gate is `tsc --noEmit` plus `kerflet check --offline`; the raw gate is `tsc --noEmit`. If the gate fails, the agent gets the gate output and tries again, up to `--max-iterations`. After the loop a hidden check exercises the requested behavior. A hidden failure after a passing gate is an **escaped bug**.

## Run

Build first (`pnpm build`). Any agent command works; it runs in the workspace with the prompt on stdin and in `$KERFLET_EVAL_PROMPT_FILE`.

```console
node bench/agent-eval/runner.ts \
  --agent 'hermes chat -q "$(cat "$KERFLET_EVAL_PROMPT_FILE")"' \
  --modes kerflet,raw \
  --out bench/agent-eval/report.json
```

The runner writes `report.json` and a sibling `report.md`. The work directories live under `examples/todo-sqlite/data/eval-work/` so the `kerflet` workspace link resolves; the runner recreates them on each run.

## Reading the numbers

- **iterations**: agent invocations until the gate passed or the cap was reached.
- **gate failures**: invocations whose visible gate failed; the failure was fed back to the next iteration.
- **escaped bug**: the gate passed but the hidden check failed. This is the number to drive toward zero.
- **solved**: the hidden check passed.

A report from a real model run is compared per task and per mode. Do not edit task prompts or hidden checks after a run without recording the change; a benchmark that moves its target is not a benchmark.

## Current baseline

The checked-in `report.json` and `report.md` come from the three starter tasks with the local Hermes agent. All three tasks were solved on the first iteration in both fixtures, with zero gate failures and zero escaped bugs. That is a harness baseline, not a claim that the gates never matter; add harder tasks before drawing comparative conclusions.

---
name: verify-kerflet
description: Drive the Kerflet CLI and client against a real SQLite project to prove behavior end to end. Use when checking a change to packages/kerflet, reproducing a check or migrate finding, or proving the README workflow.
---

# Verify Kerflet

Kerflet is a library plus a short-lived CLI that manages a SQLite project. The
primary user surface is the `kerflet` CLI working on a project directory with
`schema.ts`, `kerflet.config.ts`, and `migrations/`. The secondary surface is
the `kerflet` library imported from a TypeScript script.

This repo has no server to keep alive. Launch means: install dependencies and
build the package once, then drive each scenario in its own isolated project
directory.

## Launch

Run from the repository root:

```console
pnpm install
pnpm build
```

`pnpm build` compiles `packages/kerflet` to `packages/kerflet/dist`. The CLI
entry point is `packages/kerflet/dist/cli/main.js`. A build is ready when that
file exists and `node "$(bash .cursor/skills/verify-kerflet/scripts/cli-path.sh)" doctor --json`
prints a JSON envelope with `"command":"doctor"`.

`examples/todo-sqlite` is the checked-in example. Run commands there directly
only for read-only probes. For anything that writes, use the helper below.

## Doctor

One read-only check before driving:

```console
bash .cursor/skills/verify-kerflet/scripts/doctor.sh
```

It checks the Node version (22.18+ on the 22 line, or 24+), that `dist/cli/main.js` exists,
that the workspace link `examples/todo-sqlite/node_modules/@mq-dev/kerflet` exists,
and that `kerflet doctor --json` runs on the example and reports `nodeOk: true`.
Exit code 0 means the instance is worth driving. It writes nothing.

## Drive

Use the helper to create an isolated project inside
`examples/todo-sqlite/data/` so `kerflet` resolves through the example's
`node_modules` link:

```bash
CLI="$(bash .cursor/skills/verify-kerflet/scripts/cli-path.sh)"
PROJECT="$(bash .cursor/skills/verify-kerflet/scripts/new-project.sh check-gate)"
cd "$PROJECT"
node "$CLI" migrate create --name init --json
node "$CLI" migrate apply --json
node "$CLI" check --json
```

Every CLI command accepts `--json` and prints one envelope
`{ ok, command, findings, info }` on stdout. Exit codes: 0 ok, 1 findings,
2 bad usage, 70 unexpected error. Read stdout even on exit 1.

The helper project starts with `src/db/schema.ts` (users and todos),
`kerflet.config.ts`, and `src/script.ts`, copied from the example, with no
migrations and no database. See `features/` for per-feature drives.

## Evidence

Write proof artifacts under `artifacts/verify-kerflet/<run-id>/` (the
`artifacts/` directory is gitignored and survives cleanup):

```bash
ROOT="$(git rev-parse --show-toplevel)"
RUN="$ROOT/artifacts/verify-kerflet/$(date +%Y%m%d-%H%M%S)"
mkdir -p "$RUN"
node "$CLI" check --json > "$RUN/check.json"; echo "exit=$?" > "$RUN/check.exit"
```

Capture the action and the resulting state: the JSON envelope, the exit code,
and the state of the database or migration files that proves the side effect
(`node -e` querying `sqlite_master` or `_kerflet_migrations` with
`node:sqlite`, or `ls migrations`). Do not trust the process exit alone and do
not edit tests or expectations to make a drive pass.

## Cleanup

```bash
bash .cursor/skills/verify-kerflet/scripts/cleanup.sh "$PROJECT"
```

This removes only the directory created by `new-project.sh` under
`examples/todo-sqlite/data/`. It never touches `artifacts/`. Never kill by
process name; the CLI exits on its own.

## Helpers

| Helper | Purpose |
| --- | --- |
| `scripts/cli-path.sh` | Prints the native path of the built CLI entry point for `node` |
| `scripts/new-project.sh <name>` | Creates an isolated project under `examples/todo-sqlite/data/`, prints its path |
| `scripts/doctor.sh` | Read-only readiness check described above |
| `scripts/cleanup.sh <dir>` | Removes one helper project directory, refuses paths outside `examples/todo-sqlite/data/` |

## Feature map

- [features/README.md](features/README.md)

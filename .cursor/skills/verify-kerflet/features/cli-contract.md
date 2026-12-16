# CLI contract and doctor

## Sub-features

- Commands: `check`, `migrate create`, `migrate apply`, `migrate status`,
  `doctor`. Flags: `--json`, `--offline` (check only), `--config <path>`,
  `--name <slug>` (migrate create only).
- Exit codes: 0 ok, 1 findings, 2 bad usage, 70 unexpected error.
- `--json` prints one envelope with the keys `ok`, `command`, `findings`,
  `info` in that order, and nothing else on stdout.
- Human output prints `ok  ...` on success and `error  CODE  message`, detail
  lines, `fix:`, `docs:` on findings.
- `doctor --json` reports `node`, `nodeOk`, `configPath`, `schemaPath`,
  `databasePath`, `databaseExists`, `migrationsDir`.

## How to get to it (user POV)

Run any command at a project root containing `kerflet.config.ts`, or pass
`--config path`. Exit code and stdout are the only contract scripts rely on.

## Driving it with the CLI

```bash
CLI="$(bash .cursor/skills/verify-kerflet/scripts/cli-path.sh)"
PROJECT="$(bash .cursor/skills/verify-kerflet/scripts/new-project.sh cli-contract)"
cd "$PROJECT"
node "$CLI" doctor --json
node "$CLI" nope; echo "exit=$?"                    # 2, usage on stderr
node "$CLI" migrate create --name x --offline; echo "exit=$?"  # 2
node "$CLI" check --config missing.ts --json; echo "exit=$?"   # 1, KRF5001
```

## Gotchas

- Bad usage prints to stderr and leaves stdout empty; findings go to stdout.
- `--offline` is only valid on `check`; `--name` is only valid on
  `migrate create` (and only required there).
- Config defaults resolve from the config file directory:
  `./src/db/schema.ts`, `./data/app.db`, `./migrations`.
- The JSON key order is stable (`ok`, `command`, `findings`, `info`) and
  snapshot tests assert it; do not reorder fields when editing output code.

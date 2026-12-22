# Schema to migrations

## Sub-features

- `kerflet migrate create --name <slug>` plans SQL from the schema, replays
  existing migrations in memory, diffs, and writes `migrations/NNNN_<slug>.sql`.
- Adding a nullable column or an index generates SQL and is deterministic.
- Dropping, renaming, or retyping a column fails with `KRF3005` and writes
  nothing; the hint points to a hand-written migration.
- Adding a NOT NULL column without a default fails with `KRF3008`.
- `kerflet migrate apply` runs pending files in one transaction and records
  checksums in `_kerflet_migrations`.
- `kerflet migrate status` prints applied, pending, and unknown versions.

## How to get to it (user POV)

Create a project with `src/db/schema.ts` and `kerflet.config.ts`, run
`migrate create`, edit the schema, run `migrate create` again, then apply.

## Driving it with the CLI

```bash
CLI="$(bash .cursor/skills/verify-kerflet/scripts/cli-path.sh)"
PROJECT="$(bash .cursor/skills/verify-kerflet/scripts/new-project.sh schema-migrations)"
cd "$PROJECT"
node "$CLI" migrate create --name init --json
node "$CLI" migrate apply --json
# add a column to src/db/schema.ts, then:
node "$CLI" migrate create --name add-users-nickname --json
node "$CLI" migrate apply --json
node "$CLI" migrate status --json
```

## Gotchas

- The project must sit inside `examples/todo-sqlite/data/` (or another folder
  whose ancestor has `node_modules/@mq-dev/kerflet`) so the schema import resolves.
  `new-project.sh` handles this.
- Schema files edited twice in the same process can hit module caching; the CLI
  runs as a fresh process per command, so always invoke it as a subprocess.
- `migrate create` exits 1 with `KRF3007` when the schema did not change. That
  is expected after the first run until you edit the schema.
- `migrate apply` needs `data/` to be creatable next to the config; the driver
  creates the database file and its directory.

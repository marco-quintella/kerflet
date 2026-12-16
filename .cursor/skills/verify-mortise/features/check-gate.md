# Check gate and fixes

## Sub-features

- `mortise check` validates the schema, migration numbering, replays every
  migration into an in-memory SQLite database, diffs replay against the schema,
  diffs the live database when it exists, and counts pending migrations.
- Findings carry `code`, `message`, `detail`, `hint`, `docs`, optional `file`.
- `--offline` skips live database checks; `--json` prints one envelope.
- `check` exits 0 when clean, 1 when it finds anything.
- The `hint` for `MTS3006` is the exact `migrate create` command that fixes the
  drift, and the `MTS3004` hint is `mortise migrate apply`.

## How to get to it (user POV)

After any change to `schema.ts` or `migrations/`, run `mortise check`. An agent
runs the hint command, applies, and runs `check` again until it exits 0.

## Driving it with the CLI

```bash
CLI="$(bash .cursor/skills/verify-mortise/scripts/cli-path.sh)"
PROJECT="$(bash .cursor/skills/verify-mortise/scripts/new-project.sh check-gate)"
cd "$PROJECT"
node "$CLI" migrate create --name init --json > /dev/null
node "$CLI" migrate apply --json > /dev/null
node "$CLI" check --json            # exit 0, ok true
# introduce drift: append a nullable column to users in src/db/schema.ts
node -e "
const fs=require('fs'); const p='src/db/schema.ts';
fs.writeFileSync(p, fs.readFileSync(p,'utf8').replace('\tname: text(),', '\tname: text(),\n\tnickname: text().nullable(),'));
"
node "$CLI" check --json            # exit 1, MTS3006, hint is the fix command
```

## Gotchas

- After creating a new migration but before applying it, `check` reports both
  `MTS3004` (pending) and `MTS3006` (live database is still on the old schema).
  Both clear after `migrate apply`.
- Before a new migration exists, the same schema drift can appear as two
  `MTS3006` findings: one from the replayed migrations and one from the live
  database, distinguished by `file`.
- A hand-edited database (raw `ALTER TABLE`) is reported as `MTS3006` with the
  database path in `file`. Mortise owns the database file.
- Editing a file that already ran gives `MTS3002` with `file` set to the
  migration filename; restore the file rather than renumbering.
- Third-party tables in the database show up as `extra table` drift.

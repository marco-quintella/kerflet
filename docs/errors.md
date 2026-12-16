# Error codes

Every finding and every runtime error carries a stable code. Messages are part of the public contract in v0.1. Agents match on the code, so a code never changes meaning.

URL pattern: `https://github.com/marco-quintella/mortise/blob/main/docs/errors.md#mts4001`

## JSON shape

CLI `--json` output and runtime errors share one shape.

```json
{
  "code": "MTS3006",
  "severity": "error",
  "message": "database differs from schema",
  "detail": ["missing column  users.bio  (text, nullable)"],
  "hint": "mortise migrate create --name add-users-bio",
  "docs": "https://github.com/marco-quintella/mortise/blob/main/docs/errors.md#mts3006",
  "file": "src/db/schema.ts",
  "line": 12
}
```

`file` and `line` appear when the finding has a source location. `detail` is an array of single-line facts.

## Schema: MTS1xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| MTS1001 | duplicate column name | Two columns in one table share a name. | Rename or remove one column. |
| MTS1002 | foreign key target not found | `references()` names a table that is not in the schema. | Pass the name of a table defined in the schema. |
| MTS1003 | index column not found | An index lists a column the table does not have. | Fix the name or add the column. |
| MTS1004 | default does not match column type | The default value cannot be stored in the column kind. | Use a value of the column kind, or remove `.default()`. |
| MTS1005 | table needs exactly one id column | Every table defines one `id.integer()` or `id.uuid()` column named `id`. | Add `id: id.integer()` or `id: id.uuid()`. |
| MTS1006 | json column needs a parser | `json()` requires a parser so stored values are validated. | Pass a parser: `json(parseSettings)`. |
| MTS1007 | invalid identifier | A table or column name has characters outside `[a-z_][a-z0-9_]*`. | Rename it. |

## Migrations: MTS3xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| MTS3001 | migration numbering has a gap | Files must run 0001 to N with no missing or repeated number. | Renumber the newer files to close the gap. |
| MTS3002 | applied migration was edited | A migration in `_mortise_migrations` has a different checksum than the file on disk. | Restore the file. Put new changes in a new migration. |
| MTS3003 | database is ahead of the repo | `_mortise_migrations` holds a version with no file in `migrations/`. | Restore the missing file or point at the right database. |
| MTS3004 | pending migrations | Files on disk are not applied to the configured database. | `mortise migrate apply` |
| MTS3005 | change needs a hand-written migration | The change drops or alters an existing table or column, and Mortise does not generate that SQL. | Write `migrations/NNNN_<slug>.sql` yourself, then run `mortise check`. |
| MTS3006 | database differs from schema | The schema replayed from migrations, or read from the live database, differs from `schema.ts`. | `mortise migrate create --name <slug>` |
| MTS3007 | no schema change | `migrate create` found nothing to change. | Edit the schema first. |
| MTS3008 | migration precondition failed | A NOT NULL column without a default would be added to a table with rows. | Add `.default()`, use `.nullable()`, or backfill in a second migration. |
| MTS3009 | migration failed | SQLite rejected a migration file during apply or replay. Nothing was applied. | Fix the SQL in the named file. |

`MTS3006` carries `detail` lines in a fixed format so an agent can parse them:

```
missing column   users.bio        (text, nullable)
extra column     users.legacy_id  (integer, not null)
missing index    posts_author_idx (authorId)
extra table      sessions         (4 columns)
type change      posts.views      integer -> text
```

## Runtime: MTS4xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| MTS4001 | empty where clause | `update` and `delete` need at least one condition. | Add a condition: `where: { id }`. |
| MTS4002 | nested with is not supported | v0.1 loads one relation level per query. | Load the second level with its own query. |
| MTS4003 | nested transaction | A transaction callback started another transaction. | Keep one `transaction()` call and pass `tx` down. |
| MTS4004 | row failed schema parse | A stored value does not match the declared column. | Fix the data or the schema. `detail` names the table, column, row id, and value. |
| MTS4005 | value failed validation | A write value does not match the column kind. | Pass a value of the column kind. `detail` names the column, expected type, and received value. |
| MTS4006 | empty update data | `update` needs at least one column to set. | Pass at least one column in `data`. |
| MTS4007 | constraint failed | SQLite rejected a write: unique, foreign key, or NOT NULL constraint. | Read the constraint named in `detail`. |
| MTS4008 | client used inside a transaction | `db` was called from inside a `transaction()` callback. | Call the query on `tx` instead of `db`. |

## Config: MTS5xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| MTS5001 | config file not found | No `mortise.config.ts` at the project root or at `--config`. | Create `mortise.config.ts` or pass `--config <path>`. |
| MTS5002 | config is invalid | A required field is missing or has the wrong type. | Fix the field named in `detail`. |
| MTS5003 | database not reachable | The database file cannot be opened or created. | Check the `database` path and its directory permissions. |
| MTS5004 | schema module failed to load | Importing the schema file threw. | Fix the error named in `detail`. |

## Rule for maintainers

A new finding needs a code, a row in this file, and a test that asserts the code, the hint, and the exit code. Delete a code only in a breaking release.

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
| <a id="mts1001"></a>MTS1001 | duplicate column name | Two columns in one table share a name. | Rename or remove one column. |
| <a id="mts1002"></a>MTS1002 | foreign key target not found | `references()` names a table that is not in the schema. | Pass the name of a table defined in the schema. |
| <a id="mts1003"></a>MTS1003 | index column not found | An index lists a column the table does not have. | Fix the name or add the column. |
| <a id="mts1004"></a>MTS1004 | default does not match column type | The default value cannot be stored in the column kind. | Use a value of the column kind, or remove `.default()`. |
| <a id="mts1005"></a>MTS1005 | table needs exactly one id column | Every table defines one `id.integer()` or `id.uuid()` column named `id`. | Add `id: id.integer()` or `id: id.uuid()`. |
| <a id="mts1006"></a>MTS1006 | json column needs a parser | `json()` requires a parser so stored values are validated. | Pass a parser: `json(parseSettings)`. |
| <a id="mts1007"></a>MTS1007 | invalid identifier | A table, column or index name does not match `[a-z_][a-zA-Z0-9_]*`. | Rename it. |
| <a id="mts1008"></a>MTS1008 | foreign key type mismatch | A referencing column kind does not match the target id kind. | Use `integer()` for integer ids and `text()` for uuid ids. |

## Migrations: MTS3xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| <a id="mts3001"></a>MTS3001 | migration numbering has a gap | Files must run 0001 to N with no missing or repeated number. | Renumber the newer files to close the gap. |
| <a id="mts3002"></a>MTS3002 | applied migration was edited | A migration in `_mortise_migrations` has a different checksum than the file on disk. | Restore the file. Put new changes in a new migration. |
| <a id="mts3003"></a>MTS3003 | database is ahead of the repo | `_mortise_migrations` holds a version with no file in `migrations/`. | Restore the missing file or point at the right database. |
| <a id="mts3004"></a>MTS3004 | pending migrations | Files on disk are not applied to the configured database. | `mortise migrate apply` |
| <a id="mts3005"></a>MTS3005 | change needs a hand-written migration | The change drops or alters an existing table or column, and Mortise does not generate that SQL. | Write `migrations/NNNN_<slug>.sql` yourself, then run `mortise check`. |
| <a id="mts3006"></a>MTS3006 | database differs from schema | The schema replayed from migrations, or read from the live database, differs from `schema.ts`. | `mortise migrate create --name <slug>` |
| <a id="mts3007"></a>MTS3007 | no schema change | `migrate create` found nothing to change. | Edit the schema first. |
| <a id="mts3008"></a>MTS3008 | migration precondition failed | A NOT NULL column without a default would be added to a table with rows. | Add `.default()`, use `.nullable()`, or backfill in a second migration. |
| <a id="mts3009"></a>MTS3009 | migration failed | SQLite rejected a migration file during apply or replay. Nothing was applied. | Fix the SQL in the named file. |

`MTS3006` carries `detail` lines in a fixed format so an agent can parse them:

```
missing column  users.bio         (text, nullable)
extra column    users.legacy_id   (integer, not null)
missing index   posts_author_idx  (authorId)
extra table     sessions          (4 columns)
type change     posts.views       integer -> text
```

## Runtime: MTS4xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| <a id="mts4001"></a>MTS4001 | empty where clause | `update` and `delete` need at least one condition. | Add a condition: `where: { id }`. |
| <a id="mts4002"></a>MTS4002 | nested with is not supported | v0.1 loads one relation level per query. | Load the second level with its own query. |
| <a id="mts4003"></a>MTS4003 | nested transaction | A transaction callback started another transaction. | Keep one `transaction()` call and pass `tx` down. |
| <a id="mts4004"></a>MTS4004 | row failed schema parse | A stored value does not match the declared column. | Fix the data or the schema. `detail` names the table, column, row id, and value. |
| <a id="mts4005"></a>MTS4005 | value failed validation | A write value does not match the column kind. | Pass a value of the column kind. `detail` names the column, expected type, and received value. |
| <a id="mts4006"></a>MTS4006 | empty update data | `update` needs at least one column to set. | Pass at least one column in `data`. |
| <a id="mts4007"></a>MTS4007 | constraint failed | SQLite rejected a write: unique, foreign key, or NOT NULL constraint. | Read the constraint named in `detail`. |
| <a id="mts4008"></a>MTS4008 | client used inside a transaction | `db` was called from inside a `transaction()` callback. | Call the query on `tx` instead of `db`. |
| <a id="mts4009"></a>MTS4009 | query failed | SQLite rejected a statement that is not a constraint failure. | Check the SQL statement and its parameters. |

## Config: MTS5xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| <a id="mts5001"></a>MTS5001 | config file not found | No `mortise.config.ts` at the project root or at `--config`. | Create `mortise.config.ts` or pass `--config <path>`. |
| <a id="mts5002"></a>MTS5002 | config is invalid | A required field is missing or has the wrong type. | Fix the field named in `detail`. |
| <a id="mts5003"></a>MTS5003 | database not reachable | The database file cannot be opened or created. | Check the `database` path and its directory permissions. |
| <a id="mts5004"></a>MTS5004 | schema module failed to load | Importing the schema file threw. | Fix the error named in `detail`. |

## Rule for maintainers

A new finding needs a code, a row in this file, and a test that asserts the code, the hint, and the exit code. Delete a code only in a breaking release.

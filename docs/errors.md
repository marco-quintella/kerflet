# Error codes

Every finding and every runtime error carries a stable code. Messages are part of the public contract in v0.1. Agents match on the code, so a code never changes meaning.

URL pattern: `https://github.com/marco-quintella/kerflet/blob/main/docs/errors.md#krf4001`

## JSON shape

CLI `--json` output and runtime errors share one shape.

```json
{
  "code": "KRF3006",
  "severity": "error",
  "message": "database differs from schema",
  "detail": ["missing column  users.bio  (text, nullable)"],
  "hint": "kerflet migrate create --name add-users-bio",
  "docs": "https://github.com/marco-quintella/kerflet/blob/main/docs/errors.md#krf3006",
  "file": "src/db/schema.ts",
  "line": 12
}
```

`file` and `line` appear when the finding has a source location. `detail` is an array of single-line facts.

## Schema: KRF1xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| <a id="krf1001"></a>KRF1001 | duplicate name | A column name repeats in one table, or a table name repeats or collides case-insensitively. | Rename or remove the duplicate column or table. |
| <a id="krf1002"></a>KRF1002 | foreign key target not found | `references()` names a table that is not in the schema. | Pass the name of a table defined in the schema. |
| <a id="krf1003"></a>KRF1003 | index column not found | An index lists a column the table does not have. | Fix the name or add the column. |
| <a id="krf1004"></a>KRF1004 | default does not match column type | The default value cannot be stored in the column kind. | Use a value of the column kind, or remove `.default()`. |
| <a id="krf1005"></a>KRF1005 | table needs exactly one id column | Every table defines one `id.integer()` or `id.uuid()` column named `id`. | Add `id: id.integer()` or `id: id.uuid()`. |
| <a id="krf1006"></a>KRF1006 | json column needs a parser | `json()` requires a parser so stored values are validated. | Pass a parser: `json(parseSettings)`. |
| <a id="krf1007"></a>KRF1007 | invalid identifier | A table, column or index name does not match `[a-z_][a-zA-Z0-9_]*`. | Rename it. |
| <a id="krf1008"></a>KRF1008 | foreign key type mismatch | A referencing column kind does not match the target id kind. | Use `integer()` for integer ids and `text()` for uuid ids. |
| <a id="krf1009"></a>KRF1009 | schema key does not match table name | The key in `defineSchema({ ... })` differs from the table name passed to `table()`. Duplicate table definitions report KRF1001 instead. | Use the table name as the `defineSchema` key. |
| <a id="krf1010"></a>KRF1010 | duplicate index name | An index name collides case-insensitively with another index or with a table name. SQLite table and index names share one database-wide namespace. | Rename the index or table so SQLite names are unique case-insensitively. |

## Migrations: KRF3xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| <a id="krf3001"></a>KRF3001 | migration numbering has a gap | Files must run 0001 to N with names `NNNN_slug.sql`, no missing or repeated number, and a slug matching `[a-z0-9][a-z0-9_-]*` in 1 to 64 characters. | Renumber the newer files to close the gap, or fix the file name. |
| <a id="krf3002"></a>KRF3002 | applied migration was edited | A migration in `_kerflet_migrations` has a different checksum than the file on disk. | Restore the file. Put new changes in a new migration. |
| <a id="krf3003"></a>KRF3003 | database is ahead of the repo | `_kerflet_migrations` holds a version with no file in `migrations/`. | Restore the missing file or point at the right database. |
| <a id="krf3004"></a>KRF3004 | pending migrations | Files on disk are not applied to the configured database. | `kerflet migrate apply` |
| <a id="krf3005"></a>KRF3005 | change needs a hand-written migration | The change drops or alters an existing table or column, and Kerflet does not generate that SQL. | Write `migrations/NNNN_<slug>.sql` yourself, then run `kerflet check`. |
| <a id="krf3006"></a>KRF3006 | database differs from schema | The schema replayed from migrations, or read from the live database, differs from `schema.ts`. | `kerflet migrate create --name <slug>` |
| <a id="krf3007"></a>KRF3007 | no schema change | `migrate create` found nothing to change. | Edit the schema first. |
| <a id="krf3008"></a>KRF3008 | migration precondition failed | A NOT NULL column without a default would be added to a table with rows. | Add `.default()`, use `.nullable()`, or backfill in a second migration. |
| <a id="krf3009"></a>KRF3009 | migration failed | The database rejected a migration file during apply or replay. Nothing was applied. | Fix the SQL in the named file. |
| <a id="krf3010"></a>KRF3010 | migration file could not be written | Creating a migration file failed at the filesystem, so nothing was written. | Check write permissions and the migrations directory path. |

`KRF3006` carries `detail` lines in a fixed format so an agent can parse them:

```
missing column  users.bio         (text, nullable)
extra column    users.legacy_id   (integer, not null)
missing index   posts_author_idx  (authorId)
extra table     sessions          (4 columns)
type change     posts.views       integer -> text
```

## Runtime: KRF4xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| <a id="krf4001"></a>KRF4001 | empty where clause | `update` and `delete` need at least one condition. | Add a condition: `where: { id }`. |
| <a id="krf4002"></a>KRF4002 | relation nesting is too deep | Queries load up to two relation levels per query. | Load the third level with its own query. |
| <a id="krf4003"></a>KRF4003 | nested transaction | `db.transaction` was called inside a transaction callback. | Call `tx.transaction` for a nested savepoint, or pass `tx` down. |
| <a id="krf4004"></a>KRF4004 | row failed schema parse | A stored value does not match the declared column. | Fix the data or the schema. `detail` names the table, column, expected type, received value, and the row id when `id` was selected. |
| <a id="krf4005"></a>KRF4005 | value failed validation | A write value does not match the column kind, `select` is invalid or combined with `with`, or `groupBy` keys, aggregates, `having`, `orderBy` or paging are invalid or collide. | Pass a value of the column kind; select valid columns/relations without `with`; or group by non-json columns with valid aggregates, numeric `having` predicates, order keys and paging. `detail` names the column, expected type, and received value. |
| <a id="krf4006"></a>KRF4006 | empty update data | `update` needs at least one column to set. | Pass at least one column in `data`. |
| <a id="krf4007"></a>KRF4007 | constraint failed | The database rejected a write: unique, foreign key, or NOT NULL constraint. | Read the constraint named in `detail`. |
| <a id="krf4008"></a>KRF4008 | client used inside a transaction | `db` was called from inside a `transaction()` callback. | Call the query on `tx` instead of `db`. |
| <a id="krf4009"></a>KRF4009 | query failed | The database rejected a statement that is not a constraint failure. | Check the SQL statement and its parameters. |

## Config: KRF5xxx

| Code | Message | Meaning | Fix |
| --- | --- | --- | --- |
| <a id="krf5001"></a>KRF5001 | config file not found | No `kerflet.config.ts` at the project root or at `--config`. | Create `kerflet.config.ts` or pass `--config <path>`. |
| <a id="krf5002"></a>KRF5002 | config is invalid | A required field is missing, has the wrong type, or a path escapes the project root. | Fix the field named in detail; keep `--config` and config paths inside the directory you run Kerflet from. |
| <a id="krf5003"></a>KRF5003 | database not reachable | The database file or PostgreSQL connection cannot be opened. | Check the `database` path, connection string, and permissions. |
| <a id="krf5004"></a>KRF5004 | schema module failed to load | Importing the schema file threw. | Fix the error named in `detail`. |
| <a id="krf5005"></a>KRF5005 | unsupported Node.js version | Kerflet requires Node 22.18 or newer on the 22 line, or Node 24 or newer. | Use Node 22.18+ on the 22 line, or Node 24+, and rerun. |

## Rule for maintainers

A new finding needs a code, a row in this file, and a test that asserts the code, the hint, and the exit code. Delete a code only in a breaking release.

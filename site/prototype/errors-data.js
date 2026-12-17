// Generated from docs/errors.md for the visual prototype only.
window.KERFLET_ERRORS = [
  {
    "code": "KRF1001",
    "slug": "krf1001",
    "message": "duplicate name",
    "meaning": "A column name repeats in one table, or a table name repeats or collides case-insensitively.",
    "fix": "Rename or remove the duplicate column or table.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1002",
    "slug": "krf1002",
    "message": "foreign key target not found",
    "meaning": "`references()` names a table that is not in the schema.",
    "fix": "Pass the name of a table defined in the schema.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1003",
    "slug": "krf1003",
    "message": "index column not found",
    "meaning": "An index lists a column the table does not have.",
    "fix": "Fix the name or add the column.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1004",
    "slug": "krf1004",
    "message": "default does not match column type",
    "meaning": "The default value cannot be stored in the column kind.",
    "fix": "Use a value of the column kind, or remove `.default()`.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1005",
    "slug": "krf1005",
    "message": "table needs exactly one id column",
    "meaning": "Every table defines one `id.integer()` or `id.uuid()` column named `id`.",
    "fix": "Add `id: id.integer()` or `id: id.uuid()`.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1006",
    "slug": "krf1006",
    "message": "json column needs a parser",
    "meaning": "`json()` requires a parser so stored values are validated.",
    "fix": "Pass a parser: `json(parseSettings)`.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1007",
    "slug": "krf1007",
    "message": "invalid identifier",
    "meaning": "A table, column or index name does not match `[a-z_][a-zA-Z0-9_]*`.",
    "fix": "Rename it.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1008",
    "slug": "krf1008",
    "message": "foreign key type mismatch",
    "meaning": "A referencing column kind does not match the target id kind.",
    "fix": "Use `integer()` for integer ids and `text()` for uuid ids.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1009",
    "slug": "krf1009",
    "message": "schema key does not match table name",
    "meaning": "The key in `defineSchema({ ... })` differs from the table name passed to `table()`. Duplicate table definitions report KRF1001 instead.",
    "fix": "Use the table name as the `defineSchema` key.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF1010",
    "slug": "krf1010",
    "message": "duplicate index name",
    "meaning": "An index name collides case-insensitively with another index or with a table name. SQLite table and index names share one database-wide namespace.",
    "fix": "Rename the index or table so SQLite names are unique case-insensitively.",
    "family": "schema",
    "familyLabel": "Schema"
  },
  {
    "code": "KRF3001",
    "slug": "krf3001",
    "message": "migration numbering has a gap",
    "meaning": "Files must run 0001 to N with names `NNNN_slug.sql`, no missing or repeated number, and a slug matching `[a-z0-9][a-z0-9_-]*` in 1 to 64 characters.",
    "fix": "Renumber the newer files to close the gap, or fix the file name.",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3002",
    "slug": "krf3002",
    "message": "applied migration was edited",
    "meaning": "A migration in `_kerflet_migrations` has a different checksum than the file on disk.",
    "fix": "Restore the file. Put new changes in a new migration.",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3003",
    "slug": "krf3003",
    "message": "database is ahead of the repo",
    "meaning": "`_kerflet_migrations` holds a version with no file in `migrations/`.",
    "fix": "Restore the missing file or point at the right database.",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3004",
    "slug": "krf3004",
    "message": "pending migrations",
    "meaning": "Files on disk are not applied to the configured database.",
    "fix": "`kerflet migrate apply`",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3005",
    "slug": "krf3005",
    "message": "change needs a hand-written migration",
    "meaning": "The change drops or alters an existing table or column, and Kerflet does not generate that SQL.",
    "fix": "Write `migrations/NNNN_<slug>.sql` yourself, then run `kerflet check`.",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3006",
    "slug": "krf3006",
    "message": "database differs from schema",
    "meaning": "The schema replayed from migrations, or read from the live database, differs from `schema.ts`.",
    "fix": "`kerflet migrate create --name <slug>`",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3007",
    "slug": "krf3007",
    "message": "no schema change",
    "meaning": "`migrate create` found nothing to change.",
    "fix": "Edit the schema first.",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3008",
    "slug": "krf3008",
    "message": "migration precondition failed",
    "meaning": "A NOT NULL column without a default would be added to a table with rows.",
    "fix": "Add `.default()`, use `.nullable()`, or backfill in a second migration.",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3009",
    "slug": "krf3009",
    "message": "migration failed",
    "meaning": "SQLite rejected a migration file during apply or replay. Nothing was applied.",
    "fix": "Fix the SQL in the named file.",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF3010",
    "slug": "krf3010",
    "message": "migration file could not be written",
    "meaning": "Creating a migration file failed at the filesystem, so nothing was written.",
    "fix": "Check write permissions and the migrations directory path.",
    "family": "migrations",
    "familyLabel": "Migrations"
  },
  {
    "code": "KRF4001",
    "slug": "krf4001",
    "message": "empty where clause",
    "meaning": "`update` and `delete` need at least one condition.",
    "fix": "Add a condition: `where: { id }`.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF4002",
    "slug": "krf4002",
    "message": "nested with is not supported",
    "meaning": "v0.1 loads one relation level per query.",
    "fix": "Load the second level with its own query.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF4003",
    "slug": "krf4003",
    "message": "nested transaction",
    "meaning": "A transaction callback started another transaction.",
    "fix": "Keep one `transaction()` call and pass `tx` down.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF4004",
    "slug": "krf4004",
    "message": "row failed schema parse",
    "meaning": "A stored value does not match the declared column.",
    "fix": "Fix the data or the schema. `detail` names the table, column, row id, and value.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF4005",
    "slug": "krf4005",
    "message": "value failed validation",
    "meaning": "A write value does not match the column kind.",
    "fix": "Pass a value of the column kind. `detail` names the column, expected type, and received value.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF4006",
    "slug": "krf4006",
    "message": "empty update data",
    "meaning": "`update` needs at least one column to set.",
    "fix": "Pass at least one column in `data`.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF4007",
    "slug": "krf4007",
    "message": "constraint failed",
    "meaning": "SQLite rejected a write: unique, foreign key, or NOT NULL constraint.",
    "fix": "Read the constraint named in `detail`.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF4008",
    "slug": "krf4008",
    "message": "client used inside a transaction",
    "meaning": "`db` was called from inside a `transaction()` callback.",
    "fix": "Call the query on `tx` instead of `db`.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF4009",
    "slug": "krf4009",
    "message": "query failed",
    "meaning": "SQLite rejected a statement that is not a constraint failure.",
    "fix": "Check the SQL statement and its parameters.",
    "family": "runtime",
    "familyLabel": "Runtime"
  },
  {
    "code": "KRF5001",
    "slug": "krf5001",
    "message": "config file not found",
    "meaning": "No `kerflet.config.ts` at the project root or at `--config`.",
    "fix": "Create `kerflet.config.ts` or pass `--config <path>`.",
    "family": "config",
    "familyLabel": "CLI & config"
  },
  {
    "code": "KRF5002",
    "slug": "krf5002",
    "message": "config is invalid",
    "meaning": "A required field is missing, has the wrong type, or a path escapes the project root.",
    "fix": "Fix the field named in detail; keep `--config` and config paths inside the directory you run Kerflet from.",
    "family": "config",
    "familyLabel": "CLI & config"
  },
  {
    "code": "KRF5003",
    "slug": "krf5003",
    "message": "database not reachable",
    "meaning": "The database file cannot be opened or created.",
    "fix": "Check the `database` path and its directory permissions.",
    "family": "config",
    "familyLabel": "CLI & config"
  },
  {
    "code": "KRF5004",
    "slug": "krf5004",
    "message": "schema module failed to load",
    "meaning": "Importing the schema file threw.",
    "fix": "Fix the error named in `detail`.",
    "family": "config",
    "familyLabel": "CLI & config"
  },
  {
    "code": "KRF5005",
    "slug": "krf5005",
    "message": "unsupported Node.js version",
    "meaning": "Kerflet requires Node 22.18 or newer on the 22 line, or Node 24 or newer.",
    "fix": "Use Node 22.18+ on the 22 line, or Node 24+, and rerun.",
    "family": "config",
    "familyLabel": "CLI & config"
  }
];

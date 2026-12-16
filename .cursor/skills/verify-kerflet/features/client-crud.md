# Client CRUD, relations, transactions

## Sub-features

- `createClient({ schema, database })` opens SQLite through `node:sqlite`.
- `insert`, `insertMany`, `findOne`, `findMany`, `update`, `delete` return
  parsed rows with branded ids and `Date` values for timestamp columns.
- `with: { relation: true }` loads one relation level with one extra query.
- `transaction(async (tx) => ...)` commits on resolve, rolls back on throw, and
  queues other operations until it settles. A `db` call inside the callback
  rejects with `KRF4008`; a nested transaction rejects with `KRF4003`.
- `update` and `delete` reject an empty `where` with `KRF4001`; `update`
  rejects empty `data` with `KRF4006`.
- Raw access is `db.sql\`... ${value}\`` which returns untyped values.

## How to get to it (user POV)

A user writes `src/script.ts` next to `src/db/schema.ts`, applies migrations,
and runs `node src/script.ts`. The example script inserts a user and todos,
updates one, reads them with the inverse relation, and prints JSON.

## Driving it with the CLI

```bash
CLI="$(bash .cursor/skills/verify-kerflet/scripts/cli-path.sh)"
PROJECT="$(bash .cursor/skills/verify-kerflet/scripts/new-project.sh client-crud)"
cd "$PROJECT"
node "$CLI" migrate create --name init --json > /dev/null
node "$CLI" migrate apply --json > /dev/null
node src/script.ts
```

Expected stdout is JSON with `user.id`, `user.email`, and three `todos`, each
with `title`, `done`, and `owner: "Ada"`.

## Gotchas

- The project needs `"type": "module"` in its nearest package.json for native
  TypeScript ESM. Inside `examples/todo-sqlite/data/` the example's package.json
  supplies it.
- `data/` is gitignored; a fresh helper project has no database until
  `migrate apply` runs.
- Timestamp filters take `Date` objects, and boolean columns take booleans.
  Integers or ISO strings are rejected with `KRF4005`.
- `with` loads one level only; nested `with` throws `KRF4002`.

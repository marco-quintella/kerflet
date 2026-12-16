# Todo example (SQLite)

A small todo app that exercises the whole v0.1 surface: two tables, a foreign
key, an index, four migrations, and a script that writes and reads through the
typed client.

```console
pnpm install
pnpm build
cd examples/todo-sqlite
npx kerflet migrate apply
npx kerflet check
node src/script.ts
```

`migrations/` shows the real workflow: `0001` creates `users`, `0002` creates
`todos`, `0003` adds an index, and `0004` adds the nullable `bio` column to
`users`. Run `npx kerflet migrate status` to see the ledger state.

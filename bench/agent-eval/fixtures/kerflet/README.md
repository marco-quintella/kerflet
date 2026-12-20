# Blog app

Small TypeScript blog data layer using Kerflet and SQLite.

- `src/db/schema.ts` is the schema.
- `migrations/` holds SQL migrations.
- `src/db.ts` opens a fresh database from the migration files.
- `src/seed.ts` has sample data helpers.
- `src/app.ts` has the application functions.

After changing the schema, run `npx kerflet migrate create --name <slug>`, then `npx kerflet migrate apply`, then `npx kerflet check`.

Useful calls in `src/app.ts`:

```ts
const rows = await db.posts.findMany({
	where: { authorId: 1, createdAt: { gte: from, lt: to } },
	orderBy: [{ createdAt: "desc" }, { title: "asc" }],
	limit: 10,
	with: { author: true },
});
const row = await db.posts.findOne({ where: { id: "..." } });
const changed = await db.posts.update({ where: { id: "..." }, data: { title: "New" } });
const removed = await db.posts.delete({ where: { id: "..." } });
await db.transaction(async (tx) => {
	await tx.posts.delete({ where: { authorId: 1 } });
	await tx.users.delete({ where: { id: 1 } });
});
```

`where` needs at least one condition on `update` and `delete`. `createdAt` filter values are `Date` objects.

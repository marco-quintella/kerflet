# Blog app

Small TypeScript blog data layer using `node:sqlite`.

- `schema.sql` holds the database schema.
- `src/db.ts` opens a fresh database and runs `schema.sql`.
- `src/seed.ts` has sample data helpers.
- `src/app.ts` has the application functions.

Run `npx tsc --noEmit` to type-check the project.

Useful calls in `src/app.ts`:

```ts
const rows = db.raw
	.prepare("SELECT title FROM posts WHERE \"authorId\" = ? ORDER BY createdAt DESC LIMIT ?")
	.all(authorId, limit) as Array<{ title: string }>;
const row = db.raw.prepare("SELECT meta FROM posts WHERE id = ?").get(postId);
const info = db.raw.prepare("UPDATE posts SET title = ? WHERE id = ?").run(title, postId);
const removed = db.raw.prepare("DELETE FROM posts WHERE id = ?").run(postId);
db.raw.exec("BEGIN");
db.raw.exec("COMMIT");
```

`createdAt` and `published` are stored as integers. `db.raw.prepare(...).run(...)` returns `{ changes }`.

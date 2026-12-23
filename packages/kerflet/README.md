# Kerflet

**The agent-friendly TypeScript ORM.** Schema, types, and migrations that fit, and fail loudly when they don't.

Kerflet is built for codebases that AI agents write and maintain. It derives row types from one schema module, checks migrations against a real database, and gives every failure a stable code and a fix.

## Install

Needs Node 22.18+ on the 22 line, or Node 24+, and ESM.

```console
npm install @mq-dev/kerflet
```

SQLite uses built-in `node:sqlite` and needs no runtime dependency. For PostgreSQL, install `pg` in the app and pass `dialect: "postgres"` with a `postgres://` URL.

## Quickstart

Create `src/db/schema.ts`:

```ts
import { defineSchema, table, id, text, integer, boolean, timestamp } from "@mq-dev/kerflet/schema";

export const users = table("users", {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	createdAt: timestamp().defaultNow(),
});

export const posts = table("posts", {
	id: id.uuid(),
	authorId: integer().references("users", { onDelete: "cascade" }),
	title: text(),
	published: boolean().default(false),
	createdAt: timestamp().defaultNow(),
});

export default defineSchema({ users, posts });
```

Create `kerflet.config.ts`:

```ts
import { defineConfig } from "@mq-dev/kerflet/config";

export default defineConfig({
	schema: "./src/db/schema.ts",
	database: "./data/app.db",
	migrations: "./migrations",
});
```

Create and apply the first migration, then check the database:

```console
npx kerflet migrate create --name create-tables
npx kerflet migrate apply
npx kerflet check
```

Use the client:

```ts
import { createClient } from "@mq-dev/kerflet";
import schema from "./db/schema.ts";

const db = createClient({ schema, database: "./data/app.db" });

const page = await db.posts.findMany({
	where: { published: true },
	orderBy: [{ createdAt: "desc" }],
	limit: 20,
	with: { author: true },
});

const titles = await db.posts.findMany({ select: { id: true, title: true } });
const withAuthors = await db.posts.findMany({
	select: {
		id: true,
		title: true,
		author: { select: { id: true, name: true } },
	},
});
const published = await db.posts.count({ where: { published: true } });
const total = await db.posts.sum({ column: "views" });
const byAuthor = await db.posts.groupBy({
	by: ["authorId"],
	aggregates: { rows: { count: true }, totalViews: { sum: "views" } },
	having: { rows: { gte: 2 } },
	orderBy: [{ totalViews: "desc" }, { authorId: "asc" }],
	limit: 10,
	offset: 0,
});
```

Transactions support nested savepoints through `tx.transaction`. Calling the outer `db` inside a transaction callback throws `KRF4008`; calling `db.transaction` inside a callback throws `KRF4003`.

## What it stops

- Columns that do not exist fail at `tsc` through schema-derived types.
- `update` and `delete` without `where` fail at compile time and `KRF4001`.
- Relations load explicitly with batched `with` or nested `select` trees, up to two levels; hidden join keys never leak into results or types.
- `kerflet check` replays migrations and reports drift with the command that fixes it.
- Bad stored values fail at the boundary with `KRF4004`; bad writes fail with `KRF4005`.
- Constraint failures wrap as `KRF4007`.

The full failure catalog and error reference live in the repository docs.

## Docs

- [README and full docs](https://github.com/marco-quintella/kerflet#readme)
- [Agent guide](https://github.com/marco-quintella/kerflet/blob/main/docs/llms.txt)
- [Design](https://github.com/marco-quintella/kerflet/blob/main/docs/design.md)
- [Errors](https://github.com/marco-quintella/kerflet/blob/main/docs/errors.md)
- [Failure modes](https://github.com/marco-quintella/kerflet/blob/main/docs/failure-modes.md)

## License

MIT. See [LICENSE](LICENSE).

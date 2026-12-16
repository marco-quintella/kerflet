<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/logo-dark.svg">
  <img src="assets/logo.svg" alt="Mortise" width="300">
</picture>

**The agent-friendly TypeScript ORM.** Schema, types, and migrations that fit, and fail loudly when they don't.

> Status: design phase. The v0.1 scope is published in [docs/v0.1-scope.md](docs/v0.1-scope.md) and open for feedback. There is no implementation code yet.

## What Mortise is

Mortise is an ORM for codebases that AI agents write and maintain. It makes three bets.

1. A small, explicit API gives an agent fewer wrong patterns to copy.
2. Types derived from one schema file turn drift into a compile error. There is no generate step, so there is no stale client.
3. One command, `mortise check`, replays every migration in a real SQLite database and reports every mismatch with the exact command that fixes it.

It does not compete on query features. It competes on how few silent failures an agent can ship.

## What it stops

| Mistake an agent makes | Gate |
| --- | --- |
| Uses a column that does not exist | `tsc` error from the schema-derived row type |
| Treats a nullable column as always set | `T \| null` in the type |
| Calls `update` or `delete` without `where` | Compile error, plus `MTS4001` at runtime |
| Loads relations in a loop | No lazy loading. `with` runs one batched query per relation |
| Shares a lookup for two tables' ids | Branded id types on row values |
| Edits the schema and forgets the migration | `mortise check` replays migrations and reports `MTS3006` |
| Edits a migration that already ran | Checksum ledger reports `MTS3002` |
| Writes bad data into a row | Boundary parse reports `MTS4004` with the column and row id |

The full list has 38 entries in [docs/failure-modes.md](docs/failure-modes.md). Each one names its gate and the release that ships it.

## What v0.1 looks like

Target API for v0.1. It is not implemented yet.

```ts
// src/db/schema.ts
import { defineSchema, table, id, text, integer, boolean, timestamp, index } from 'mortise-orm/schema';

export const users = table('users', {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	createdAt: timestamp().defaultNow(),
});

export const posts = table('posts', {
	id: id.uuid(),
	authorId: integer().references('users', { onDelete: 'cascade' }),
	title: text(),
	published: boolean().default(false),
	createdAt: timestamp().defaultNow(),
}, [index('posts_author_created_idx', ['authorId', 'createdAt'])]);

export default defineSchema({ users, posts });
```

```ts
// src/server.ts
import { createClient } from 'mortise-orm';
import schema from './db/schema.ts';

const db = createClient({ schema, database: './data/app.db' });

const page = await db.posts.findMany({
	where: { published: true },
	orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
	limit: 20,
	with: { author: true },
});
```

```console
$ mortise check
error  MTS3006  database differs from schema
  missing column   users.bio  (text, nullable)
  fix: mortise migrate create --name add-users-bio
```

v0.1 targets SQLite through built-in `node:sqlite`, Node 22.18 or newer, ESM, and zero runtime dependencies. PostgreSQL, nested relations, and upsert are planned for later.

## Docs

| Document | What it covers |
| --- | --- |
| [docs/v0.1-scope.md](docs/v0.1-scope.md) | In scope, out of scope, twelve PR units with dependencies and verification, acceptance criteria, risks |
| [docs/failure-modes.md](docs/failure-modes.md) | The 38 failure modes Mortise is designed to stop, with their gates |
| [docs/design.md](docs/design.md) | Data model, type contract, schema DSL, client API, CLI, migration format, determinism rules |
| [docs/errors.md](docs/errors.md) | Error codes `MTS1xxx` to `MTS5xxx` with messages and fixes |
| [brand/identity.md](brand/identity.md) | Name, voice, palette, mark |
| [brand/board.html](brand/board.html) | Visual brand board |

## Contributing

Until implementation starts, feedback on the scope and design goes in GitHub issues. Before contributing code, read [docs/v0.1-scope.md](docs/v0.1-scope.md) and [docs/design.md](docs/design.md). One pull request covers one unit from the plan.

## License

MIT. See [LICENSE](LICENSE).

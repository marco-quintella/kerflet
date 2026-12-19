import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createClient, createClientWithDriver } from "../../packages/kerflet/src/client/client.ts";
import type { Client } from "../../packages/kerflet/src/client/types.ts";
import { KerfletError } from "../../packages/kerflet/src/errors.ts";
import {
	boolean,
	defineSchema,
	enumOf,
	id,
	index,
	integer,
	json,
	table,
	text,
	timestamp,
} from "../../packages/kerflet/src/schema/index.ts";
import { openSqliteDriver } from "../../packages/kerflet/src/sqlite/driver.ts";
import {
	countingDriver,
	createDatabaseFromSchema,
	EXAMPLE_DIR,
	makeTempProject,
	type CountingDriver,
} from "../helpers.ts";

interface PostMeta {
	tags: string[];
}

const parseMeta = (raw: unknown): PostMeta => {
	if (typeof raw !== "object" || raw === null || !Array.isArray((raw as { tags?: unknown }).tags)) {
		throw new Error("meta must be { tags: string[] }");
	}
	return raw as PostMeta;
};

const schema = defineSchema({
	users: table("users", {
		id: id.integer(),
		email: text().unique(),
		name: text(),
		bio: text().nullable(),
		role: enumOf("admin", "member").default("member"),
		createdAt: timestamp().defaultNow(),
	}),
	posts: table(
		"posts",
		{
			id: id.uuid(),
			authorId: integer().references("users", { onDelete: "cascade" }),
			title: text(),
			published: boolean().default(false),
			views: integer().default(0),
			meta: json(parseMeta).nullable(),
			createdAt: timestamp().defaultNow(),
		},
		[index("posts_author_created_idx", ["authorId", "createdAt"])],
	),
});

type Db = Client<typeof schema>;

async function withDb<T>(fn: (context: { db: Db; spy: CountingDriver; path: string }) => Promise<T>): Promise<T> {
	mkdirSync(join(EXAMPLE_DIR, "data"), { recursive: true });
	const dir = mkdtempSync(join(EXAMPLE_DIR, "data", "bug-"));
	const path = join(dir, "app.db");
	createDatabaseFromSchema(path, schema.model);
	const spy = countingDriver(openSqliteDriver(path));
	const db = createClientWithDriver({ schema, database: path }, spy.driver);
	try {
		return await fn({ db, spy, path });
	} finally {
		await db.close().catch(() => undefined);
		rmSync(dir, { recursive: true, force: true });
	}
}

async function errorOf(promise: Promise<unknown>): Promise<KerfletError> {
	try {
		await promise;
	} catch (error) {
		if (error instanceof KerfletError) return error;
		throw error;
	}
	throw new Error("expected a KerfletError");
}

describe("agent bug guards (runtime)", () => {
	it("F06 enum column rejects unknown strings at the write boundary", async () => {
		await withDb(async ({ db }) => {
			const error = await errorOf(db.users.insert({ email: "a@example.com", name: "Ada", role: "owner" as never }));
			expect(error.code).toBe("KRF4005");
			expect(error.detail[0]).toBe("column users.role");
		});
	});

	it("F08 rows are parsed at the boundary and bad values raise KRF4004", async () => {
		await withDb(async ({ db, path }) => {
			const driver = openSqliteDriver(path);
			driver.run("INSERT INTO users (email, name, role, createdAt) VALUES (?, ?, ?, ?)", [
				"a@example.com",
				"Ada",
				"member",
				"not-a-timestamp",
			]);
			driver.close();
			const error = await errorOf(db.users.findMany());
			expect(error.code).toBe("KRF4004");
			expect(error.detail.join("\n")).toContain("column users.createdAt");
			expect(error.detail.join("\n")).toContain("row id");
		});
	});

	it("F09 with loads one relation level with a single extra query", async () => {
		await withDb(async ({ db, spy }) => {
			const user = await db.users.insert({ email: "a@example.com", name: "Ada" });
			await db.posts.insert({ authorId: user.id, title: "One" });
			await db.posts.insert({ authorId: user.id, title: "Two" });
			spy.queries.length = 0;
			const rows = await db.posts.findMany({ with: { author: true } });
			expect(rows).toHaveLength(2);
			expect(rows.every((row) => row.author?.name === "Ada")).toBe(true);
			expect(spy.queries).toHaveLength(2);
		});
	});

	it("F11 nested with loads two levels and rejects a third level with KRF4002", async () => {
		await withDb(async ({ db }) => {
			const user = await db.users.insert({ email: ["a", "example.com"].join("@"), name: "Ada" });
			await db.posts.insert({ authorId: user.id, title: "One" });
			const rows = await db.posts.findMany({ with: { author: { with: { posts: true } } } });
			expect(rows[0]?.author?.posts).toHaveLength(1);
			const error = await errorOf(
				db.posts.findMany({ with: { author: { with: { posts: { with: { author: true } } } } } as never }),
			);
			expect(error.code).toBe("KRF4002");
		});
	});

	it("F12 hostile filter values never enter the SQL text", async () => {
		await withDb(async ({ db, spy }) => {
			const hostile = "x'; DROP TABLE users; --";
			await db.users.findMany({ where: { email: hostile, name: { like: `%${hostile}%` } } });
			const sql = spy.queries.join("\n");
			expect(sql).not.toContain("DROP TABLE");
			expect(sql).not.toContain(hostile);
		});
	});

	it("F14 timestamp filters require Date at runtime and match by time", async () => {
		await withDb(async ({ db }) => {
			const user = await db.users.insert({ email: "a@example.com", name: "Ada" });
			await db.posts.insert({ authorId: user.id, title: "Old" });
			const found = await db.posts.findMany({
				where: { createdAt: { gte: new Date(Date.now() - 60_000) } },
				orderBy: [{ createdAt: "desc" }],
			});
			expect(found).toHaveLength(1);
			const error = await errorOf(
				db.posts.findMany({ where: { createdAt: "2026-01-01" } as never }),
			);
			expect(error.code).toBe("KRF4005");
		});
	});

	it("F15 update and delete reject a missing where with KRF4001", async () => {
		await withDb(async ({ db }) => {
			await db.users.insert({ email: "a@example.com", name: "Ada" });
			expect((await errorOf(db.users.update({ data: { name: "x" } } as never))).code).toBe("KRF4001");
			expect((await errorOf(db.users.delete({} as never))).code).toBe("KRF4001");
			expect(await db.users.findMany()).toHaveLength(1);
		});
	});

	it("F16 empty where passed through a variable still raises KRF4001", async () => {
		await withDb(async ({ db }) => {
			await db.users.insert({ email: "a@example.com", name: "Ada" });
			const empty = {};
			expect((await errorOf(db.users.update({ where: empty as never, data: { name: "x" } }))).code).toBe("KRF4001");
			expect((await errorOf(db.users.delete({ where: empty as never }))).code).toBe("KRF4001");
		});
	});

	it("F17 a throw inside transaction() rolls back every write", async () => {
		await withDb(async ({ db }) => {
			await expect(
				db.transaction(async (tx) => {
					await tx.users.insert({ email: "a@example.com", name: "Ada" });
					throw new Error("stop");
				}),
			).rejects.toThrow("stop");
			expect(await db.users.findMany()).toHaveLength(0);
		});
	});

	it("F18 a transaction inside a transaction raises KRF4003", async () => {
		await withDb(async ({ db }) => {
			expect((await errorOf(db.transaction(async () => db.transaction(async () => 1)))).code).toBe("KRF4003");
		});
	});

	it("F19 db inside a transaction callback raises KRF4008 and rolls back", async () => {
		await withDb(async ({ db }) => {
			const error = await errorOf(
				db.transaction(async (tx) => {
					await tx.users.insert({ email: "a@example.com", name: "Ada" });
					await db.users.findMany();
				}),
			);
			expect(error.code).toBe("KRF4008");
			expect(await db.users.findMany()).toHaveLength(0);
		});
	});

	it("F20 runtime value shapes are validated on writes", async () => {
		await withDb(async ({ db }) => {
			expect((await errorOf(db.posts.insert({ authorId: 1, title: "x", views: 1.5 }))).code).toBe("KRF4005");
			expect((await errorOf(db.posts.insert({ id: "NOPE", authorId: 1, title: "x" } as never))).code).toBe("KRF4005");
			expect(
				(await errorOf(db.users.insert({ email: "a@example.com", name: "Ada", createdAt: new Date("nope") }))).code,
			).toBe("KRF4005");
		});
	});

	it("F21 json columns validate writes and reads through their parser", async () => {
		await withDb(async ({ db, path }) => {
			const user = await db.users.insert({ email: "a@example.com", name: "Ada" });
			const badWrite = await errorOf(
				db.posts.insert({ authorId: user.id, title: "x", meta: { tags: "no" } as never }),
			);
			expect(badWrite.code).toBe("KRF4005");
			const good = await db.posts.insert({ authorId: user.id, title: "x", meta: { tags: ["a"] } });
			expect(good.meta).toEqual({ tags: ["a"] });
			const driver = openSqliteDriver(path);
			driver.run("UPDATE posts SET meta = ? WHERE id = ?", ["{broken", good.id]);
			driver.close();
			expect((await errorOf(db.posts.findOne({ where: { id: good.id } }))).code).toBe("KRF4004");
			const badSchema = () =>
				defineSchema({
					bad: table("bad", { id: id.integer(), meta: json(undefined as never) }),
				});
			expect(() => badSchema()).toThrowError(/json column needs a parser/);
		});
	});

	it("F22 insertMany is atomic and batches many rows in one transaction", async () => {
		await withDb(async ({ db }) => {
			const rows = Array.from({ length: 1200 }, (_, index) => ({
				email: `u${index}@example.com`,
				name: `U${index}`,
			}));
			expect(await db.users.insertMany(rows)).toHaveLength(1200);
			await expect(
				db.users.insertMany([
					{ email: "ok@example.com", name: "Ok" },
					{ email: "bad@example.com", name: "Bad", role: "owner" as never },
				]),
			).rejects.toMatchObject({ code: "KRF4005" });
			expect(await db.users.findMany({ where: { email: "ok@example.com" } })).toHaveLength(0);
			expect(await db.users.findMany()).toHaveLength(1200);
		});
	});

	it("F23 raw sql returns untyped values and binds parameters", async () => {
		await withDb(async ({ db }) => {
			const user = await db.users.insert({ email: "a@example.com", name: "Ada" });
			await db.posts.insert({ authorId: user.id, title: "Raw" });
			const raw = (await db.sql`SELECT published FROM posts WHERE authorId = ${user.id}`.all())[0] as {
				published: unknown;
			};
			expect(raw.published).toBe(0);
			const typed = await db.posts.findOne({ where: { authorId: user.id } });
			expect(typed?.published).toBe(false);
		});
	});

	it("F24 empty update data raises KRF4006", async () => {
		await withDb(async ({ db }) => {
			await db.users.insert({ email: "a@example.com", name: "Ada" });
			const empty = {};
			const error = await errorOf(db.users.update({ where: { id: 1 }, data: empty as never }));
			expect(error.code).toBe("KRF4006");
		});
	});

	it("F35 a legacy or hand-edited row that breaks its column type raises KRF4004", async () => {
		await withDb(async ({ db, path }) => {
			const user = await db.users.insert({ email: "a@example.com", name: "Ada" });
			const post = await db.posts.insert({ authorId: user.id, title: "Legacy" });
			const driver = openSqliteDriver(path);
			driver.run("UPDATE posts SET published = ? WHERE id = ?", [7, post.id]);
			driver.close();
			const error = await errorOf(db.posts.findOne({ where: { id: post.id } }));
			expect(error.code).toBe("KRF4004");
			expect(error.detail.join(" ")).toContain("posts.published");
		});
	});

	it("F36 an unreachable database path raises KRF5003", () => {
		const project = makeTempProject();
		try {
			const directoryAsDatabase = join(project.dir, "src");
			let error: KerfletError | undefined;
			try {
				createClient({ schema, database: directoryAsDatabase });
			} catch (caught) {
				error = caught as KerfletError;
			}
			expect(error?.code).toBe("KRF5003");
			expect(error?.hint).toContain("database path");
		} finally {
			project.cleanup();
		}
	});
});

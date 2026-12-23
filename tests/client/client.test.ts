import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createClientWithDriver } from "../../packages/kerflet/src/client/client.ts";
import type { Client } from "../../packages/kerflet/src/client/types.ts";
import { KerfletError } from "../../packages/kerflet/src/errors.ts";
import { boolean, defineSchema, enumOf, id, index, integer, json, real, table, text, timestamp } from "../../packages/kerflet/src/schema/index.ts";
import { openSqliteDriver } from "../../packages/kerflet/src/sqlite/driver.ts";
import {
	countingDriver,
	createDatabaseFromSchema,
	EXAMPLE_DIR,
	makeTempProject,
	type CountingDriver,
} from "../helpers.ts";

const parsePostMeta = (raw: unknown): { tags: string[] } => {
	if (
		typeof raw !== "object" ||
		raw === null ||
		!Array.isArray((raw as { tags?: unknown }).tags)
	) {
		throw new Error("post meta must be { tags: string[] }");
	}
	return raw as { tags: string[] };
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
			reviewerId: integer().nullable().references("users", { relation: "reviewer", inverse: "reviewedPosts" }),
			title: text(),
			rating: real().nullable(),
			views: integer().nullable(),
			published: boolean().default(false),
			meta: json(parsePostMeta).nullable(),
			createdAt: timestamp().defaultNow(),
		},
		[index("posts_author_created_idx", ["authorId", "createdAt"])],
	),
});

type Db = Client<typeof schema>;

const testEmail = (local: string): string => `${local}@example.com`;

async function withClient<T>(fn: (context: { db: Db; spy: CountingDriver }) => Promise<T>): Promise<T> {
	mkdirSync(join(EXAMPLE_DIR, "data"), { recursive: true });
	const dir = mkdtempSync(join(EXAMPLE_DIR, "data", "client-"));
	const path = join(dir, "app.db");
	createDatabaseFromSchema(path, schema.model);
	const spy = countingDriver(openSqliteDriver(path));
	const db = createClientWithDriver({ schema, database: path }, spy.driver);
	try {
		return await fn({ db, spy });
	} finally {
		await db.close().catch(() => undefined);
		rmSync(dir, { recursive: true, force: true });
	}
}

async function rejectsWithCode(promise: Promise<unknown>, code: string): Promise<KerfletError> {
	try {
		await promise;
	} catch (error) {
		if (error instanceof KerfletError) {
			expect(error.code).toBe(code);
			expect(error.hint).not.toBe("");
			return error;
		}
		throw error;
	}
	throw new Error(`expected rejection with ${code}`);
}

async function seed(db: Db): Promise<{ adaId: number; bobId: number }> {
	const ada = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
	const bob = await db.users.insert({ email: testEmail("bob"), name: "Bob", role: "admin" });
	await db.posts.insert({ authorId: ada.id, title: "First", views: 10 });
	await db.posts.insert({ authorId: ada.id, title: "Second", published: true, views: 5 });
	await db.posts.insert({ authorId: bob.id, title: "Third" });
	return { adaId: ada.id, bobId: bob.id };
}

describe("client runtime", () => {
	it("runs the full CRUD lifecycle with defaults, brands and parsed rows", async () => {
		await withClient(async ({ db }) => {
			const user = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			expect(typeof user.id).toBe("number");
			expect(user.role).toBe("member");
			expect(user.bio).toBeNull();
			expect(user.createdAt).toBeInstanceOf(Date);

			const post = await db.posts.insert({ authorId: user.id, title: "Hello" });
			expect(post.id).toMatch(/^[0-9a-f-]{36}$/);
			expect(post.published).toBe(false);

			const found = await db.posts.findOne({ where: { id: post.id } });
			expect(found?.title).toBe("Hello");

			const updated = await db.posts.update({ where: { id: post.id }, data: { published: true } });
			expect(updated).toHaveLength(1);
			expect(updated[0]?.published).toBe(true);

			const removed = await db.posts.delete({ where: { id: post.id } });
			expect(removed).toHaveLength(1);
			expect(await db.posts.findMany()).toHaveLength(0);
		});
	});

	it("filters, orders and pages deterministically", async () => {
		await withClient(async ({ db }) => {
			const { adaId } = await seed(db);
			const page = await db.posts.findMany({
				where: { authorId: adaId },
				orderBy: [{ createdAt: "desc" }, { id: "asc" }],
				limit: 1,
				offset: 1,
			});
			expect(page).toHaveLength(1);
			const all = await db.posts.findMany({ where: { authorId: adaId }, orderBy: [{ title: "asc" }] });
			expect(all.map((row) => row.title)).toEqual(["First", "Second"]);

			const like = await db.users.findMany({ where: { email: { like: "ada%" } } });
			expect(like.map((row) => row.name)).toEqual(["Ada"]);
			const or = await db.users.findMany({ where: { or: [{ name: "Ada" }, { role: "admin" }] }, orderBy: [{ id: "asc" }] });
			expect(or.map((row) => row.name)).toEqual(["Ada", "Bob"]);
			const none = await db.users.findMany({ where: { id: { in: [] } } });
			expect(none).toEqual([]);
			const missing = await db.users.findOne({ where: { id: 999 } });
			expect(missing).toBeNull();
		});
	});

	it("counts all rows, filtered rows and rows in a transaction", async () => {
		await withClient(async ({ db }) => {
			const { adaId } = await seed(db);
			expect(await db.posts.count()).toBe(3);
			expect(await db.users.count()).toBe(2);
			expect(await db.posts.count({ where: { authorId: adaId } })).toBe(2);
			expect(await db.posts.count({ where: { published: true } })).toBe(1);
			expect(await db.posts.count({ where: { authorId: 999 } })).toBe(0);

			await rejectsWithCode(db.users.count({ where: {} as never }), "KRF4001");
			await rejectsWithCode(db.users.count({ where: { nope: 1 } as never }), "KRF4005");
			await rejectsWithCode(db.users.count(null as never), "KRF4001");

			const txCount = await db.transaction(async (tx) => {
				await tx.posts.insert({ authorId: adaId, title: "Fourth" });
				return tx.posts.count({ where: { authorId: adaId } });
			});
			expect(txCount).toBe(3);
			expect(await db.posts.count()).toBe(4);
		});
	});

	it("aggregates numeric columns with sum and avg inside and outside transactions", async () => {
		await withClient(async ({ db }) => {
			const { adaId, bobId } = await seed(db);
			expect(await db.posts.sum({ column: "views" })).toBe(15);
			expect(await db.posts.avg({ column: "views" })).toBe(7.5);
			expect(await db.posts.sum({ column: "views", where: { authorId: adaId } })).toBe(15);
			expect(await db.posts.avg({ column: "views", where: { authorId: adaId } })).toBe(7.5);
			expect(await db.posts.sum({ column: "views", where: { published: true } })).toBe(5);
			expect(await db.posts.sum({ column: "views", where: { authorId: bobId } })).toBeNull();
			expect(await db.posts.avg({ column: "views", where: { authorId: bobId } })).toBeNull();
			expect(await db.posts.sum({ column: "views", where: { authorId: 999 } })).toBeNull();
			expect(await db.posts.avg({ column: "views", where: { authorId: 999 } })).toBeNull();

			await rejectsWithCode(db.posts.sum(null as never), "KRF4001");
			await rejectsWithCode(db.posts.avg("views" as never), "KRF4001");
			await rejectsWithCode(db.posts.sum([] as never), "KRF4001");
			const unknown = await rejectsWithCode(db.posts.sum({ column: "nope" as never }), "KRF4005");
			expect(unknown.detail.join(" ")).toContain("column posts.nope");
			const nonNumeric = await rejectsWithCode(db.posts.avg({ column: "title" as never }), "KRF4005");
			expect(nonNumeric.detail.join(" ")).toContain("column posts.title");
			expect(nonNumeric.detail.join(" ")).toContain("numeric");

			const txSum = await db.transaction(async (tx) => {
				await tx.posts.insert({ authorId: adaId, title: "Fourth", views: 20 });
				const innerAvg = await tx.transaction(async (inner) => inner.posts.avg({ column: "views" }));
				expect(innerAvg).toBeCloseTo(35 / 3);
				return tx.posts.sum({ column: "views" });
			});
			expect(txSum).toBe(35);
			expect(await db.posts.sum({ column: "views" })).toBe(35);
		});
	});

	it("groups rows with named count, sum and avg aggregates, null handling and where filters", async () => {
		await withClient(async ({ db }) => {
			expect(
				await db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
				}),
			).toEqual([]);

			const { adaId, bobId } = await seed(db);
			const grouped = await db.posts.groupBy({
				by: ["authorId"],
				aggregates: {
					rows: { count: true },
					total: { sum: "views" },
					average: { avg: "views" },
				},
			});
			expect(grouped.toSorted((a, b) => a.authorId - b.authorId)).toEqual([
				{ authorId: adaId, rows: 2, total: 15, average: 7.5 },
				{ authorId: bobId, rows: 1, total: null, average: null },
			]);
			expect(Object.keys(grouped[0]!).toSorted()).toEqual(["authorId", "average", "rows", "total"]);

			const filtered = await db.posts.groupBy({
				by: ["authorId"],
				aggregates: { rows: { count: true }, total: { sum: "views" } },
				where: { authorId: adaId },
			});
			expect(filtered).toEqual([{ authorId: adaId, rows: 2, total: 15 }]);
			expect(
				await db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
					where: { authorId: 999 },
				}),
			).toEqual([]);

			await db.posts.insert({ authorId: bobId, title: "Mixed", views: 0 });
			const mixed = await db.posts.groupBy({
				by: ["authorId"],
				aggregates: { rows: { count: true }, total: { sum: "views" }, average: { avg: "views" } },
				where: { authorId: bobId },
			});
			expect(mixed).toEqual([{ authorId: bobId, rows: 2, total: 0, average: 0 }]);
		});
	});

	it("groups by multiple columns, nullable keys and decodes group key codecs", async () => {
		await withClient(async ({ db }) => {
			const { adaId, bobId } = await seed(db);
			const byPublished = await db.posts.groupBy({
				by: ["authorId", "published"],
				aggregates: { rows: { count: true }, total: { sum: "views" }, average: { avg: "views" } },
			});
			expect(
				byPublished.toSorted((a, b) => (a.authorId - b.authorId) || (Number(a.published) - Number(b.published))),
			).toEqual([
				{ authorId: adaId, published: false, rows: 1, total: 10, average: 10 },
				{ authorId: adaId, published: true, rows: 1, total: 5, average: 5 },
				{ authorId: bobId, published: false, rows: 1, total: null, average: null },
			]);

			await db.users.insert({ email: testEmail("carol"), name: "Carol", bio: "Carol bio" });
			const byBio = await db.users.groupBy({
				by: ["bio"],
				aggregates: { n: { count: true } },
			});
			expect(byBio).toHaveLength(2);
			expect(byBio.find((row) => row.bio === null)).toEqual({ bio: null, n: 2 });
			expect(byBio.find((row) => row.bio === "Carol bio")).toEqual({ bio: "Carol bio", n: 1 });

			const created = new Date("2024-01-02T03:04:05.000Z");
			const dated = await db.posts.insert({
				authorId: adaId,
				title: "Dated",
				views: 4,
				createdAt: created,
			});
			const byKey = await db.posts.groupBy({
				by: ["id", "createdAt"],
				aggregates: { n: { count: true }, total: { sum: "views" } },
			});
			const datedRow = byKey.find((row) => row.id === dated.id);
			expect(datedRow).toBeDefined();
			expect(datedRow!.createdAt).toBeInstanceOf(Date);
			expect(datedRow!.createdAt.getTime()).toBe(created.getTime());
			expect(datedRow!.n).toBe(1);
			expect(datedRow!.total).toBe(4);
			expect(Object.keys(datedRow!).toSorted()).toEqual(["createdAt", "id", "n", "total"]);
		});
	});

	it("runs groupBy inside transactions and nested savepoints", async () => {
		await withClient(async ({ db }) => {
			const { adaId, bobId } = await seed(db);
			const result = await db.transaction(async (tx) => {
				await tx.posts.insert({ authorId: adaId, title: "Fourth", views: 20 });
				const inner = await tx.transaction(async (innerTx) => {
					await innerTx.posts.insert({ authorId: bobId, title: "Fifth", views: 5 });
					return innerTx.posts.groupBy({
						by: ["authorId"],
						aggregates: { rows: { count: true }, total: { sum: "views" } },
					});
				});
				const outer = await tx.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true }, total: { sum: "views" } },
				});
				return { inner, outer };
			});
			const expected = [
				{ authorId: adaId, rows: 3, total: 35 },
				{ authorId: bobId, rows: 2, total: 5 },
			];
			expect(result.inner.toSorted((a, b) => a.authorId - b.authorId)).toEqual(expected);
			expect(result.outer.toSorted((a, b) => a.authorId - b.authorId)).toEqual(expected);
			expect(
				(await db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true }, total: { sum: "views" } },
				})).toSorted((a, b) => a.authorId - b.authorId),
			).toEqual(expected);
		});
	});

	it("rejects invalid groupBy arguments, keys, aggregates and collisions with KRF4005", async () => {
		await withClient(async ({ db }) => {
			const reject = async (args: unknown, detail: string): Promise<KerfletError> => {
				const error = await rejectsWithCode(db.posts.groupBy(args as never), "KRF4005");
				expect(error.detail.join(" ")).toContain(detail);
				expect(error.hint).not.toBe("");
				return error;
			};
			await reject(null, "argument object");
			await reject("by", "argument object");
			await reject([], "argument object");
			await reject({}, "expected by to be an array");
			await reject({ by: "authorId", aggregates: { rows: { count: true } } }, "expected by to be an array");
			await reject({ by: [], aggregates: { rows: { count: true } } }, "at least one group key");
			await reject({ by: ["nope"], aggregates: { rows: { count: true } } }, "posts.nope");
			await reject({ by: ["meta"], aggregates: { rows: { count: true } } }, "json");
			await reject({ by: ["authorId", "authorId"], aggregates: { rows: { count: true } } }, "duplicate");
			await reject({ by: ["authorId", 1], aggregates: { rows: { count: true } } }, "column name strings");
			await reject({ by: ["authorId"] }, "aggregates");
			await reject({ by: ["authorId"], aggregates: null }, "aggregates");
			await reject({ by: ["authorId"], aggregates: [] }, "aggregates");
			await reject({ by: ["authorId"], aggregates: {} }, "at least one aggregate");
			await reject(
				{ by: ["authorId"], aggregates: { authorId: { count: true } } },
				"collides",
			);
			await reject({ by: ["authorId"], aggregates: { rows: null } }, "aggregate rows");
			await reject({ by: ["authorId"], aggregates: { rows: [] } }, "aggregate rows");
			await reject({ by: ["authorId"], aggregates: { rows: {} } }, "exactly one");
			await reject(
				{ by: ["authorId"], aggregates: { rows: { count: true, sum: "views" } } },
				"exactly one",
			);
			await reject(
				{ by: ["authorId"], aggregates: { rows: { count: true, extra: true } } },
				"exactly one",
			);
			await reject(
				{ by: ["authorId"], aggregates: { rows: { count: false } } },
				"count to be true",
			);
			await reject(
				{ by: ["authorId"], aggregates: { rows: { count: 1 } } },
				"count to be true",
			);
			const nonNumeric = await reject(
				{ by: ["authorId"], aggregates: { rows: { sum: "title" } } },
				"posts.title",
			);
			expect(nonNumeric.detail.join(" ")).toContain("numeric");
			await reject({ by: ["authorId"], aggregates: { rows: { sum: "nope" } } }, "posts.nope");
			await reject({ by: ["authorId"], aggregates: { rows: { avg: "title" } } }, "posts.title");
			await reject(
				{ by: ["authorId"], aggregates: { rows: { sum: "views", avg: "views" } } },
				"exactly one",
			);
			await reject(
				{ by: ["authorId"], aggregates: { rows: { sum: 1 } } },
				"expected sum to be a column name",
			);
			await reject(
				{ by: ["authorId"], aggregates: { rows: { avg: true } } },
				"expected avg to be a column name",
			);
			await reject(
				{ by: ["authorId"], aggregates: { rows: { min: "views" } } },
				"one of count, sum or avg",
			);
			for (const key of ["with", "select", "distinct"]) {
				await reject(
					{
						by: ["authorId"],
						aggregates: { rows: { count: true } },
						[key]: true,
					},
					`does not accept ${key}`,
				);
			}
			await rejectsWithCode(
				db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
					where: { nope: 1 } as never,
				}),
				"KRF4005",
			);
			await rejectsWithCode(
				db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
					where: {} as never,
				}),
				"KRF4001",
			);
		});
	});

	it("selects exact table columns and parses their codecs on findMany and findOne", async () => {
		await withClient(async ({ db }) => {
			const user = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			const post = await db.posts.insert({
				authorId: user.id,
				title: "First",
				views: 3,
				meta: { tags: ["a"] },
			});
			const rows = await db.posts.findMany({
				where: { id: post.id },
				select: {
					title: true,
					views: true,
					published: true,
					meta: true,
					createdAt: true,
				},
			});
			expect(rows).toHaveLength(1);
			const row = rows[0]!;
			expect(Object.keys(row).toSorted()).toEqual([
				"createdAt",
				"meta",
				"published",
				"title",
				"views",
			]);
			expect(row.title).toBe("First");
			expect(row.views).toBe(3);
			expect(row.published).toBe(false);
			expect(row.meta).toEqual({ tags: ["a"] });
			expect(row.createdAt).toBeInstanceOf(Date);
			expect("id" in row).toBe(false);
			expect("authorId" in row).toBe(false);

			const nullable = await db.posts.findOne({
				where: { id: post.id },
				select: { id: true, views: true },
			});
			expect(nullable).not.toBeNull();
			expect(Object.keys(nullable!).toSorted()).toEqual(["id", "views"]);
			expect(nullable!.id).toBe(post.id);
			expect(nullable!.views).toBe(3);

			const emptyViews = await db.posts.insert({
				authorId: user.id,
				title: "No views",
			});
			const withNullViews = await db.posts.findOne({
				where: { id: emptyViews.id },
				select: { title: true, views: true, meta: true },
			});
			expect(withNullViews).toEqual({ title: "No views", views: null, meta: null });

			expect(
				await db.posts.findMany({ where: { title: "missing" }, select: { id: true } }),
			).toEqual([]);
			expect(
				await db.posts.findOne({ where: { title: "missing" }, select: { id: true } }),
			).toBeNull();
		});
	});

	it("select filters, sorts and pages on unselected columns and runs in a transaction", async () => {
		await withClient(async ({ db }) => {
			const { adaId } = await seed(db);
			const page = await db.posts.findMany({
				where: { authorId: adaId, published: false },
				orderBy: [{ views: "desc" }],
				limit: 1,
				offset: 0,
				select: { title: true },
			});
			expect(page).toEqual([{ title: "First" }]);

			const ordered = await db.posts.findMany({
				where: { authorId: adaId },
				orderBy: [{ title: "desc" }],
				select: { views: true },
			});
			expect(ordered).toEqual([{ views: 5 }, { views: 10 }]);

			const txRows = await db.transaction(async (tx) => {
				await tx.posts.insert({
					authorId: adaId,
					title: "Fourth",
					published: true,
					views: 20,
				});
				return tx.posts.findMany({
					where: { published: true },
					orderBy: [{ views: "desc" }],
					select: { title: true, published: true },
				});
			});
			expect(txRows).toEqual([
				{ title: "Fourth", published: true },
				{ title: "Second", published: true },
			]);
		});
	});

	it("rejects invalid select and select combined with with with KRF4005", async () => {
		await withClient(async ({ db }) => {
			const { adaId } = await seed(db);
			await rejectsWithCode(
				db.posts.findMany({ select: { title: true }, with: { author: true } } as never),
				"KRF4005",
			);
			await rejectsWithCode(
				db.posts.findOne({
					where: { id: "missing" },
					select: { title: true },
					with: { author: true },
				} as never),
				"KRF4005",
			);
			const empty = await rejectsWithCode(db.posts.findMany({ select: {} } as never), "KRF4005");
			expect(empty.detail.join(" ")).toContain("at least one");
			const unknown = await rejectsWithCode(
				db.posts.findMany({ select: { nope: true } } as never),
				"KRF4005",
			);
			expect(unknown.detail.join(" ")).toContain("posts.nope");
			for (const value of [false, undefined, "yes", 1]) {
				const invalid = await rejectsWithCode(
					db.posts.findMany({ select: { title: value } } as never),
					"KRF4005",
				);
				expect(invalid.detail.join(" ")).toContain("posts.title");
				expect(invalid.detail.join(" ")).toContain("expected true");
				expect(invalid.hint).not.toBe("");
			}
			const notObject = await rejectsWithCode(
				db.posts.findMany({ select: ["title"] } as never),
				"KRF4005",
			);
			expect(notObject.detail.join(" ")).toContain("select");
			expect(await db.posts.findMany({ where: { authorId: adaId }, select: undefined })).toHaveLength(2);
			expect(
				await db.posts.findMany({
					where: { authorId: adaId },
					select: undefined,
					with: { author: true },
				}),
			).toHaveLength(2);
		});
	});

	it("raises KRF4004 for an invalid selected value with the row id only when id is selected", async () => {
		await withClient(async ({ db }) => {
			const user = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			const post = await db.posts.insert({
				authorId: user.id,
				title: "Corrupt",
				meta: { tags: ["a"] },
			});
			await db.sql`UPDATE posts SET published = 2 WHERE id = ${post.id}`.run();
			const withoutId = await rejectsWithCode(
				db.posts.findMany({ where: { id: post.id }, select: { published: true } }),
				"KRF4004",
			);
			expect(withoutId.detail).toContain("table posts");
			expect(withoutId.detail).toContain("column posts.published");
			expect(withoutId.detail.join(" ")).toContain("expected boolean");
			expect(withoutId.detail.join(" ")).toContain("received");
			expect(withoutId.detail.join(" ")).not.toContain("row id");

			const withId = await rejectsWithCode(
				db.posts.findOne({
					where: { id: post.id },
					select: { id: true, published: true },
				}),
				"KRF4004",
			);
			expect(withId.detail.join(" ")).toContain("row id");
			expect(withId.detail.join(" ")).toContain(post.id);

			await db.sql`UPDATE posts SET meta = ${'{"tags":"bad"}'} WHERE id = ${post.id}`.run();
			const badMeta = await rejectsWithCode(
				db.posts.findOne({ where: { id: post.id }, select: { meta: true } }),
				"KRF4004",
			);
			expect(badMeta.detail).toContain("column posts.meta");
			expect(badMeta.detail.join(" ")).not.toContain("row id");
		});
	});

	it("loads one relation level with one extra query (F09)", async () => {
		await withClient(async ({ db, spy }) => {
			const { adaId } = await seed(db);
			spy.queries.length = 0;
			const posts = await db.posts.findMany({
				where: { authorId: adaId },
				orderBy: [{ title: "asc" }],
				with: { author: true },
			});
			expect(posts).toHaveLength(2);
			expect(posts[0]?.author?.name).toBe("Ada");
			expect(posts[0]?.author?.email).toBe("ada@example.com");
			expect(spy.queries).toHaveLength(2);

			spy.queries.length = 0;
			const users = await db.users.findMany({ orderBy: [{ id: "asc" }], with: { posts: true } });
			expect(users[0]?.posts.map((post) => post.title).toSorted()).toEqual(["First", "Second"]);
			expect(users[1]?.posts.map((post) => post.title).toSorted()).toEqual(["Third"]);
			expect(spy.queries).toHaveLength(2);
		});
	});

	it("loads nested with to two levels and rejects a third level", async () => {
		await withClient(async ({ db }) => {
			const { adaId } = await seed(db);
			const rows = await db.posts.findMany({
				where: { authorId: adaId },
				orderBy: [{ title: "asc" }],
				with: { author: { with: { posts: true } } },
			});
			expect(rows[0]?.author?.posts).toHaveLength(2);
			const error = await rejectsWithCode(
				db.posts.findMany({
					where: { authorId: adaId },
					with: { author: { with: { posts: { with: { author: true } } } } } as never,
				}),
				"KRF4002",
			);
			expect(error.detail.join(" ")).toContain("up to 2 relation levels");
			await rejectsWithCode(
				db.posts.findMany({ with: { editor: true } as never }),
				"KRF4005",
			);
		});
	});

	it("regression F42 nested with loads inverse then forward relations", async () => {
		await withClient(async ({ db, spy }) => {
			const { adaId } = await seed(db);
			spy.queries.length = 0;
			const users = await db.users.findMany({
				where: { id: adaId },
				with: { posts: { with: { author: true } } },
			});
			expect(users).toHaveLength(1);
			const posts = users[0]!.posts;
			expect(posts).toHaveLength(2);
			for (const post of posts) {
				expect(post.author).not.toBeNull();
				expect(post.author?.name).toBe("Ada");
			}
			expect(spy.queries).toHaveLength(3);
		});
	});

	it("guards update and delete against empty where and empty data (F15, F16, F24)", async () => {
		await withClient(async ({ db }) => {
			await seed(db);
			const emptyWhere = {};
			await rejectsWithCode(db.users.update({ where: emptyWhere as never, data: { name: "x" } }), "KRF4001");
			await rejectsWithCode(db.users.delete({ where: emptyWhere as never }), "KRF4001");
			await rejectsWithCode(db.users.update({ where: { id: 1 }, data: {} as never }), "KRF4006");
			expect(await db.users.findMany()).toHaveLength(2);
		});
	});

	it("validates write values and maps constraint failures (F19, F20, KRF4007)", async () => {
		await withClient(async ({ db }) => {
			await seed(db);
			const bad = await rejectsWithCode(
				db.users.insert({ email: testEmail("c"), name: "Cy", role: "owner" as never }),
				"KRF4005",
			);
			expect(bad.detail[0]).toBe("column users.role");
			await rejectsWithCode(db.users.insert({ email: testEmail("ada"), name: "Copy" }), "KRF4007");
			await rejectsWithCode(db.posts.insert({ authorId: 99999, title: "Orphan" }), "KRF4007");
		});
	});

	it("commits on resolve and rolls back on throw (F17)", async () => {
		await withClient(async ({ db, spy }) => {
			const result = await db.transaction(async (tx) => {
				const user = await tx.users.insert({ email: testEmail("tx"), name: "Tx" });
				return user.id;
			});
			expect(typeof result).toBe("number");
			expect(await db.users.findMany()).toHaveLength(1);

			await expect(
				db.transaction(async (tx) => {
					await tx.users.insert({ email: testEmail("rollback"), name: "Gone" });
					throw new Error("boom");
				}),
			).rejects.toThrow("boom");
			expect(await db.users.findMany()).toHaveLength(1);
			expect(spy.log.some((entry) => entry.startsWith("exec:BEGIN IMMEDIATE"))).toBe(true);
			expect(spy.log.some((entry) => entry.startsWith("exec:ROLLBACK"))).toBe(true);
		});
	});

	it("rejects a db call inside a transaction callback with KRF4008 and rolls back (F19)", async () => {
		await withClient(async ({ db }) => {
			const error = await rejectsWithCode(
				db.transaction(async (tx) => {
					await tx.users.insert({ email: testEmail("a"), name: "A" });
					await db.users.findMany();
				}),
				"KRF4008",
			);
			expect(error.detail.join(" ")).toContain("tx");
			expect(await db.users.findMany()).toHaveLength(0);
		});
	});

	it("rejects a nested transaction with KRF4003 (F18)", async () => {
		await withClient(async ({ db }) => {
			await rejectsWithCode(
				db.transaction(async () => db.transaction(async () => 1)),
				"KRF4003",
			);
			expect(await db.users.findMany()).toHaveLength(0);
		});
	});

	it("commits nested tx.transaction savepoints at multiple depths", async () => {
		await withClient(async ({ db }) => {
			const result = await db.transaction(async (tx) => {
				const outer = await tx.users.insert({ email: testEmail("outer"), name: "Outer" });
				const innerId = await tx.transaction(async (inner) => {
					const row = await inner.users.insert({ email: testEmail("inner"), name: "Inner" });
					const deepCount = await inner.transaction(async (deep) => deep.users.count());
					expect(deepCount).toBe(2);
					return row.id;
				});
				expect(typeof innerId).toBe("number");
				expect(await tx.users.count()).toBe(2);
				return outer.id;
			});
			expect(typeof result).toBe("number");
			expect((await db.users.findMany()).map((row) => row.email).toSorted()).toEqual([
				testEmail("inner"),
				testEmail("outer"),
			]);
		});
	});

	it("rolls back an inner savepoint while the outer transaction catches and commits", async () => {
		await withClient(async ({ db }) => {
			await db.transaction(async (tx) => {
				await tx.users.insert({ email: testEmail("outer"), name: "Outer" });
				await expect(
					tx.transaction(async (inner) => {
						await rejectsWithCode(db.users.findMany(), "KRF4008");
						await inner.users.insert({ email: testEmail("inner"), name: "Inner" });
						throw new Error("inner boom");
					}),
				).rejects.toThrow("inner boom");
				await tx.users.insert({ email: testEmail("after"), name: "After" });
				expect(await tx.users.count()).toBe(2);
			});
			expect((await db.users.findMany()).map((row) => row.email).toSorted()).toEqual([
				testEmail("after"),
				testEmail("outer"),
			]);
		});
	});

	it("rejects a nested transaction handle used after the nested transaction ended", async () => {
		await withClient(async ({ db }) => {
			let saved: Parameters<Parameters<Db["transaction"]>[0]>[0] | undefined;
			await db.transaction(async (tx) => {
				await tx.transaction(async (inner) => {
					saved = inner;
					return 1;
				});
				await rejectsWithCode(saved!.users.findMany(), "KRF4008");
				await rejectsWithCode(saved!.transaction(async () => 1), "KRF4008");
				await tx.users.insert({ email: testEmail("outer"), name: "Outer" });
			});
			expect(await db.users.findMany()).toHaveLength(1);
		});
	});

	it("rejects a transaction handle used after the transaction ended", async () => {
		await withClient(async ({ db }) => {
			let saved: Parameters<Parameters<Db["transaction"]>[0]>[0] | undefined;
			await db.transaction(async (tx) => {
				saved = tx;
				return 1;
			});
			await rejectsWithCode(saved!.users.findMany(), "KRF4008");
		});
	});

	it("queues external operations until the transaction settles", async () => {
		await withClient(async ({ db, spy }) => {
			const events: string[] = [];
			const transaction = db.transaction(async (tx) => {
				events.push("tx-start");
				await tx.users.insert({ email: testEmail("a"), name: "A" });
				await new Promise((resolve) => setTimeout(resolve, 25));
				events.push("tx-end");
				return "done";
			});
			const external = db.users.findMany().then((rows) => {
				events.push("external-ran");
				return rows;
			});
			expect(await transaction).toBe("done");
			const rows = await external;
			expect(rows).toHaveLength(1);
			expect(events).toEqual(["tx-start", "tx-end", "external-ran"]);
			const beginIndex = spy.log.findIndex((entry) => entry.startsWith("exec:BEGIN IMMEDIATE"));
			const selectIndex = spy.log.findIndex((entry) => entry.startsWith("all:SELECT"));
			const commitIndex = spy.log.findIndex((entry) => entry.startsWith("exec:COMMIT"));
			expect(beginIndex).toBeLessThan(selectIndex);
			expect(commitIndex).toBeLessThan(selectIndex);
		});
	});

	it("inserts large batches in one transaction and rolls back failed batches (F22)", async () => {
		await withClient(async ({ db }) => {
			const rows = Array.from({ length: 1500 }, (_, index) => ({
				email: `user${index}@example.com`,
				name: `User ${index}`,
			}));
			const inserted = await db.users.insertMany(rows);
			expect(inserted).toHaveLength(1500);
			expect(await db.users.findMany()).toHaveLength(1500);

			const failed = await rejectsWithCode(
				db.users.insertMany([
					{ email: testEmail("ok"), name: "Ok" },
					{ email: testEmail("bad"), name: "Bad", role: "owner" as never },
				]),
				"KRF4005",
			);
			expect(failed.code).toBe("KRF4005");
			expect(await db.users.findMany({ where: { email: testEmail("ok") } })).toHaveLength(0);
			expect(await db.users.findMany()).toHaveLength(1500);
		});
	});

	it("raw sql returns untyped values and binds template parameters (F23)", async () => {
		await withClient(async ({ db }) => {
			const { adaId } = await seed(db);
			const raw = await db.sql`SELECT published FROM posts WHERE authorId = ${adaId} ORDER BY title ASC`.all();
			expect(Array.isArray(raw)).toBe(true);
			const first = raw[0] as { published: unknown };
			expect(first.published).toBe(0);
			const typed = await db.posts.findMany({ where: { authorId: adaId }, orderBy: [{ title: "asc" }] });
			expect(typed[0]?.published).toBe(false);

			const changed = await db.sql`UPDATE users SET name = ${"Ada L."} WHERE id = ${adaId}`.run();
			expect(changed.changes).toBe(1);
			const missing = await db.sql`SELECT * FROM users WHERE id = ${123456}`.get();
			expect(missing).toBeUndefined();
			await rejectsWithCode(db.sql`SELECT * FROM nope`.all(), "KRF4009");
		});
	});

	it("closes the client and rejects later work", async () => {
		const project = makeTempProject();
		try {
			const path = join(project.dir, "data", "app.db");
			createDatabaseFromSchema(path, schema.model);
			const db = createClientWithDriver({ schema, database: path }, openSqliteDriver(path));
			let saved: Parameters<Parameters<Db["transaction"]>[0]>[0] | undefined;
			await db.transaction(async (tx) => {
				saved = tx;
			});
			await db.close();
			expect(await rejectsWithCode(db.users.findMany(), "KRF4009"));
			await rejectsWithCode(saved!.transaction(async () => 1), "KRF4009");
		} finally {
			project.cleanup();
		}
	});

	it("F43 selects nested relation trees with hidden keys, nullable relations and query counts", async () => {
		await withClient(async ({ db, spy }) => {
			const ada = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			const bob = await db.users.insert({ email: testEmail("bob"), name: "Bob", bio: "Editor" });
			await db.users.insert({ email: testEmail("carol"), name: "Carol" });
			const first = await db.posts.insert({
				authorId: ada.id,
				title: "A",
				views: 10,
				rating: 4.5,
				meta: { tags: ["x"] },
			});
			const second = await db.posts.insert({
				authorId: ada.id,
				reviewerId: bob.id,
				title: "B",
				views: null,
				rating: null,
			});
			const third = await db.posts.insert({
				authorId: bob.id,
				title: "C",
				views: 3,
				rating: 3,
			});
			spy.queries.length = 0;
			const rows = await db.posts.findMany({
				where: { id: { in: [first.id, second.id, third.id] } },
				orderBy: [{ title: "asc" }],
				select: {
					id: true,
					title: true,
					rating: true,
					meta: true,
					author: { select: { id: true, name: true, bio: true, createdAt: true } },
					reviewer: { select: { id: true, name: true } },
				},
			});
			expect(spy.queries).toHaveLength(3);
			expect(rows.map((row) => row.title)).toEqual(["A", "B", "C"]);
			const rowA = rows[0]!;
			expect(Object.keys(rowA).toSorted()).toEqual([
				"author",
				"id",
				"meta",
				"rating",
				"reviewer",
				"title",
			]);
			expect(rowA.id).toBe(first.id);
			expect(rowA.rating).toBe(4.5);
			expect(rowA.meta).toEqual({ tags: ["x"] });
			expect(rowA.author).toEqual({
				id: ada.id,
				name: "Ada",
				bio: null,
				createdAt: expect.any(Date),
			});
			expect(rowA.reviewer).toBeNull();
			expect("authorId" in rowA).toBe(false);
			expect("reviewerId" in rowA).toBe(false);
			expect("email" in rowA.author).toBe(false);
			const rowB = rows[1]!;
			expect(rowB.rating).toBeNull();
			expect(rowB.meta).toBeNull();
			expect(rowB.author).toEqual({
				id: ada.id,
				name: "Ada",
				bio: null,
				createdAt: expect.any(Date),
			});
			expect(rowB.reviewer).toEqual({ id: bob.id, name: "Bob" });
			const rowC = rows[2]!;
			expect(rowC.author.name).toBe("Bob");
			expect(rowC.reviewer).toBeNull();
		});
	});

	it("selects nested relations to two levels with one query per relation and keeps inverse empty arrays", async () => {
		await withClient(async ({ db, spy }) => {
			const ada = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			const bob = await db.users.insert({ email: testEmail("bob"), name: "Bob" });
			await db.users.insert({ email: testEmail("carol"), name: "Carol" });
			await db.posts.insert({ authorId: ada.id, title: "A", views: 1 });
			await db.posts.insert({ authorId: ada.id, title: "B", views: 2 });
			await db.posts.insert({ authorId: bob.id, title: "C", views: 3 });

			spy.queries.length = 0;
			const users = await db.users.findMany({
				where: { id: ada.id },
				select: {
					name: true,
					posts: { select: { title: true, author: { select: { name: true } } } },
				},
			});
			expect(spy.queries).toHaveLength(3);
			expect(users).toHaveLength(1);
			const user = users[0]!;
			expect(Object.keys(user).toSorted()).toEqual(["name", "posts"]);
			expect(user.posts.map((post) => post.title).toSorted()).toEqual(["A", "B"]);
			for (const post of user.posts) {
				expect(Object.keys(post).toSorted()).toEqual(["author", "title"]);
				expect(post.author).toEqual({ name: "Ada" });
			}

			spy.queries.length = 0;
			const all = await db.users.findMany({
				orderBy: [{ id: "asc" }],
				select: { name: true, posts: true },
			});
			expect(spy.queries).toHaveLength(2);
			const byName = new Map(all.map((row) => [row.name, row]));
			expect(Object.keys(byName.get("Ada")!).toSorted()).toEqual(["name", "posts"]);
			expect(byName.get("Ada")!.posts).toHaveLength(2);
			expect(byName.get("Bob")!.posts).toHaveLength(1);
			expect(byName.get("Carol")!.posts).toEqual([]);
			expect(byName.get("Bob")!.posts[0]!.authorId).toBe(bob.id);
		});
	});

	it("rejects invalid select trees, a third relation depth and corrupt selected rows", async () => {
		await withClient(async ({ db }) => {
			const ada = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			const post = await db.posts.insert({
				authorId: ada.id,
				title: "Bad",
				meta: { tags: ["ok"] },
			});
			const unknown = await rejectsWithCode(
				db.posts.findMany({ select: { title: true, nope: true } } as never),
				"KRF4005",
			);
			expect(unknown.detail.join(" ")).toContain("posts.nope");
			await rejectsWithCode(
				db.posts.findMany({
					select: { author: { select: { nope: true } } },
				} as never),
				"KRF4005",
			);
			await rejectsWithCode(
				db.posts.findMany({ select: { author: false } } as never),
				"KRF4005",
			);
			await rejectsWithCode(
				db.posts.findMany({ select: { author: {} } } as never),
				"KRF4005",
			);
			const empty = await rejectsWithCode(
				db.posts.findMany({ select: { author: { select: {} } } } as never),
				"KRF4005",
			);
			expect(empty.detail.join(" ")).toContain("at least one");
			const tooDeep = await rejectsWithCode(
				db.posts.findMany({
					where: { id: post.id },
					select: {
						title: true,
						author: {
							select: {
								name: true,
								posts: {
									select: {
										title: true,
										author: { select: { name: true } },
									},
								},
							},
						},
					},
				} as never),
				"KRF4002",
			);
			expect(tooDeep.detail.join(" ")).toContain("up to 2 relation levels");
			expect(tooDeep.detail.join(" ")).not.toContain("v0.2");

			await db.sql`UPDATE posts SET meta = ${'{"tags":"bad"}'} WHERE id = ${post.id}`.run();
			const badBase = await rejectsWithCode(
				db.posts.findOne({ where: { id: post.id }, select: { title: true, meta: true } }),
				"KRF4004",
			);
			expect(badBase.detail.join(" ")).toContain("posts.meta");
			const badRelation = await rejectsWithCode(
				db.users.findOne({
					where: { id: ada.id },
					select: { name: true, posts: { select: { meta: true } } },
				}),
				"KRF4004",
			);
			expect(badRelation.detail.join(" ")).toContain("posts.meta");
		});
	});

	it("F44 groups with having predicates, typed ordering, paging and explicit null ordering", async () => {
		await withClient(async ({ db }) => {
			const ada = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			const bob = await db.users.insert({ email: testEmail("bob"), name: "Bob" });
			await db.posts.insert({ authorId: ada.id, title: "A", views: 10, rating: 4.5 });
			await db.posts.insert({ authorId: ada.id, title: "B", views: 20, rating: 4.5 });
			await db.posts.insert({ authorId: ada.id, title: "C", views: 5, rating: 3 });
			await db.posts.insert({ authorId: bob.id, title: "D", views: null, rating: null });
			await db.posts.insert({ authorId: bob.id, title: "E", views: null, rating: null });

			const byAuthor = await db.posts.groupBy({
				by: ["authorId"],
				aggregates: { rows: { count: true }, total: { sum: "views" }, avg: { avg: "views" } },
				having: { rows: { eq: 3 }, total: { gt: 10, lte: 35 }, avg: { gte: 10, lt: 20 } },
			});
			expect(byAuthor).toHaveLength(1);
			expect(byAuthor[0]).toMatchObject({ authorId: ada.id, rows: 3, total: 35 });
			expect(byAuthor[0]!.avg).toBeCloseTo(35 / 3);

			const paged = await db.posts.groupBy({
				by: ["authorId"],
				aggregates: { rows: { count: true }, total: { sum: "views" } },
				having: { rows: { gte: 2 } },
				orderBy: [{ total: "desc" }, { authorId: "asc" }],
				limit: 1,
				offset: 1,
			});
			expect(paged).toEqual([{ authorId: ada.id, rows: 3, total: 35 }]);

			const asc = await db.posts.groupBy({
				by: ["rating"],
				aggregates: { n: { count: true }, total: { sum: "views" } },
				orderBy: [{ rating: "asc" }],
			});
			expect(asc).toEqual([
				{ rating: 3, n: 1, total: 5 },
				{ rating: 4.5, n: 2, total: 30 },
				{ rating: null, n: 2, total: null },
			]);
			const desc = await db.posts.groupBy({
				by: ["rating"],
				aggregates: { n: { count: true }, total: { sum: "views" } },
				orderBy: [{ rating: "desc" }],
			});
			expect(desc).toEqual([
				{ rating: null, n: 2, total: null },
				{ rating: 4.5, n: 2, total: 30 },
				{ rating: 3, n: 1, total: 5 },
			]);
			const ordered = await db.posts.groupBy({
				by: ["rating"],
				aggregates: { n: { count: true } },
				orderBy: [{ n: "desc" }, { rating: "asc" }],
			});
			expect(ordered.map((row) => row.rating)).toEqual([4.5, null, 3]);
		});
	});

	it("rejects invalid groupBy having, orderBy and paging with KRF4005", async () => {
		await withClient(async ({ db }) => {
			const reject = async (args: unknown, detail: string): Promise<void> => {
				const error = await rejectsWithCode(db.posts.groupBy(args as never), "KRF4005");
				expect(error.detail.join(" ")).toContain(detail);
				expect(error.hint).not.toBe("");
			};
			const base = { by: ["authorId"], aggregates: { rows: { count: true }, total: { sum: "views" } } };
			await reject({ ...base, having: null }, "having");
			await reject({ ...base, having: [] }, "having");
			await reject({ ...base, having: {} }, "at least one aggregate predicate");
			await reject({ ...base, having: { nope: { gte: 1 } } }, "having nope");
			await reject({ ...base, having: { authorId: { gte: 1 } } }, "group key");
			await reject({ ...base, having: { rows: {} } }, "at least one numeric predicate");
			await reject({ ...base, having: { rows: 2 } }, "predicate object");
			await reject({ ...base, having: { rows: { ne: 2 } } }, "eq, gt, gte, lt or lte");
			await reject({ ...base, having: { rows: { gte: "2" } } }, "finite numeric value");
			await reject({ ...base, orderBy: "rating" }, "orderBy to be an array");
			await reject({ ...base, orderBy: [{ nope: "asc" }] }, "orderBy nope");
			await reject({ ...base, orderBy: [{ rows: "up" }] }, "expected 'asc' or 'desc'");
			await reject({ ...base, orderBy: [null] }, "orderBy items");
			await reject({ ...base, limit: 0, orderBy: [{ rows: "asc" }] }, "limit");
			await reject({ ...base, limit: 2 }, "paged queries require orderBy");
			await reject({ ...base, offset: 1, orderBy: [{ rows: "asc" }] }, "offset requires limit");
			await reject({ ...base, limit: 1.5, orderBy: [{ rows: "asc" }] }, "limit");
			await reject({ ...base, limit: 2, offset: -1, orderBy: [{ rows: "asc" }] }, "offset");
		});
	});
});

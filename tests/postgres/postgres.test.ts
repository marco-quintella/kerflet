import { describe, expect, it } from "vitest";
import {
	boolean,
	defineSchema,
	enumOf,
	id,
	index,
	integer,
	json,
	real,
	table,
	text,
	timestamp,
} from "../../packages/kerflet/src/schema/index.ts";
import { emptySchemaModel } from "../../packages/kerflet/src/schema/model.ts";
import { createClient, createClientWithDriver } from "../../packages/kerflet/src/client/client.ts";
import { diffModels } from "../../packages/kerflet/src/migrate/diff.ts";
import { emitMigrationSql } from "../../packages/kerflet/src/migrate/emit.ts";
import { applyMigrations } from "../../packages/kerflet/src/migrate/apply.ts";
import { createMigration } from "../../packages/kerflet/src/migrate/create.ts";
import { runCheck } from "../../packages/kerflet/src/check/run-check.ts";
import { openPostgresDriver } from "../../packages/kerflet/src/postgres/driver.ts";
import { introspectPostgresModel } from "../../packages/kerflet/src/postgres/introspect.ts";
import { countingDriver, makeTempProject } from "../helpers.ts";

const PG_URL = process.env.KERFLET_TEST_POSTGRES_URL;
const postgresIt = PG_URL === undefined ? it.skip : it;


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

const testEmail = (local: string): string => `${local}@example.com`;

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
			views: integer().nullable().default(0),
			rating: real().nullable(),
			published: boolean().default(false),
			meta: json(parsePostMeta).nullable(),
			createdAt: timestamp().defaultNow(),
		},
		[index("posts_author_created_idx", ["authorId", "createdAt"])],
	),
});

async function resetPublicSchema(): Promise<void> {
	const driver = openPostgresDriver(PG_URL as string);
	try {
		await driver.exec("DROP SCHEMA IF EXISTS public CASCADE");
		await driver.exec("CREATE SCHEMA public");
	} finally {
		await driver.close();
	}
}

describe("postgres parity", () => {
	postgresIt("F39 emits, applies, introspects and checks the same schema", async () => {
		await resetPublicSchema();
		const project = makeTempProject();
		try {
			const first = await createMigration({
				schemaPath: project.schemaPath,
				migrationsDir: project.migrationsDir,
				name: "init",
				dialect: "postgres",
				database: PG_URL,
			});
			expect(first.findings).toEqual([]);
			const applied = await applyMigrations({
				database: PG_URL as string,
				migrations: project.migrationsDir,
				dialect: "postgres",
			});
			expect(applied.findings).toEqual([]);
			expect(applied.info.applied).toEqual(["0001_init"]);
			const check = await runCheck({
				schemaPath: project.schemaPath,
				databasePath: PG_URL as string,
				migrationsDir: project.migrationsDir,
				dialect: "postgres",
			});
			expect(check.findings).toEqual([]);
			expect(check.ok).toBe(true);
		} finally {
			project.cleanup();
		}
	});

	postgresIt("runs the CLI config, migrate create/apply and check against PostgreSQL", async () => {
		await resetPublicSchema();
		const project = makeTempProject();
		try {
			project.writeConfig(`import { defineConfig } from "@mq-dev/kerflet/config";\nexport default defineConfig({ schema: "./src/db/schema.ts", database: process.env.DATABASE_URL!, migrations: "./migrations", dialect: "postgres" });\n`);
			const env = { DATABASE_URL: PG_URL as string };
			const created = project.cli(["migrate", "create", "--name", "init", "--json"], env);
			expect(created.status, created.stderr).toBe(0);
			expect(JSON.parse(created.stdout)).toMatchObject({ ok: true });
			const applied = project.cli(["migrate", "apply", "--json"], env);
			expect(applied.status, applied.stderr).toBe(0);
			const checked = project.cli(["check", "--json"], env);
			expect(checked.status, checked.stdout + checked.stderr).toBe(0);
			expect(JSON.parse(checked.stdout)).toMatchObject({ ok: true, info: { databaseChecked: true, replayed: true } });
			const doctor = project.cli(["doctor", "--json"], env);
			expect(doctor.status, doctor.stderr).toBe(0);
			expect(JSON.parse(doctor.stdout).info).toMatchObject({ dialect: "postgres" });
		} finally {
			project.cleanup();
		}
	});

	postgresIt("F40 round trips integer ids, CRUD, defaults, transactions and nested with", async () => {
		await resetPublicSchema();
		const sql = emitMigrationSql(diffModels(emptySchemaModel(), schema.model), schema.model, "postgres");
		expect(sql).toContain('"id" BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY');
		expect(sql).toContain('"email" TEXT NOT NULL');
		const setup = openPostgresDriver(PG_URL as string);
		try {
			await setup.exec(sql);
			const introspected = await introspectPostgresModel(setup);
			expect(diffModels(introspected, schema.model).empty).toBe(true);
		} finally {
			await setup.close();
		}

		const db = createClient({ schema, database: PG_URL as string, dialect: "postgres" });
		try {
			const user = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			expect(typeof user.id).toBe("number");
			expect(user.role).toBe("member");
			expect(user.createdAt).toBeInstanceOf(Date);
			expect(await db.users.count()).toBe(1);
			expect(await db.users.count({ where: { role: "member" } })).toBe(1);
			expect(await db.users.count({ where: { role: "admin" } })).toBe(0);
			const post = await db.posts.insert({
				authorId: user.id,
				title: "First",
				meta: { tags: ["a"] },
			});
			expect(post.published).toBe(false);
			expect(post.meta).toEqual({ tags: ["a"] });
			const selected = await db.posts.findMany({
				where: { authorId: user.id },
				orderBy: [{ title: "asc" }],
				select: {
					id: true,
					title: true,
					published: true,
					meta: true,
					createdAt: true,
				},
			});
			expect(selected).toHaveLength(1);
			expect(Object.keys(selected[0]!).toSorted()).toEqual([
				"createdAt",
				"id",
				"meta",
				"published",
				"title",
			]);
			expect(selected[0]!.id).toBe(post.id);
			expect(selected[0]!.title).toBe("First");
			expect(selected[0]!.published).toBe(false);
			expect(selected[0]!.meta).toEqual({ tags: ["a"] });
			expect(selected[0]!.createdAt).toBeInstanceOf(Date);
			const narrowed = await db.posts.findOne({
				where: { id: post.id },
				select: { title: true, views: true },
			});
			expect(narrowed).toEqual({ title: "First", views: 0 });
			expect(
				await db.posts.findOne({ where: { title: "missing" }, select: { title: true } }),
			).toBeNull();
			await expect(
				db.posts.findMany({ select: { title: true }, with: { author: true } } as never),
			).rejects.toMatchObject({ code: "KRF4005" });
			await expect(
				db.posts.findMany({ select: { nope: true } } as never),
			).rejects.toMatchObject({ code: "KRF4005" });
			const rows = await db.posts.findMany({
				with: { author: { with: { posts: true } } },
			});
			expect(rows[0]?.author?.posts).toHaveLength(1);
			const updated = await db.posts.update({
				where: { id: post.id },
				data: { published: true },
			});
			expect(updated[0]?.published).toBe(true);
			await expect(
				db.transaction(async (tx) => {
					await tx.users.insert({ email: testEmail("rollback"), name: "Gone" });
					throw new Error("boom");
				}),
			).rejects.toThrow("boom");
			expect(await db.users.findMany({ where: { email: testEmail("rollback") } })).toHaveLength(0);
		await db.transaction(async (tx) => {
			await tx.users.insert({ email: testEmail("savepoint-outer"), name: "Savepoint Outer" });
			await expect(
				tx.transaction(async (inner) => {
					await inner.users.insert({ email: testEmail("savepoint-inner"), name: "Savepoint Inner" });
					throw new Error("savepoint boom");
				}),
			).rejects.toThrow("savepoint boom");
			await tx.users.insert({ email: testEmail("savepoint-after"), name: "Savepoint After" });
		});
		expect(await db.users.count({ where: { email: testEmail("savepoint-inner") } })).toBe(0);
		expect(await db.users.count({ where: { email: testEmail("savepoint-outer") } })).toBe(1);
		expect(await db.users.count({ where: { email: testEmail("savepoint-after") } })).toBe(1);
			await expect(
				db.users.insert({ email: testEmail("ada"), name: "Copy" }),
			).rejects.toMatchObject({ code: "KRF4007" });
			const raw = await db.sql`SELECT "email" FROM "users" WHERE "id" = ${user.id}`.get();
			expect(raw).toEqual({ email: testEmail("ada") });
			await db.posts.insert({ authorId: user.id, title: "Second", views: 9 });
			expect(await db.posts.sum({ column: "views" })).toBe(9);
			expect(await db.posts.avg({ column: "views" })).toBe(4.5);
			expect(await db.posts.sum({ column: "views", where: { authorId: 999999 } })).toBeNull();
			expect(await db.posts.avg({ column: "views", where: { authorId: 999999 } })).toBeNull();
		} finally {
			await db.close();
		}
	});

	postgresIt("regression F42 nested with loads inverse then forward relations on PostgreSQL", async () => {
		await resetPublicSchema();
		const sql = emitMigrationSql(diffModels(emptySchemaModel(), schema.model), schema.model, "postgres");
		const setup = openPostgresDriver(PG_URL as string);
		try {
			await setup.exec(sql);
		} finally {
			await setup.close();
		}
		const spy = countingDriver(openPostgresDriver(PG_URL as string));
		const db = createClientWithDriver({ schema, database: PG_URL as string, dialect: "postgres" }, spy.driver);
		try {
			const user = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			await db.posts.insert({ authorId: user.id, title: "One" });
			await db.posts.insert({ authorId: user.id, title: "Two" });
			spy.queries.length = 0;
			const users = await db.users.findMany({
				where: { id: user.id },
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
		} finally {
			await db.close();
		}
	});

	postgresIt("groups rows with typed number and null aggregates on PostgreSQL", async () => {
		await resetPublicSchema();
		const sql = emitMigrationSql(diffModels(emptySchemaModel(), schema.model), schema.model, "postgres");
		const setup = openPostgresDriver(PG_URL as string);
		try {
			await setup.exec(sql);
		} finally {
			await setup.close();
		}
		const db = createClient({ schema, database: PG_URL as string, dialect: "postgres" });
		try {
			expect(
				await db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
				}),
			).toEqual([]);

			const ada = await db.users.insert({ email: testEmail("ada"), name: "Ada" });
			const bob = await db.users.insert({ email: testEmail("bob"), name: "Bob", bio: "Bob bio" });
			await db.posts.insert({ authorId: ada.id, title: "First", views: 10, published: true, rating: 4 });
			await db.posts.insert({ authorId: ada.id, title: "Second", views: 5, published: false });
			await db.posts.insert({ authorId: bob.id, title: "Third", views: 0 });

			const grouped = await db.posts.groupBy({
				by: ["authorId"],
				aggregates: {
					rows: { count: true },
					total: { sum: "views" },
					average: { avg: "views" },
					ratingTotal: { sum: "rating" },
					ratingAverage: { avg: "rating" },
				},
			});
			const adaGroup = grouped.find((row) => row.authorId === ada.id)!;
			expect(adaGroup).toEqual({
				authorId: ada.id,
				rows: 2,
				total: 15,
				average: 7.5,
				ratingTotal: 4,
				ratingAverage: 4,
			});
			expect(typeof adaGroup.average).toBe("number");
			expect(typeof adaGroup.rows).toBe("number");
			const bobGroup = grouped.find((row) => row.authorId === bob.id)!;
			expect(bobGroup).toEqual({
				authorId: bob.id,
				rows: 1,
				total: 0,
				average: 0,
				ratingTotal: null,
				ratingAverage: null,
			});

			const filtered = await db.posts.groupBy({
				by: ["authorId"],
				aggregates: { rows: { count: true }, total: { sum: "views" } },
				where: { authorId: ada.id },
			});
			expect(filtered).toEqual([{ authorId: ada.id, rows: 2, total: 15 }]);

			const byBio = await db.users.groupBy({
				by: ["bio"],
				aggregates: { n: { count: true } },
			});
			expect(byBio).toHaveLength(2);
			expect(byBio.find((row) => row.bio === null)).toEqual({ bio: null, n: 1 });
			expect(byBio.find((row) => row.bio === "Bob bio")).toEqual({ bio: "Bob bio", n: 1 });

			await expect(
				db.posts.groupBy({
					by: ["authorId"],
					aggregates: { total: { sum: "title" } },
				} as never),
			).rejects.toMatchObject({ code: "KRF4005" });
			await expect(
				db.posts.groupBy({
					by: ["meta"],
					aggregates: { rows: { count: true } },
				} as never),
			).rejects.toMatchObject({ code: "KRF4005" });
		} finally {
			await db.close();
		}
	});

	postgresIt("F43 selects nested relation trees with hidden keys and query counts on PostgreSQL", async () => {
		await resetPublicSchema();
		const sql = emitMigrationSql(diffModels(emptySchemaModel(), schema.model), schema.model, "postgres");
		const setup = openPostgresDriver(PG_URL as string);
		try {
			await setup.exec(sql);
		} finally {
			await setup.close();
		}
		const spy = countingDriver(openPostgresDriver(PG_URL as string));
		const db = createClientWithDriver({ schema, database: PG_URL as string, dialect: "postgres" }, spy.driver);
		try {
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
				views: 0,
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
			const rowB = rows[1]!;
			expect(rowB.rating).toBeNull();
			expect(rowB.meta).toBeNull();
			expect(rowB.reviewer).toEqual({ id: bob.id, name: "Bob" });
			expect(rows[2]!.author.name).toBe("Bob");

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
			expect(byName.get("Ada")!.posts).toHaveLength(2);
			expect(byName.get("Bob")!.posts).toHaveLength(1);
			expect(byName.get("Carol")!.posts).toEqual([]);
			expect(byName.get("Bob")!.posts[0]!.authorId).toBe(bob.id);

			await expect(
				db.posts.findMany({ select: { author: false } } as never),
			).rejects.toMatchObject({ code: "KRF4005" });
			await expect(
				db.posts.findMany({ select: { author: { select: {} } } } as never),
			).rejects.toMatchObject({ code: "KRF4005" });
			let tooDeep: { code?: string; detail?: string[] } | undefined;
			try {
				await db.posts.findMany({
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
				} as never);
			} catch (error) {
				tooDeep = error as { code?: string; detail?: string[] };
			}
			expect(tooDeep?.code).toBe("KRF4002");
			expect((tooDeep?.detail ?? []).join(" ")).toContain("up to 2 relation levels");
			expect((tooDeep?.detail ?? []).join(" ")).not.toContain("v0.2");

			await db.sql`UPDATE "posts" SET "meta" = '{"tags":"bad"}'::jsonb WHERE "id" = ${first.id}`.run();
			await expect(
				db.posts.findOne({ where: { id: first.id }, select: { title: true, meta: true } }),
			).rejects.toMatchObject({ code: "KRF4004" });
			await expect(
				db.users.findOne({
					where: { id: ada.id },
					select: { name: true, posts: { select: { meta: true } } },
				}),
			).rejects.toMatchObject({ code: "KRF4004" });
		} finally {
			await db.close();
		}
	});

	postgresIt("F44 groups with having, ordering, paging and explicit null ordering on PostgreSQL", async () => {
		await resetPublicSchema();
		const sql = emitMigrationSql(diffModels(emptySchemaModel(), schema.model), schema.model, "postgres");
		const setup = openPostgresDriver(PG_URL as string);
		try {
			await setup.exec(sql);
		} finally {
			await setup.close();
		}
		const db = createClient({ schema, database: PG_URL as string, dialect: "postgres" });
		try {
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

			await expect(
				db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
					having: { nope: { gte: 1 } },
				} as never),
			).rejects.toMatchObject({ code: "KRF4005" });
			await expect(
				db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
					having: { authorId: { gte: 1 } },
				} as never),
			).rejects.toMatchObject({ code: "KRF4005" });
			await expect(
				db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
					having: { rows: { gte: "2" } },
				} as never),
			).rejects.toMatchObject({ code: "KRF4005" });
			await expect(
				db.posts.groupBy({
					by: ["authorId"],
					aggregates: { rows: { count: true } },
					limit: 1,
				} as never),
			).rejects.toMatchObject({ code: "KRF4005" });
		} finally {
			await db.close();
		}
	});
});

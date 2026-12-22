import { describe, expect, it } from "vitest";
import { KerfletError } from "../../packages/kerflet/src/errors.ts";
import {
	buildCondition,
	buildOrderBy,
	compilePostgres,
	compileSqlite,
	hasAnyCondition,
	quoteIdent,
	validatePaging,
} from "../../packages/kerflet/src/query/compile.ts";
import type { QueryPlan } from "../../packages/kerflet/src/query/plan.ts";
import { boolean, defineSchema, enumOf, id, index, integer, json, table, text, timestamp } from "../../packages/kerflet/src/schema/index.ts";

const parseMeta = (raw: unknown): { tags: string[] } => {
	if (typeof raw !== "object" || raw === null || !Array.isArray((raw as { tags?: unknown }).tags)) {
		throw new Error("meta must be { tags: string[] }");
	}
	return raw as { tags: string[] };
};

const model = defineSchema({
	users: table("users", {
		id: id.integer(),
		email: text().unique(),
		name: text(),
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
}).model;

const users = model.tables.get("users")!;
const posts = model.tables.get("posts")!;

function codeOf(fn: () => unknown): string {
	try {
		fn();
	} catch (error) {
		if (error instanceof KerfletError) {
			expect(error.hint).not.toBe("");
			return error.code;
		}
		throw error;
	}
	throw new Error("expected KerfletError");
}

describe("sql compiler", () => {
	it("quotes identifiers", () => {
		expect(quoteIdent("users")).toBe('"users"');
		expect(quoteIdent('a"b')).toBe('"a""b"');
	});

	it("compiles a paged select with where and order", () => {
		const plan: QueryPlan = {
			kind: "select",
			table: "users",
			columns: ["id", "email", "name", "role", "createdAt"],
			where: {
				op: "and",
				terms: [
					{ op: "cmp", column: "email", operator: "=", value: "a@example.com" },
					{ op: "in", column: "role", values: ["admin"], negate: false },
				],
			},
			orderBy: [
				{ column: "createdAt", direction: "desc" },
				{ column: "id", direction: "asc" },
			],
			limit: 10,
			offset: 5,
		};
		const compiled = compileSqlite(plan, model);
		expect(compiled.sql).toBe(
			'SELECT "id", "email", "name", "role", "createdAt" FROM "users" WHERE ("email" = ? AND "role" IN (?)) ORDER BY "createdAt" DESC, "id" ASC LIMIT ? OFFSET ?',
		);
		expect(compiled.params).toEqual(["a@example.com", "admin", 10, 5]);
	});

	it("compiles select with plan columns on both dialects and rejects empty or unknown columns", () => {
		const plan: QueryPlan = {
			kind: "select",
			table: "users",
			columns: ["id", "email"],
			where: buildCondition(users, { name: "Ada" }),
			orderBy: [],
		};
		const sqlite = compileSqlite(plan, model);
		expect(sqlite.sql).toBe('SELECT "id", "email" FROM "users" WHERE "name" = ?');
		expect(sqlite.params).toEqual(["Ada"]);
		const postgres = compilePostgres(plan, model);
		expect(postgres.sql).toBe('SELECT "id", "email" FROM "users" WHERE "name" = $1');
		expect(postgres.params).toEqual(["Ada"]);

		expect(
			codeOf(() =>
				compileSqlite({ kind: "select", table: "users", columns: [], orderBy: [] }, model),
			),
		).toBe("KRF4005");
		try {
			compilePostgres(
				{ kind: "select", table: "users", columns: ["id", "nope"], orderBy: [] },
				model,
			);
			throw new Error("expected KerfletError");
		} catch (error) {
			if (!(error instanceof KerfletError)) throw error;
			expect(error.code).toBe("KRF4005");
			expect(error.hint).not.toBe("");
			expect(error.detail.join(" ")).toContain("users.nope");
		}
	});

	it("compiles count for sqlite and postgres", () => {
		const all = compileSqlite({ kind: "count", table: "users" }, model);
		expect(all.sql).toBe('SELECT COUNT(*) AS "count" FROM "users"');
		expect(all.params).toEqual([]);

		const filtered = compilePostgres(
			{ kind: "count", table: "users", where: buildCondition(users, { role: "admin" }) },
			model,
		);
		expect(filtered.sql).toBe('SELECT COUNT(*) AS "count" FROM "users" WHERE "role" = $1');
		expect(filtered.params).toEqual(["admin"]);
	});

	it("compiles sum and avg for sqlite and postgres", () => {
		const sum = compileSqlite({ kind: "sum", table: "posts", column: "views" }, model);
		expect(sum.sql).toBe('SELECT SUM("views") AS "value" FROM "posts"');
		expect(sum.params).toEqual([]);

		const avg = compilePostgres(
			{ kind: "avg", table: "posts", column: "views", where: buildCondition(posts, { views: { gt: 2 } }) },
			model,
		);
		expect(avg.sql).toBe('SELECT AVG("views") AS "value" FROM "posts" WHERE "views" > $1');
		expect(avg.params).toEqual([2]);

		const filteredSum = compileSqlite(
			{ kind: "sum", table: "posts", column: "views", where: buildCondition(posts, { published: true }) },
			model,
		);
		expect(filteredSum.sql).toBe('SELECT SUM("views") AS "value" FROM "posts" WHERE "published" = ?');
		expect(filteredSum.params).toEqual([1]);
	});

	it("rejects unknown and non-numeric aggregate columns", () => {
		expect(codeOf(() => compileSqlite({ kind: "sum", table: "posts", column: "nope" }, model))).toBe("KRF4005");
		expect(codeOf(() => compilePostgres({ kind: "avg", table: "posts", column: "title" }, model))).toBe("KRF4005");
		try {
			compileSqlite({ kind: "sum", table: "posts", column: "title" }, model);
			throw new Error("expected KerfletError");
		} catch (error) {
			if (!(error instanceof KerfletError)) throw error;
			const detail = error.detail.join(" ");
			expect(detail).toContain("posts");
			expect(detail).toContain("title");
			expect(detail).toContain("numeric");
		}
	});

	it("compiles groupBy plans and validates group keys and aggregates", () => {
		const plan: QueryPlan = {
			kind: "groupBy",
			table: "posts",
			by: ["authorId", "published"],
			aggregates: [
				{ name: "rows", kind: "count" },
				{ name: "total", kind: "sum", column: "views" },
				{ name: "average", kind: "avg", column: "views" },
			],
			where: buildCondition(posts, { authorId: 1 }),
		};
		const sqlite = compileSqlite(plan, model);
		expect(sqlite.sql).toBe(
			'SELECT "authorId", "published", COUNT(*) AS "rows", SUM("views") AS "total", AVG("views") AS "average" FROM "posts" WHERE "authorId" = ? GROUP BY "authorId", "published"',
		);
		expect(sqlite.params).toEqual([1]);
		const postgres = compilePostgres(plan, model);
		expect(postgres.sql).toBe(
			'SELECT "authorId", "published", COUNT(*) AS "rows", SUM("views") AS "total", AVG("views") AS "average" FROM "posts" WHERE "authorId" = $1 GROUP BY "authorId", "published"',
		);
		expect(postgres.params).toEqual([1]);

		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: [], aggregates: [{ name: "rows", kind: "count" }] }, model))).toBe("KRF4005");
		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: ["authorId", "authorId"], aggregates: [{ name: "rows", kind: "count" }] }, model))).toBe("KRF4005");
		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: ["nope"], aggregates: [{ name: "rows", kind: "count" }] }, model))).toBe("KRF4005");
		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: ["meta"], aggregates: [{ name: "rows", kind: "count" }] }, model))).toBe("KRF4005");
		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: ["authorId"], aggregates: [] }, model))).toBe("KRF4005");
		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: ["authorId"], aggregates: [{ name: "total", kind: "sum", column: "nope" }] }, model))).toBe("KRF4005");
		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: ["authorId"], aggregates: [{ name: "total", kind: "sum", column: "title" }] }, model))).toBe("KRF4005");
		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: ["authorId"], aggregates: [{ name: "rows", kind: "count" }, { name: "rows", kind: "count" }] }, model))).toBe("KRF4005");
		expect(codeOf(() => compileSqlite({ kind: "groupBy", table: "posts", by: ["authorId"], aggregates: [{ name: "authorId", kind: "count" }] }, model))).toBe("KRF4005");
	});

	it("keeps hostile values out of the SQL text (F12)", () => {
		const hostile = "x'); DROP TABLE users; --";
		const condition = buildCondition(users, { email: hostile, name: { like: "%a' OR '1'='1" } });
		const compiled = compileSqlite(
			{ kind: "select", table: "users", columns: ["id"], where: condition, orderBy: [] },
			model,
		);
		expect(compiled.sql).not.toContain("DROP TABLE");
		expect(compiled.sql).not.toContain("OR '1'");
		expect(compiled.sql).toContain('"name" LIKE ?');
		expect(compiled.params).toEqual([hostile, "%a' OR '1'='1"]);
	});

	it("compiles empty IN lists to constant conditions", () => {
		const emptyIn = compileSqlite(
			{
				kind: "select",
				table: "users",
				columns: ["id"],
				where: { op: "in", column: "id", values: [], negate: false },
				orderBy: [],
			},
			model,
		);
		expect(emptyIn.sql).toContain("WHERE 0 = 1");
		expect(emptyIn.params).toEqual([]);
		const emptyNotIn = compileSqlite(
			{
				kind: "select",
				table: "users",
				columns: ["id"],
				where: { op: "in", column: "id", values: [], negate: true },
				orderBy: [],
			},
			model,
		);
		expect(emptyNotIn.sql).toContain("WHERE 1 = 1");
	});

	it("compiles null checks, or groups and filters", () => {
		const condition = buildCondition(users, {
			name: { in: ["Ada", "Bob"] },
			or: [{ email: { like: "a%" } }, { role: "admin" }],
		});
		const compiled = compileSqlite(
			{ kind: "select", table: "users", columns: ["id"], where: condition, orderBy: [] },
			model,
		);
		expect(compiled.sql).toContain('("name" IN (?, ?) AND ("email" LIKE ? OR "role" = ?))');
		expect(compiled.params).toEqual(["Ada", "Bob", "a%", "admin"]);
	});

	it("compiles insert, insertMany, update and delete with RETURNING", () => {
		const insert = compileSqlite(
			{ kind: "insert", table: "users", values: { id: null, email: "a", name: "A", role: "member", createdAt: 1 } },
			model,
		);
		expect(insert.sql).toBe(
			'INSERT INTO "users" ("id", "email", "name", "role", "createdAt") VALUES (?, ?, ?, ?, ?) RETURNING "id", "email", "name", "role", "createdAt"',
		);
		expect(insert.params).toEqual([null, "a", "A", "member", 1]);

		const many = compileSqlite(
			{
				kind: "insertMany",
				table: "users",
				rows: [
					{ id: null, email: "a", name: "A", role: "member", createdAt: 1 },
					{ id: null, email: "b", name: "B", role: "admin", createdAt: 2 },
				],
			},
			model,
		);
		expect(many.sql).toContain("VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?) RETURNING");
		expect(many.params).toHaveLength(10);

		const update = compileSqlite(
			{
				kind: "update",
				table: "users",
				set: { name: "Grace" },
				where: buildCondition(users, { id: 1 }),
			},
			model,
		);
		expect(update.sql).toBe(
			'UPDATE "users" SET "name" = ? WHERE "id" = ? RETURNING "id", "email", "name", "role", "createdAt"',
		);
		expect(update.params).toEqual(["Grace", 1]);

		const del = compileSqlite(
			{
				kind: "delete",
				table: "users",
				where: buildCondition(users, { id: 3 }),
			},
			model,
		);
		expect(del.sql).toBe(
			'DELETE FROM "users" WHERE "id" = ? RETURNING "id", "email", "name", "role", "createdAt"',
		);
		expect(del.params).toEqual([3]);
	});

	it("rejects an update with no where and an update with no set (F15, F24)", () => {
		expect(
			codeOf(() =>
				compileSqlite(
					{ kind: "update", table: "users", set: { name: "x" }, where: undefined as never },
					model,
				),
			),
		).toBe("KRF4001");
		expect(
			codeOf(() =>
				compileSqlite(
					{ kind: "delete", table: "users", where: undefined as never },
					model,
				),
			),
		).toBe("KRF4001");
		expect(
			codeOf(() =>
				compileSqlite(
					{
						kind: "update",
						table: "users",
						set: {},
						where: buildCondition(users, { id: 1 }),
					},
					model,
				),
			),
		).toBe("KRF4006");
	});

	it("builds conditions from filter objects and rejects bad ones", () => {
		expect(hasAnyCondition({})).toBe(false);
		expect(hasAnyCondition({ or: [] })).toBe(false);
		expect(hasAnyCondition({ or: [{}] })).toBe(false);
		expect(hasAnyCondition({ or: [{ name: "x" }] })).toBe(true);
		expect(hasAnyCondition({ name: "x" })).toBe(true);

		expect(codeOf(() => buildCondition(users, {}))).toBe("KRF4001");
		expect(codeOf(() => buildCondition(users, { or: [] }))).toBe("KRF4001");
		expect(codeOf(() => buildCondition(users, { or: [{}] }))).toBe("KRF4001");
		expect(codeOf(() => buildCondition(users, undefined))).toBe("KRF4001");
		expect(codeOf(() => buildCondition(users, { nope: 1 }))).toBe("KRF4005");
		expect(codeOf(() => buildCondition(users, { name: null }))).toBe("KRF4005");
		expect(codeOf(() => buildCondition(users, { name: { gt: "a" } }))).toBe("KRF4005");
		expect(codeOf(() => buildCondition(users, { views: { like: "x" } }))).toBe("KRF4005");
		expect(codeOf(() => buildCondition(users, { id: "not-a-number" }))).toBe("KRF4005");

		const comparison = buildCondition(posts, { views: { gt: 3, lte: 10 } });
		expect(comparison).toEqual({
			op: "and",
			terms: [
				{ op: "cmp", column: "views", operator: ">", value: 3 },
				{ op: "cmp", column: "views", operator: "<=", value: 10 },
			],
		});
	});

	it("validates order terms and paging", () => {
		expect(buildOrderBy(posts, [{ createdAt: "desc" }, { id: "asc" }])).toEqual([
			{ column: "createdAt", direction: "desc" },
			{ column: "id", direction: "asc" },
		]);
		expect(codeOf(() => buildOrderBy(posts, [{ nope: "asc" }]))).toBe("KRF4005");
		expect(codeOf(() => buildOrderBy(posts, [{ title: "up" }]))).toBe("KRF4005");
		expect(codeOf(() => validatePaging(10, undefined, 0, "posts"))).toBe("KRF4005");
		expect(codeOf(() => validatePaging(undefined, 5, 1, "posts"))).toBe("KRF4005");
		expect(codeOf(() => validatePaging(0, undefined, 1, "posts"))).toBe("KRF4005");
		expect(codeOf(() => validatePaging(1.5, undefined, 1, "posts"))).toBe("KRF4005");
		expect(codeOf(() => validatePaging(10, -1, 1, "posts"))).toBe("KRF4005");
		expect(() => validatePaging(10, 5, 1, "posts")).not.toThrow();
	});
});

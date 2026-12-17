import { describe, expect, it } from "vitest";
import { KerfletError } from "../../packages/kerflet/src/errors.ts";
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
import { assertUniqueColumnNames } from "../../packages/kerflet/src/schema/parse.ts";

function expectCode(fn: () => unknown): KerfletError {
	try {
		fn();
	} catch (error) {
		if (error instanceof KerfletError) {
			expect(error.hint).not.toBe("");
			expect(error.docs).toContain("#krf");
			return error;
		}
		throw error;
	}
	throw new Error("expected KerfletError");
}

const parseMeta = (raw: unknown): { tags: string[] } => {
	if (
		typeof raw !== "object" ||
		raw === null ||
		!Array.isArray((raw as { tags?: unknown }).tags)
	) {
		throw new Error("meta must be { tags: string[] }");
	}
	return raw as { tags: string[] };
};

describe("schema", () => {
	it("builds a schema model with kinds, defaults, indexes and relations", () => {
		const users = table("users", {
			id: id.integer(),
			email: text().unique(),
			bio: text().nullable(),
			role: enumOf("admin", "member").default("member"),
			createdAt: timestamp().defaultNow(),
		});
		const posts = table(
			"posts",
			{
				id: id.uuid(),
				authorId: integer().references("users", { onDelete: "cascade" }),
				title: text(),
				views: integer().default(0),
				ratio: real().default(1.5),
				published: boolean().default(false),
				meta: json(parseMeta).nullable(),
				createdAt: timestamp().defaultNow(),
			},
			[index("posts_author_created_idx", ["authorId", "createdAt"])],
		);
		const schema = defineSchema({ users, posts });
		const model = schema.model;
		expect([...model.tables.keys()]).toEqual(["users", "posts"]);

		const usersModel = model.tables.get("users")!;
		expect(usersModel.columns.map((column) => [column.name, column.kind, column.nullable, column.hasDefault])).toEqual([
			["id", "integer", false, false],
			["email", "text", false, false],
			["bio", "text", true, false],
			["role", "enum", false, true],
			["createdAt", "timestamp", false, true],
		]);
		expect(usersModel.columns[0]?.declaredType).toBe("INTEGER");
		expect(usersModel.columns[4]?.declaredType).toBe("KERFLET_INT_TIME");
		expect(usersModel.columns[4]?.defaultValue).toBeUndefined();
		expect(usersModel.columns[3]?.enumValues).toEqual(["admin", "member"]);
		expect(usersModel.indexes).toEqual([
			{ name: "users_email_key", columns: ["email"], unique: true },
		]);

		const postsModel = model.tables.get("posts")!;
		expect(postsModel.columns.find((c) => c.name === "id")?.declaredType).toBe("KERFLET_TEXT_UUID");
		expect(postsModel.columns.find((c) => c.name === "meta")?.declaredType).toBe("KERFLET_TEXT_JSON");
		expect(postsModel.columns.find((c) => c.name === "published")?.declaredType).toBe("KERFLET_INT_BOOL");
		expect(postsModel.foreignKeys).toEqual([
			{ column: "authorId", table: "users", onDelete: "cascade", relation: "author", inverse: "posts" },
		]);
		expect(postsModel.indexes.map((entry) => entry.name)).toEqual(["posts_author_created_idx"]);
	});

	it("derives relation names and honors overrides", () => {
		const users = table("users", { id: id.integer(), name: text() });
		const posts = table("posts", {
			id: id.uuid(),
			authorId: integer().references("users", { relation: "writer", inverse: "written" }),
		});
		const model = defineSchema({ users, posts }).model;
		expect(model.tables.get("posts")?.foreignKeys[0]).toMatchObject({
			relation: "writer",
			inverse: "written",
		});
	});

	it("KRF1001 duplicate column name", () => {
		const error = expectCode(() => assertUniqueColumnNames([{ name: "email" }, { name: "email" }]));
		expect(error.code).toBe("KRF1001");
	});

	it("KRF1002 foreign key target not found", () => {
		const posts = table("posts", { id: id.integer(), authorId: integer().references("ghosts") });
		const error = expectCode(() => defineSchema({ posts }));
		expect(error.code).toBe("KRF1002");
	});

	it("KRF1003 index column not found", () => {
		const users = table("users", { id: id.integer(), name: text() }, [index("users_name_idx", ["nickname"])]);
		const error = expectCode(() => defineSchema({ users }));
		expect(error.code).toBe("KRF1003");
		expect(error.detail.join(" ")).toContain("nickname");
	});

	it("KRF1004 default does not match column type", () => {
		const badText = table("a", { id: id.integer(), name: text().default(5 as unknown as string) });
		expect(expectCode(() => defineSchema({ a: badText })).code).toBe("KRF1004");
		const badEnum = table("b", { id: id.integer(), role: enumOf("admin", "member").default("owner" as "admin") });
		expect(expectCode(() => defineSchema({ b: badEnum })).code).toBe("KRF1004");
		const badInteger = table("c", { id: id.integer(), views: integer().default(1.5) });
		expect(expectCode(() => defineSchema({ c: badInteger })).code).toBe("KRF1004");
		const badTimestamp = table("d", { id: id.integer(), at: timestamp().default(new Date("nope")) });
		expect(expectCode(() => defineSchema({ d: badTimestamp })).code).toBe("KRF1004");
		const badJson = table("e", { id: id.integer(), meta: json(parseMeta).default({ tags: "no" } as unknown as { tags: string[] }) });
		expect(expectCode(() => defineSchema({ e: badJson })).code).toBe("KRF1004");
	});

	it("KRF1004 defaultNow on a non-timestamp column", () => {
		const error = expectCode(() => {
			const t = table("t", { id: id.integer(), name: text() });
			void t;
			(text() as unknown as { defaultNow(): unknown }).defaultNow();
		});
		expect(error.code).toBe("KRF1004");
	});

	it("KRF1005 table needs exactly one id column", () => {
		const none = table("users", { email: text() });
		expect(expectCode(() => defineSchema({ users: none })).code).toBe("KRF1005");
		const twice = table("users", { id: id.integer(), otherId: id.integer() });
		expect(expectCode(() => defineSchema({ users: twice })).code).toBe("KRF1005");
		const renamed = table("users", { userId: id.integer() });
		expect(expectCode(() => defineSchema({ users: renamed })).code).toBe("KRF1005");
		const plainId = table("users", { id: integer() });
		expect(expectCode(() => defineSchema({ users: plainId })).code).toBe("KRF1005");
	});

	it("KRF1006 json column needs a parser", () => {
		const users = table("users", { id: id.integer(), meta: json(undefined as unknown as (raw: unknown) => unknown) });
		expect(expectCode(() => defineSchema({ users })).code).toBe("KRF1006");
	});

	it("KRF1007 invalid identifier", () => {
		const badTable = table("Users", { id: id.integer() });
		expect(expectCode(() => defineSchema({ badTable })).code).toBe("KRF1007");
		const badColumn = table("users", { id: id.integer(), "user-name": text() });
		expect(expectCode(() => defineSchema({ users: badColumn })).code).toBe("KRF1007");
		const badIndex = table("users", { id: id.integer(), name: text() }, [index("Bad-Index", ["name"])]);
		expect(expectCode(() => defineSchema({ users: badIndex })).code).toBe("KRF1007");
	});

	it("KRF1008 foreign key type mismatch", () => {
		const users = table("users", { id: id.integer(), name: text() });
		const posts = table("posts", { id: id.integer(), authorId: text().references("users") });
		expect(expectCode(() => defineSchema({ users, posts })).code).toBe("KRF1008");
	});

	it("accepts camelCase identifiers", () => {
		const users = table("users", { id: id.integer(), displayName: text(), createdAt: timestamp() });
		const model = defineSchema({ users }).model;
		expect(model.tables.get("users")?.columns.map((column) => column.name)).toEqual([
			"id",
			"displayName",
			"createdAt",
		]);
	});

	it("KRF1009 defineSchema key must equal the table name", () => {
		const users = table("users", { id: id.integer(), name: text() });
		const error = expectCode(() => defineSchema({ accounts: users }));
		expect(error.code).toBe("KRF1009");
		expect(error.detail.join(" ")).toContain("export key accounts");
	});

	it("KRF1001 duplicate table definitions and case-insensitive collisions", () => {
		const first = table("users", { id: id.integer(), name: text() });
		const second = table("users", { id: id.integer(), email: text() });
		const duplicate = expectCode(() => defineSchema({ users: first, accounts: second }));
		expect(duplicate.code).toBe("KRF1001");
		expect(duplicate.detail.join(" ")).toContain("table users is defined twice as accounts");

		const upper = table("userA", { id: id.integer() });
		const lower = table("usera", { id: id.integer() });
		const collision = expectCode(() => defineSchema({ userA: upper, usera: lower }));
		expect(collision.code).toBe("KRF1001");
		expect(collision.detail.join(" ")).toContain("case-insensitive");
	});

	it("KRF1010 index names must be unique across the schema", () => {
		const users = table("users", { id: id.integer(), name: text() }, [index("dup_idx", ["name"])]);
		const posts = table("posts", { id: id.integer(), title: text() }, [index("dup_idx", ["title"])]);
		const error = expectCode(() => defineSchema({ users, posts }));
		expect(error.code).toBe("KRF1010");
		expect(error.detail.join(" ")).toContain("dup_idx");

		const plain = table("plain", { id: id.integer(), slug: text().unique() });
		const clash = table(
			"clash",
			{ id: id.integer(), slug: text() },
			[index("plain_slug_key", ["slug"])],
		);
		expect(expectCode(() => defineSchema({ plain, clash })).code).toBe("KRF1010");

		const alpha = table("alpha", { id: id.integer(), value: text() }, [index("dup_idx", ["value"])]);
		const beta = table("beta", { id: id.integer(), value: text() }, [index("dup_Idx", ["value"])]);
		const caseClash = expectCode(() => defineSchema({ alpha, beta }));
		expect(caseClash.code).toBe("KRF1010");
		expect(caseClash.detail.join(" ")).toContain("case-insensitive");

		const usersTable = table("userA", { id: id.integer() });
		const notes = table("notes", { id: id.integer(), body: text() }, [index("usera", ["body"])]);
		const tableClash = expectCode(() => defineSchema({ userA: usersTable, notes }));
		expect(tableClash.code).toBe("KRF1010");
		expect(tableClash.detail.join(" ")).toContain("share one namespace");
	});

	it("derives relation names from camelCase and snake_case foreign keys", () => {
		const users = table("users", { id: id.integer(), name: text() });
		const comments = table("comments", {
			id: id.integer(),
			author_id: integer().references("users"),
			editorId: integer().nullable().references("users"),
		});
		const model = defineSchema({ users, comments }).model;
		const fks = model.tables.get("comments")?.foreignKeys ?? [];
		expect(fks.map((fk) => [fk.column, fk.relation, fk.inverse])).toEqual([
			["author_id", "author", "comments"],
			["editorId", "editor", "comments"],
		]);
	});
});

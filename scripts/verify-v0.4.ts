import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const failures: string[] = [];

function check(name: string, ok: boolean, detail: string): void {
	if (ok) console.log(`ok    ${name}`);
	else {
		failures.push(`${name}: ${detail}`);
		console.log(`FAIL  ${name}: ${detail}`);
	}
}

function read(path: string): string {
	return readFileSync(join(ROOT, path), "utf8");
}

const pkg = JSON.parse(read("packages/kerflet/package.json")) as {
	name?: string;
	version?: string;
	files?: string[];
	repository?: { url?: string };
	homepage?: string;
	bugs?: { url?: string };
	keywords?: string[];
};
check("package version is 0.4.0", pkg.version === "0.4.0", `version=${pkg.version ?? "missing"}`);
check("package name is scoped", pkg.name === "@mq-dev/kerflet", `name=${pkg.name ?? "missing"}`);
check(
	"package metadata is publish-ready",
	existsSync(join(ROOT, "packages/kerflet/README.md")) &&
		existsSync(join(ROOT, "packages/kerflet/LICENSE")) &&
		pkg.repository?.url !== undefined &&
		pkg.homepage !== undefined &&
		pkg.bugs?.url !== undefined &&
		Array.isArray(pkg.keywords) &&
		pkg.keywords.length > 0 &&
		Array.isArray(pkg.files) &&
		pkg.files.includes("dist") &&
		pkg.files.includes("README.md") &&
		pkg.files.includes("LICENSE"),
	"missing README/LICENSE/repository/homepage/bugs/keywords/files",
);

const changelog = read("CHANGELOG.md");
check("changelog has 0.4.0 and 0.3.1 entries", changelog.includes("## 0.4.0") && changelog.includes("## 0.3.1"), "missing release entries");
const readme = read("README.md");
check(
	"README labels the 0.4 release",
	readme.includes("v0.4.0") && readme.includes("verify-v0.4.ts") && !readme.includes("v0.2 implemented") && !readme.includes("v0.2 supports"),
	"stale README version label",
);
const design = read("docs/design.md");
check("design contract labels 0.4", design.includes("v0.4 contract") && design.includes("NULLS LAST"), "stale design contract label");
const llms = read("docs/llms.txt");
check(
	"agent guide covers relation trees and groupBy modifiers",
	llms.includes("relation trees") && llms.includes("having") && llms.includes("NULLS LAST"),
	"missing 0.4 guidance",
);
const errors = read("docs/errors.md");
check(
	"error catalog drops the v0.2 relation-depth wording",
	errors.includes("Queries load up to two relation levels") && !errors.includes("`with` loads up to two relation levels"),
	"stale KRF4002 wording",
);
const failureModes = read("docs/failure-modes.md");
check(
	"failure catalog has F42 to F44",
	failureModes.includes("There are 44 entries") && failureModes.includes("F42") && failureModes.includes("F43") && failureModes.includes("F44"),
	"missing 0.4 failure modes",
);
const siteLayout = read("scripts/site/layout.ts");
const sitePages = read("scripts/site/pages.ts");
check("site labels the 0.4 version", siteLayout.includes("v0.4.0") && sitePages.includes("v0.4.0"), "stale site version");

const formalSkill = read(".cursor/skills/verify-kerflet-formal/SKILL.md");
const tla = read("formal/tla/KerfletClient.tla");
check(
	"formal model and coverage record cover savepoints",
	tla.includes("SpAbort") &&
		tla.includes("SpOnlyInTx") &&
		formalSkill.includes("Sync commit") &&
		!formalSkill.includes("7e2258ab4b1471294da31a04fa005ead9f11e478") &&
		!formalSkill.includes("7a94962ea59fb22bdc024925a7b607553cf80987"),
	"formal model or sync record is stale",
);

const pack = spawnSync("npm", ["pack", "--dry-run", "--json", "--silent"], {
	cwd: join(ROOT, "packages/kerflet"),
	encoding: "utf8",
	shell: process.platform === "win32",
});
let packFiles: string[] = [];
try {
	const parsed = JSON.parse(pack.stdout) as Record<string, { files?: Array<{ path: string }> }>;
	packFiles = Object.values(parsed)[0]?.files?.map((file) => file.path) ?? [];
} catch {
	packFiles = [];
}
check(
	"tarball contains dist, README and LICENSE",
	packFiles.includes("package.json") &&
		packFiles.includes("README.md") &&
		packFiles.includes("LICENSE") &&
		packFiles.includes("dist/index.js") &&
		packFiles.includes("dist/cli/main.js"),
	`pack status=${pack.status}, files=${packFiles.length}`,
);

type DriverLike = {
	dialect: "sqlite" | "postgres";
	exec(sql: string): Promise<void> | void;
	all(sql: string, params?: readonly unknown[]): Promise<Record<string, unknown>[]>;
	get(sql: string, params?: readonly unknown[]): Promise<Record<string, unknown> | undefined>;
	run(sql: string, params?: readonly unknown[]): Promise<{ changes: number }>;
	close(): Promise<void> | void;
};
type TableQuery = {
	insert(values: Record<string, unknown>): Promise<Record<string, unknown>>;
	findMany(args?: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
	findOne(args: Record<string, unknown>): Promise<Record<string, unknown> | null>;
	groupBy(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
};
type QueryLike = {
	users: TableQuery;
	posts: TableQuery;
	sql(strings: TemplateStringsArray, ...values: unknown[]): { run(): Promise<unknown> };
	close(): Promise<void>;
};
type IntBuilder = { references(table: string, options?: Record<string, unknown>): unknown; nullable(): IntBuilder };
type SchemaBuilders = {
	defineSchema(tables: Record<string, unknown>): unknown;
	table(name: string, columns: Record<string, unknown>): unknown;
	id: { integer(): unknown; uuid(): unknown };
	integer(): IntBuilder;
	text(): { unique(): unknown };
	real(): { nullable(): unknown };
	boolean(): { default(value: boolean): unknown };
	timestamp(): { defaultNow(): unknown };
	json(parser: (raw: unknown) => unknown): { nullable(): unknown };
};
const loadDist = async (path: string): Promise<unknown> => await import(new URL(path, import.meta.url).href);
const kerflet = (await loadDist("../packages/kerflet/dist/client/client.js")) as {
	createClientWithDriver(options: { schema: unknown; database: string; dialect: "sqlite" }, driver: DriverLike): QueryLike;
};
const drivers = (await loadDist("../packages/kerflet/dist/sqlite/driver.js")) as {
	openSqliteDriver(path: string): DriverLike;
};
const builders = (await loadDist("../packages/kerflet/dist/schema/index.js")) as SchemaBuilders;
const { defineSchema, table, id, integer, text, real, boolean, timestamp, json } = builders;

const parseMeta = (raw: unknown): unknown => {
	if (
		typeof raw !== "object" ||
		raw === null ||
		!Array.isArray((raw as { tags?: unknown }).tags)
	) {
		throw new Error("meta needs tags array");
	}
	return raw;
};
const schema = defineSchema({
	users: table("users", {
		id: id.integer(),
		name: text(),
		role: text(),
		createdAt: timestamp().defaultNow(),
	}),
	posts: table("posts", {
		id: id.uuid(),
		authorId: integer().references("users", { onDelete: "cascade" }),
		reviewerId: integer().nullable().references("users", { relation: "reviewer", inverse: "reviewedPosts" }),
		title: text(),
		views: integer().nullable(),
		rating: real().nullable(),
		published: boolean().default(false),
		meta: json(parseMeta).nullable(),
		createdAt: timestamp().defaultNow(),
	}),
});

const raw = drivers.openSqliteDriver(":memory:");
const counts = { all: 0 };
const counted: DriverLike = {
	dialect: raw.dialect,
	exec: (sql) => raw.exec(sql),
	all: async (sql, params) => {
		counts.all += 1;
		return await raw.all(sql, params);
	},
	get: (sql, params) => raw.get(sql, params),
	run: (sql, params) => raw.run(sql, params),
	close: () => raw.close(),
};
const db = kerflet.createClientWithDriver({ schema, database: ":memory:", dialect: "sqlite" }, counted);
const reset = (): void => {
	counts.all = 0;
};

async function expectError(code: string, fn: () => Promise<unknown>): Promise<{ detail?: unknown; hint?: unknown }> {
	try {
		await fn();
		assert.fail(`expected ${code}`);
	} catch (error) {
		const typed = error as { code?: string; detail?: unknown; hint?: unknown };
		assert.equal(typed.code, code, `expected ${code}, got ${typed.code ?? "unknown"}`);
		return { detail: typed.detail, hint: typed.hint };
	}
}

try {
	await db.sql`CREATE TABLE "users" ("id" INTEGER PRIMARY KEY, "name" TEXT NOT NULL, "role" TEXT NOT NULL, "createdAt" INTEGER NOT NULL)`.run();
	await db.sql`CREATE TABLE "posts" ("id" TEXT PRIMARY KEY, "authorId" INTEGER NOT NULL, "reviewerId" INTEGER, "title" TEXT NOT NULL, "views" INTEGER, "rating" REAL, "published" INTEGER NOT NULL DEFAULT 0, "meta" TEXT, "createdAt" INTEGER NOT NULL)`.run();
	const ada = await db.users.insert({ name: "Ada", role: "admin" });
	const bob = await db.users.insert({ name: "Bob", role: "member" });
	await db.users.insert({ name: "Carol", role: "member" });
	const p1 = await db.posts.insert({ authorId: ada.id, title: "A", views: 10, rating: 4.5, published: true, meta: { tags: ["x"] } });
	const p2 = await db.posts.insert({ authorId: ada.id, reviewerId: bob.id, title: "B", views: 20, rating: 4.5, published: false, meta: null });
	const p3 = await db.posts.insert({ authorId: bob.id, title: "C", views: 5, rating: 3, published: true, meta: null });
	const p4 = await db.posts.insert({ authorId: bob.id, title: "D", views: null, rating: null, published: true, meta: null });
	void p4;

	reset();
	const nestedWith = await db.users.findMany({
		where: { id: ada.id },
		with: { posts: { with: { author: true } } },
	});
	assert.equal(counts.all, 3);
	const nestedPosts = nestedWith[0]!.posts as Array<Record<string, unknown>>;
	assert.equal(nestedPosts.length, 2);
	for (const post of nestedPosts) assert.equal((post.author as Record<string, unknown>).name, "Ada");
	check("inverse-to-forward with regression", true, "");

	reset();
	const selected = await db.posts.findMany({
		where: { id: { in: [p1.id, p2.id, p3.id] } },
		orderBy: [{ title: "asc" }],
		select: {
			id: true,
			title: true,
			rating: true,
			author: { select: { id: true, name: true } },
			reviewer: { select: { name: true } },
		},
	});
	assert.equal(counts.all, 3);
	assert.equal(selected.length, 3);
	assert.deepEqual(Object.keys(selected[0]!).toSorted(), ["author", "id", "rating", "reviewer", "title"]);
	assert.equal((selected[0]!.author as Record<string, unknown>).name, "Ada");
	assert.equal(selected[0]!.reviewer, null);
	assert.equal((selected[1]!.reviewer as Record<string, unknown>).name, "Bob");
	assert.equal("authorId" in selected[0]!, false);
	assert.equal("reviewerId" in selected[0]!, false);
	check("select relation tree hides join keys and counts queries", true, "");

	reset();
	const nestedSelect = await db.users.findMany({
		where: { id: ada.id },
		select: { name: true, posts: { select: { title: true, author: { select: { name: true } } } } },
	});
	assert.equal(counts.all, 3);
	assert.deepEqual(Object.keys(nestedSelect[0]!).toSorted(), ["name", "posts"]);
	const nestedSelectPosts = nestedSelect[0]!.posts as Array<Record<string, unknown>>;
	assert.deepEqual(nestedSelectPosts.map((post) => post.title).toSorted(), ["A", "B"]);
	for (const post of nestedSelectPosts) assert.equal((post.author as Record<string, unknown>).name, "Ada");
	check("two-level select relation tree counts queries", true, "");

	await expectError("KRF4005", () => db.posts.findMany({ select: { title: true }, with: { author: true } }));
	await expectError("KRF4005", () => db.posts.findMany({ select: { author: false } }));
	await expectError("KRF4005", () => db.posts.findMany({ select: { author: { select: {} } } }));
	const deepError = await expectError("KRF4002", () =>
		db.posts.findMany({
			select: {
				title: true,
				author: { select: { name: true, posts: { select: { title: true, author: { select: { name: true } } } } } },
			},
		}),
	);
	assert.equal(String(depthText(deepError.detail)).includes("v0.2"), false);
	check("select errors use KRF4005/KRF4002 without v0.2 wording", true, "");

	await db.sql`UPDATE "posts" SET "meta" = '{"tags":"bad"}' WHERE "id" = ${p1.id}`.run();
	await expectError("KRF4004", () => db.posts.findOne({ where: { id: p1.id }, select: { meta: true } }));
	check("select partial parser reports KRF4004", true, "");

	const groupedAsc = await db.posts.groupBy({
		by: ["rating"],
		aggregates: { rows: { count: true }, total: { sum: "views" } },
		having: { rows: { gte: 1 } },
		orderBy: [{ rating: "asc" }],
		limit: 2,
		offset: 0,
	});
	assert.deepEqual(groupedAsc, [
		{ rating: 3, rows: 1, total: 5 },
		{ rating: 4.5, rows: 2, total: 30 },
	]);
	const groupedDesc = await db.posts.groupBy({
		by: ["rating"],
		aggregates: { rows: { count: true }, total: { sum: "views" } },
		orderBy: [{ rating: "desc" }],
		limit: 2,
	});
	assert.deepEqual(groupedDesc, [
		{ rating: null, rows: 1, total: null },
		{ rating: 4.5, rows: 2, total: 30 },
	]);
	const havingOnly = await db.posts.groupBy({
		by: ["authorId"],
		aggregates: { rows: { count: true }, total: { sum: "views" } },
		having: { rows: { gte: 2 }, total: { gt: 10 } },
		orderBy: [{ total: "desc" }],
	});
	assert.deepEqual(havingOnly, [{ authorId: ada.id, rows: 2, total: 30 }]);
	await expectError("KRF4005", () =>
		db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, having: { nope: { gte: 1 } } }),
	);
	await expectError("KRF4005", () =>
		db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, limit: 1 }),
	);
	check("groupBy having, ordering, paging and null placement", true, "");
} catch (error) {
	const detail = error instanceof Error && "detail" in error && Array.isArray((error as { detail?: unknown }).detail)
		? ` ${(error as { detail: unknown[] }).detail.join(" | ")}`
		: "";
	check("0.4 runtime behavior", false, `${error instanceof Error ? error.message : String(error)}${detail}`);
} finally {
	await db.close();
}

function depthText(detail: unknown): string {
	return Array.isArray(detail) ? detail.join(" ") : String(detail ?? "");
}

if (failures.length > 0) {
	console.error(`verify-v0.4: ${failures.length} check(s) failed`);
	process.exit(1);
}
console.log("verify-v0.4: all checks passed");

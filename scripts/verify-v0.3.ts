import { strict as assert } from "node:assert";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
type QueryLike = {
	users: {
		insert(values: { name: string }): Promise<{ id: number }>;
	};
	posts: {
		insert(values: Record<string, unknown>): Promise<{ id: string }>;
		count(args?: { where?: Record<string, unknown> }): Promise<number>;
		sum(args: { column: string; where?: Record<string, unknown> }): Promise<number | null>;
		avg(args: { column: string; where?: Record<string, unknown> }): Promise<number | null>;
		findMany(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
		findOne(args: Record<string, unknown>): Promise<Record<string, unknown> | null>;
		groupBy(args: Record<string, unknown>): Promise<Array<Record<string, unknown>>>;
	};
	sql(strings: TemplateStringsArray, ...values: unknown[]): { run(): Promise<unknown> };
	transaction<R>(fn: (tx: QueryLike) => Promise<R>): Promise<R>;
	close(): Promise<void>;
};

const loadDist = async (path: string): Promise<unknown> =>
	await import(new URL(path, import.meta.url).href);
const kerflet = (await loadDist("../packages/kerflet/dist/index.js")) as {
	createClient(options: { schema: unknown; database: string }): QueryLike;
};
const schemaRuntime = (await loadDist("../packages/kerflet/dist/schema/index.js")) as {
	defineSchema(tables: Record<string, unknown>): unknown;
	table(name: string, columns: Record<string, unknown>): unknown;
	id: { integer(): unknown; uuid(): unknown };
	integer(): { references(table: string, options: Record<string, unknown>): unknown; nullable(): unknown };
	text(): { unique(): unknown };
	boolean(): { default(value: boolean): unknown };
	timestamp(): { defaultNow(): unknown };
};
const { createClient } = kerflet;
const { defineSchema, table, id, integer, text, boolean, timestamp } = schemaRuntime;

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
const versionParts = (pkg.version ?? "").split(".").map((part) => Number(part));
const versionAtLeastV031 =
	versionParts.length === 3 &&
	versionParts.every((part) => Number.isInteger(part) && part >= 0) &&
	(versionParts[0] > 0 || versionParts[1] > 3 || (versionParts[1] === 3 && versionParts[2] >= 1));
check("package version is 0.3.1 or later", versionAtLeastV031, `version=${pkg.version ?? "missing"}`);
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
check(
	"changelog has 0.3.0 and 0.2.0 entries",
	changelog.includes("## 0.3.1") && changelog.includes("## 0.3.0") && changelog.includes("## 0.2.0"),
	"missing release entries",
);
const readme = read("README.md");
check(
	"README labels the 0.3 release",
	(readme.includes("v0.3") || readme.includes("v0.4")) &&
		!readme.includes("v0.2 implemented") &&
		!readme.includes("v0.2 supports"),
	"stale README version label",
);
const design = read("docs/design.md");
check(
	"design contract labels 0.3",
	(design.includes("v0.3 contract") || design.includes("v0.4 contract")) && !design.includes("v0.2 contract"),
	"stale design contract label",
);
const llms = read("docs/llms.txt");
check(
	"agent guide covers the 0.3 query APIs",
	llms.includes("groupBy") && llms.includes("select narrows") && llms.includes("sum({ column"),
	"missing 0.3 guidance",
);

const formalSkill = read(".cursor/skills/verify-kerflet-formal/SKILL.md");
const tla = read("formal/tla/KerfletClient.tla");
check(
	"formal model and coverage record cover savepoints",
	tla.includes("SpAbort") &&
		tla.includes("SpOnlyInTx") &&
		formalSkill.includes("Sync commit") &&
		!formalSkill.includes("7e2258ab4b1471294da31a04fa005ead9f11e478"),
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

const schema = defineSchema({
	users: table("users", {
		id: id.integer(),
		name: text(),
	}),
	posts: table("posts", {
		id: id.uuid(),
		authorId: integer().references("users", { onDelete: "cascade" }),
		title: text(),
		views: integer().nullable(),
		published: boolean().default(false),
		createdAt: timestamp().defaultNow(),
	}),
});
const db = createClient({ schema, database: ":memory:" });
try {
	await db.sql`CREATE TABLE "users" ("id" INTEGER PRIMARY KEY, "name" TEXT NOT NULL)`.run();
	await db.sql`CREATE TABLE "posts" ("id" TEXT PRIMARY KEY, "authorId" INTEGER NOT NULL, "title" TEXT NOT NULL, "views" INTEGER, "published" INTEGER NOT NULL DEFAULT 0, "createdAt" INTEGER NOT NULL)`.run();
	const user = await db.users.insert({ name: "Ada" });
	await db.posts.insert({ authorId: user.id, title: "First", views: 10, published: true });
	await db.posts.insert({ authorId: user.id, title: "Second", views: 5 });
	await db.posts.insert({ authorId: user.id, title: "Third", views: null });

	assert.equal(await db.posts.count(), 3);
	assert.equal(await db.posts.count({ where: { published: true } }), 1);
	assert.equal(await db.posts.sum({ column: "views" }), 15);
	assert.equal(await db.posts.avg({ column: "views" }), 7.5);
	assert.equal(await db.posts.sum({ column: "views", where: { published: true } }), 10);

	const selected = await db.posts.findMany({
		where: { title: "First" },
		select: { title: true, views: true },
	});
	assert.deepEqual(selected, [{ title: "First", views: 10 }]);
	assert.deepEqual(
		await db.posts.findOne({ where: { title: "First" }, select: { title: true } }),
		{ title: "First" },
	);

	const grouped = await db.posts.groupBy({
		by: ["authorId"],
		aggregates: { rows: { count: true }, total: { sum: "views" } },
	});
	assert.deepEqual(grouped, [{ authorId: user.id, rows: 3, total: 15 }]);

	await db.transaction(async (tx) => {
		await tx.posts.insert({ authorId: user.id, title: "Outer", views: 1 });
		await tx
			.transaction(async (inner) => {
				await inner.posts.insert({ authorId: user.id, title: "Inner", views: 2 });
				throw new Error("rollback inner");
			})
			.catch(() => undefined);
		assert.deepEqual(
			await tx.posts.findMany({ select: { title: true }, where: { title: "Outer" } }),
			[{ title: "Outer" }],
		);
	});
	assert.equal(await db.posts.count({ where: { title: "Inner" } }), 0);
	assert.equal(await db.posts.count({ where: { title: "Outer" } }), 1);
	check("0.3 runtime behavior", true, "");
} catch (error) {
	const detail = error instanceof Error && "detail" in error && Array.isArray((error as { detail?: unknown }).detail)
		? ` ${(error as { detail: unknown[] }).detail.join(" | ")}`
		: "";
	check("0.3 runtime behavior", false, `${error instanceof Error ? error.message : String(error)}${detail}`);
} finally {
	await db.close();
}

if (failures.length > 0) {
	console.error(`verify-v0.3: ${failures.length} check(s) failed`);
	process.exit(1);
}
console.log("verify-v0.3: all checks passed");

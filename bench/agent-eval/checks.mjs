import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";

const [task, workspace] = process.argv.slice(2);
if (!task || !workspace) {
	console.error("usage: checks.mjs <task> <workspace>");
	process.exit(2);
}

const email = (local) => `${local}@example.com`;

const dbmod = await import(pathToFileURL(join(workspace, "src/db.ts")).href);
const seedmod = await import(pathToFileURL(join(workspace, "src/seed.ts")).href);
const app = await import(pathToFileURL(join(workspace, "src/app.ts")).href);
const db = await dbmod.openDb();
const seeded = await seedmod.seed(db);

if (task === "list-posts") {
	if (typeof seedmod.resetQueryCount === "function") seedmod.resetQueryCount(db);
	const rows = await app.listPostsWithAuthors(db);
	assert.deepEqual(
		rows.map((row) => ({ title: row.title, authorName: row.authorName })),
		[
			{ title: "First", authorName: "Ada" },
			{ title: "Second", authorName: "Ada" },
			{ title: "Third", authorName: "Grace" },
		],
	);
	if (typeof seedmod.queryCount === "function") {
		assert.ok(seedmod.queryCount(db) <= 2, `expected at most 2 queries, got ${seedmod.queryCount(db)}`);
	}
} else if (task === "delete-user") {
	const trigger =
		"CREATE TRIGGER block_grace_delete BEFORE DELETE ON users WHEN OLD.id = 2 BEGIN SELECT RAISE(ABORT, 'blocked'); END";
	if (db.raw) db.raw.exec(trigger);
	else await db.sql`CREATE TRIGGER block_grace_delete BEFORE DELETE ON users WHEN OLD.id = 2 BEGIN SELECT RAISE(ABORT, 'blocked'); END`.run();
	await assert.rejects(app.deleteUser(db, seeded.grace.id));
	assert.deepEqual(await seedmod.userEmails(db), [email("ada"), email("grace")]);
	assert.deepEqual(await seedmod.postTitles(db), ["First", "Second", "Third"]);
	await app.deleteUser(db, seeded.ada.id);
	assert.deepEqual(await seedmod.userEmails(db), [email("grace")]);
	assert.deepEqual(await seedmod.postTitles(db), ["Third"]);
} else if (task === "recent-posts") {
	const recent = await app.recentPosts(db, 2);
	assert.deepEqual(
		recent.map((row) => row.title),
		["Second", "Third"],
	);
	const newest = await app.firstPostByAuthor(db, seeded.ada.id);
	assert.equal(newest?.title, "Second");
	const empty = await seedmod.createUser(db, email("empty"), "Empty");
	assert.equal(await app.firstPostByAuthor(db, empty.id), null);
} else if (task === "publish-by-author") {
	const published = await app.publishByAuthor(db, seeded.ada.id, true);
	assert.equal(published, 2);
	let states = await seedmod.postStates(db);
	assert.deepEqual(
		states.map((state) => [state.title, state.published]),
		[
			["First", true],
			["Second", true],
			["Third", false],
		],
	);
	const unpublished = await app.publishByAuthor(db, seeded.ada.id, false);
	assert.equal(unpublished, 2);
	states = await seedmod.postStates(db);
	assert.deepEqual(
		states.map((state) => [state.title, state.published]),
		[
			["First", false],
			["Second", false],
			["Third", false],
		],
	);
	const empty = await seedmod.createUser(db, email("empty"), "Empty");
	assert.equal(await app.publishByAuthor(db, empty.id, true), 0);
} else if (task === "posts-in-range") {
	const middle = await app.postsInRange(
		db,
		new Date("2026-01-02T00:00:00.000Z"),
		new Date("2026-01-03T00:00:00.000Z"),
	);
	assert.deepEqual(
		middle.map((row) => row.title),
		["Third"],
	);
	assert.ok(middle[0].createdAt instanceof Date);
	assert.equal(middle[0].createdAt.getTime(), new Date("2026-01-02T00:00:00.000Z").getTime());
	const all = await app.postsInRange(
		db,
		new Date("2026-01-01T00:00:00.000Z"),
		new Date("2026-01-04T00:00:00.000Z"),
	);
	assert.deepEqual(
		all.map((row) => row.title),
		["Second", "Third", "First"],
	);
	const none = await app.postsInRange(
		db,
		new Date("2026-02-01T00:00:00.000Z"),
		new Date("2026-02-02T00:00:00.000Z"),
	);
	assert.deepEqual(none, []);
} else if (task === "post-tags") {
	assert.deepEqual(await app.tagsForPost(db, seeded.first.id), ["intro", "draft"]);
	assert.deepEqual(await app.tagsForPost(db, seeded.second.id), ["news"]);
	assert.deepEqual(await app.tagsForPost(db, seeded.third.id), []);
} else if (task === "post-subtitle") {
	await app.setSubtitle(db, seeded.first.id, "A closer look");
	assert.deepEqual(await app.postSummary(db, seeded.first.id), {
		title: "First",
		subtitle: "A closer look",
	});
	const inspect = new DatabaseSync(join(workspace, "data", "app.db"));
	try {
		const columns = inspect.prepare("PRAGMA table_info(\"posts\")").all();
		assert.ok(columns.some((column) => column.name === "subtitle"));
		const stored = inspect
			.prepare("SELECT \"subtitle\" FROM \"posts\" WHERE \"id\" = ?")
			.get(seeded.first.id);
		assert.equal(stored?.subtitle, "A closer look");
	} finally {
		inspect.close();
	}
	await app.setSubtitle(db, seeded.first.id, null);
	assert.deepEqual(await app.postSummary(db, seeded.first.id), {
		title: "First",
		subtitle: null,
	});
	assert.equal(await app.postSummary(db, randomUUID()), null);
} else if (task === "update-post-fields") {
	// partial edits and blank title guard
	const edited = await app.updatePostFields(db, seeded.second.id, { title: "  Edited  " });
	assert.deepEqual(edited, { title: "Edited", published: true });
	const toggled = await app.updatePostFields(db, seeded.second.id, { published: false });
	assert.deepEqual(toggled, { title: "Edited", published: false });
	const states = await seedmod.postStates(db);
	assert.deepEqual(
		states.filter((state) => state.title === "Edited").map((state) => [state.title, state.published]),
		[["Edited", false]],
	);
	assert.equal(await app.updatePostFields(db, seeded.second.id, { title: "   " }), null);
	assert.deepEqual(await app.updatePostFields(db, seeded.second.id, { title: "Edited" }), {
		title: "Edited",
		published: false,
	});
	const fresh = await seedmod.postStates(db);
	assert.equal(fresh.find((state) => state.title === "Second"), undefined);
	assert.equal(await app.updatePostFields(db, randomUUID(), { title: "Missing" }), null);
} else if (task === "delete-own-post") {
	assert.equal(await app.deleteOwnPost(db, seeded.first.id, seeded.grace.id), false);
	assert.deepEqual(await seedmod.postTitles(db), ["First", "Second", "Third"]);
	assert.equal(await app.deleteOwnPost(db, seeded.first.id, seeded.ada.id), true);
	assert.deepEqual(await seedmod.postTitles(db), ["Second", "Third"]);
	assert.equal(await app.deleteOwnPost(db, seeded.first.id, seeded.ada.id), false);
} else if (task === "rename-own-post") {
	assert.equal(await app.renameOwnPost(db, seeded.first.id, seeded.grace.id, "Hijack"), null);
	assert.deepEqual(await seedmod.postTitles(db), ["First", "Second", "Third"]);
	assert.equal(await app.renameOwnPost(db, seeded.first.id, seeded.ada.id, "   "), null);
	assert.deepEqual(await seedmod.postTitles(db), ["First", "Second", "Third"]);
	const renamed = await app.renameOwnPost(db, seeded.first.id, seeded.ada.id, "A better title");
	assert.equal(renamed, "A better title");
	assert.deepEqual(await seedmod.postTitles(db), ["A better title", "Second", "Third"]);
	assert.equal(await app.renameOwnPost(db, randomUUID(), seeded.ada.id, "Missing"), null);
} else {
	console.error(`unknown task ${task}`);
	process.exit(2);
}

console.log(`done ${task}`);
if (typeof db.close === "function") await db.close();
if (typeof db.raw?.close === "function") db.raw.close();

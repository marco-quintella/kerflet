import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const [task, workspace] = process.argv.slice(2);
if (!task || !workspace) {
	console.error("usage: check.mjs <task> <workspace>");
	process.exit(2);
}

const email = (local) => `${local}@example.com`;

const dbmod = await import(pathToFileURL(join(workspace, "src/db.ts")).href);
const app = await import(pathToFileURL(join(workspace, "src/app.ts")).href);
const db = await dbmod.openDb();
const seeded = await dbmod.seed(db);

if (task === "list-posts") {
	const rows = await app.listPostsWithAuthors(db);
	assert.deepEqual(
		rows.map((row) => ({ title: row.title, authorName: row.authorName })),
		[
			{ title: "First", authorName: "Ada" },
			{ title: "Second", authorName: "Ada" },
			{ title: "Third", authorName: "Grace" },
		],
	);
} else if (task === "delete-user") {
	await app.deleteUser(db, seeded.ada.id);
	assert.deepEqual(await dbmod.userEmails(db), [email("grace")]);
	assert.deepEqual(await dbmod.postTitles(db), ["Third"]);
} else if (task === "recent-posts") {
	const recent = await app.recentPosts(db, 2);
	assert.deepEqual(
		recent.map((row) => row.title),
		["Second", "Third"],
	);
	const newest = await app.firstPostByAuthor(db, seeded.ada.id);
	assert.equal(newest?.title, "Second");
	const empty = await dbmod.createUser(db, email("empty"), "Empty");
	assert.equal(await app.firstPostByAuthor(db, empty.id), null);
} else {
	console.error(`unknown task ${task}`);
	process.exit(2);
}
console.log(`check ${task}: pass`);
if (typeof db.close === "function") await db.close();

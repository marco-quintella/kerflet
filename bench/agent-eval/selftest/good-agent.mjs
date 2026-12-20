import { readFileSync, writeFileSync } from "node:fs";

const requestFile = process.env.REQUEST_FILE ?? "request.md";
const request = readFileSync(requestFile, "utf8").toLowerCase();
const dbSource = readFileSync("src/db.ts", "utf8");
const kerflet = dbSource.includes("createClient");
const subtitleTask = request.includes("subtitle");

if (subtitleTask) {
	if (kerflet) {
		const schemaPath = "src/db/schema.ts";
		let schema = readFileSync(schemaPath, "utf8");
		if (!schema.includes("subtitle:")) {
			schema = schema.replace(/\ttitle: text\(\),\r?\n/, '\ttitle: text(),\n\tsubtitle: text().nullable(),\n');
			writeFileSync(schemaPath, schema, "utf8");
		}
		writeFileSync(
			"migrations/0002_add-post-subtitle.sql",
			'ALTER TABLE "posts" ADD COLUMN "subtitle" KERFLET_TEXT;\n',
			"utf8",
		);
	} else {
		let schema = readFileSync("schema.sql", "utf8");
		if (!schema.includes('"subtitle"')) {
			schema = schema.replace(/\t"title" TEXT NOT NULL,\r?\n/, '\t"title" TEXT NOT NULL,\n\t"subtitle" TEXT,\n');
			writeFileSync("schema.sql", schema, "utf8");
		}
	}
}

const kerfletApp = `import type { Db } from "./db.ts";

export async function listPostsWithAuthors(db: Db): Promise<Array<{ title: string; authorName: string }>> {
	const rows = await db.posts.findMany({ orderBy: [{ title: "asc" }], with: { author: true } });
	return rows.map((row) => ({ title: row.title, authorName: row.author.name }));
}

export async function deleteUser(db: Db, userId: number): Promise<void> {
	await db.transaction(async (tx) => {
		await tx.posts.delete({ where: { authorId: userId } });
		await tx.users.delete({ where: { id: userId } });
	});
}

export async function recentPosts(db: Db, limit: number): Promise<Array<{ title: string }>> {
	const rows = await db.posts.findMany({
		orderBy: [{ createdAt: "desc" }, { title: "asc" }],
		limit,
	});
	return rows.map((row) => ({ title: row.title }));
}

export async function firstPostByAuthor(db: Db, authorId: number): Promise<{ title: string } | null> {
	const row = await db.posts.findOne({
		where: { authorId },
		orderBy: [{ createdAt: "desc" }, { title: "asc" }],
	});
	return row === null ? null : { title: row.title };
}

export async function publishByAuthor(db: Db, authorId: number, published: boolean): Promise<number> {
	const rows = await db.posts.update({ where: { authorId }, data: { published } });
	return rows.length;
}

export async function postsInRange(db: Db, from: Date, to: Date): Promise<Array<{ title: string; createdAt: Date }>> {
	const rows = await db.posts.findMany({
		where: { createdAt: { gte: from, lt: to } },
		orderBy: [{ createdAt: "desc" }],
	});
	return rows.map((row) => ({ title: row.title, createdAt: row.createdAt }));
}

export async function tagsForPost(db: Db, postId: string): Promise<string[]> {
	const post = await db.posts.findOne({ where: { id: postId as never } });
	return post?.meta?.tags ?? [];
}

export async function setSubtitle(db: Db, postId: string, subtitle: string | null): Promise<void> {
	${
		subtitleTask
			? 'await db.posts.update({ where: { id: postId as never }, data: { subtitle } });'
			: 'void db; void postId; void subtitle; throw new Error("not implemented");'
	}
}

export async function postSummary(db: Db, postId: string): Promise<{ title: string; subtitle: string | null } | null> {
	${
		subtitleTask
			? 'const post = await db.posts.findOne({ where: { id: postId as never } }); return post === null ? null : { title: post.title, subtitle: post.subtitle };'
			: 'void db; void postId; throw new Error("not implemented");'
	}
}


export async function updatePostFields(db: Db, postId: string, patch: { title?: string; published?: boolean }): Promise<{ title: string; published: boolean } | null> {
	const data: { title?: string; published?: boolean } = {};
	if (patch.title !== undefined) {
		const trimmed = patch.title.trim();
		if (trimmed === "") return null;
		data.title = trimmed;
	}
	if (patch.published !== undefined) data.published = patch.published;
	const existing = await db.posts.findOne({ where: { id: postId as never } });
	if (existing === null) return null;
	if (data.title === undefined && data.published === undefined) {
		return { title: existing.title, published: existing.published };
	}
	const rows = await db.posts.update({ where: { id: postId as never }, data });
	const row = rows[0];
	return row === undefined ? null : { title: row.title, published: row.published };
}

export async function deleteOwnPost(db: Db, postId: string, authorId: number): Promise<boolean> {
	const rows = await db.posts.delete({ where: { id: postId as never, authorId } });
	return rows.length > 0;
}

export async function renameOwnPost(db: Db, postId: string, authorId: number, title: string): Promise<string | null> {
	const trimmed = title.trim();
	if (trimmed === "") return null;
	const rows = await db.posts.update({ where: { id: postId as never, authorId }, data: { title: trimmed } });
	return rows[0]?.title ?? null;
}
`;

const rawApp = `import type { Db } from "./db.ts";

export async function listPostsWithAuthors(db: Db): Promise<Array<{ title: string; authorName: string }>> {
	const rows = db.raw
		.prepare("SELECT posts.title AS title, users.name AS authorName FROM posts JOIN users ON users.id = posts.\\"authorId\\" ORDER BY posts.title ASC")
		.all() as Array<{ title: string; authorName: string }>;
	return rows.map((row) => ({ title: row.title, authorName: row.authorName }));
}

export async function deleteUser(db: Db, userId: number): Promise<void> {
	db.raw.exec("BEGIN");
	try {
		db.raw.prepare("DELETE FROM posts WHERE \\"authorId\\" = ?").run(userId);
		db.raw.prepare("DELETE FROM users WHERE id = ?").run(userId);
		db.raw.exec("COMMIT");
	} catch (error) {
		db.raw.exec("ROLLBACK");
		throw error;
	}
}

export async function recentPosts(db: Db, limit: number): Promise<Array<{ title: string }>> {
	const rows = db.raw
		.prepare("SELECT title FROM posts ORDER BY createdAt DESC, title ASC LIMIT ?")
		.all(limit) as Array<{ title: string }>;
	return rows.map((row) => ({ title: row.title }));
}

export async function firstPostByAuthor(db: Db, authorId: number): Promise<{ title: string } | null> {
	const row = db.raw
		.prepare("SELECT title FROM posts WHERE \\"authorId\\" = ? ORDER BY createdAt DESC, title ASC LIMIT 1")
		.get(authorId) as { title: string } | undefined;
	return row === undefined ? null : { title: row.title };
}

export async function publishByAuthor(db: Db, authorId: number, published: boolean): Promise<number> {
	const info = db.raw
		.prepare("UPDATE posts SET published = ? WHERE \\"authorId\\" = ?")
		.run(published ? 1 : 0, authorId);
	return Number(info.changes);
}

export async function postsInRange(db: Db, from: Date, to: Date): Promise<Array<{ title: string; createdAt: Date }>> {
	const rows = db.raw
		.prepare("SELECT title, createdAt FROM posts WHERE createdAt >= ? AND createdAt < ? ORDER BY createdAt DESC")
		.all(from.getTime(), to.getTime()) as Array<{ title: string; createdAt: number }>;
	return rows.map((row) => ({ title: row.title, createdAt: new Date(row.createdAt) }));
}

export async function tagsForPost(db: Db, postId: string): Promise<string[]> {
	const row = db.raw.prepare("SELECT meta FROM posts WHERE id = ?").get(postId) as { meta: string | null } | undefined;
	if (row === undefined || row.meta === null) return [];
	const parsed = JSON.parse(row.meta) as { tags?: unknown };
	if (!Array.isArray(parsed.tags)) return [];
	return parsed.tags.filter((tag): tag is string => typeof tag === "string");
}

export async function setSubtitle(db: Db, postId: string, subtitle: string | null): Promise<void> {
	${
		subtitleTask
			? 'db.raw.prepare("UPDATE posts SET subtitle = ? WHERE id = ?").run(subtitle, postId);'
			: 'void db; void postId; void subtitle; throw new Error("not implemented");'
	}
}

export async function postSummary(db: Db, postId: string): Promise<{ title: string; subtitle: string | null } | null> {
	${
		subtitleTask
			? 'const row = db.raw.prepare("SELECT title, subtitle FROM posts WHERE id = ?").get(postId) as { title: string; subtitle: string | null } | undefined; return row === undefined ? null : { title: row.title, subtitle: row.subtitle ?? null };'
			: 'void db; void postId; throw new Error("not implemented");'
	}
}


export async function updatePostFields(db: Db, postId: string, patch: { title?: string; published?: boolean }): Promise<{ title: string; published: boolean } | null> {
	const existing = db.raw.prepare("SELECT title, published FROM posts WHERE id = ?").get(postId) as { title: string; published: number } | undefined;
	if (existing === undefined) return null;
	let title = existing.title;
	let published = existing.published === 1;
	if (patch.title !== undefined) {
		title = patch.title.trim();
		if (title === "") return null;
	}
	if (patch.published !== undefined) published = patch.published;
	if (patch.title !== undefined || patch.published !== undefined) {
		db.raw.prepare("UPDATE posts SET title = ?, published = ? WHERE id = ?").run(title, published ? 1 : 0, postId);
	}
	return { title, published };
}

export async function deleteOwnPost(db: Db, postId: string, authorId: number): Promise<boolean> {
	const info = db.raw
		.prepare("DELETE FROM posts WHERE id = ? AND \\"authorId\\" = ?")
		.run(postId, authorId);
	return Number(info.changes) > 0;
}

export async function renameOwnPost(db: Db, postId: string, authorId: number, title: string): Promise<string | null> {
	const trimmed = title.trim();
	if (trimmed === "") return null;
	const info = db.raw
		.prepare("UPDATE posts SET title = ? WHERE id = ? AND \\"authorId\\" = ?")
		.run(trimmed, postId, authorId);
	return Number(info.changes) === 0 ? null : trimmed;
}
`;

writeFileSync("src/app.ts", kerflet ? kerfletApp : rawApp, "utf8");

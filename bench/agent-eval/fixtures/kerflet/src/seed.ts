import type { Db } from "./db.ts";

const email = (local: string): string => `${local}@example.com`;

export async function createUser(db: Db, address: string, name: string) {
	return db.users.insert({ email: address, name });
}

export async function seed(db: Db) {
	const ada = await createUser(db, email("ada"), "Ada");
	const grace = await createUser(db, email("grace"), "Grace");
	await db.users.update({ where: { id: grace.id }, data: { role: "admin" } });
	const first = await db.posts.insert({
		authorId: ada.id,
		title: "First",
		meta: { tags: ["intro", "draft"] },
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
	});
	const second = await db.posts.insert({
		authorId: ada.id,
		title: "Second",
		published: true,
		meta: { tags: ["news"] },
		createdAt: new Date("2026-01-03T00:00:00.000Z"),
	});
	const third = await db.posts.insert({
		authorId: grace.id,
		title: "Third",
		meta: null,
		createdAt: new Date("2026-01-02T00:00:00.000Z"),
	});
	return { ada, grace, first, second, third };
}

export async function userEmails(db: Db): Promise<string[]> {
	const rows = await db.users.findMany({ orderBy: [{ email: "asc" }] });
	return rows.map((row) => row.email);
}

export async function postTitles(db: Db): Promise<string[]> {
	const rows = await db.posts.findMany({ orderBy: [{ title: "asc" }] });
	return rows.map((row) => row.title);
}

export async function postStates(db: Db) {
	const rows = await db.posts.findMany({ orderBy: [{ title: "asc" }] });
	return rows.map((row) => ({
		title: row.title,
		published: row.published,
		authorId: row.authorId,
		createdAt: row.createdAt,
	}));
}

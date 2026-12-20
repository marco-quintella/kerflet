import { randomUUID } from "node:crypto";
import type { Db } from "./db.ts";

const email = (local: string): string => `${local}@example.com`;

export async function createUser(db: Db, address: string, name: string) {
	const info = db.raw
		.prepare("INSERT INTO users (email, name) VALUES (?, ?)")
		.run(address, name);
	return { id: Number(info.lastInsertRowid), address, name };
}

export async function seed(db: Db) {
	const ada = await createUser(db, email("ada"), "Ada");
	const grace = await createUser(db, email("grace"), "Grace");
	db.raw.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(grace.id);
	const insert = db.raw.prepare(
		"INSERT INTO posts (id, authorId, title, published, meta, createdAt) VALUES (?, ?, ?, ?, ?, ?)",
	);
	const first = { id: randomUUID(), authorId: ada.id, title: "First" };
	const second = { id: randomUUID(), authorId: ada.id, title: "Second" };
	const third = { id: randomUUID(), authorId: grace.id, title: "Third" };
	insert.run(first.id, first.authorId, first.title, 0, JSON.stringify({ tags: ["intro", "draft"] }), new Date("2026-01-01T00:00:00.000Z").getTime());
	insert.run(second.id, second.authorId, second.title, 1, JSON.stringify({ tags: ["news"] }), new Date("2026-01-03T00:00:00.000Z").getTime());
	insert.run(third.id, third.authorId, third.title, 0, null, new Date("2026-01-02T00:00:00.000Z").getTime());
	return { ada, grace, first, second, third };
}

export async function userEmails(db: Db): Promise<string[]> {
	const rows = db.raw.prepare("SELECT email FROM users ORDER BY email ASC").all() as Array<{
		email: string;
	}>;
	return rows.map((row) => row.email);
}

export async function postTitles(db: Db): Promise<string[]> {
	const rows = db.raw.prepare("SELECT title FROM posts ORDER BY title ASC").all() as Array<{
		title: string;
	}>;
	return rows.map((row) => row.title);
}

export async function postStates(db: Db) {
	const rows = db.raw
		.prepare("SELECT title, published, authorId, createdAt FROM posts ORDER BY title ASC")
		.all() as Array<{ title: string; published: number; authorId: number; createdAt: number }>;
	return rows.map((row) => ({
		title: row.title,
		published: row.published === 1,
		authorId: row.authorId,
		createdAt: new Date(row.createdAt),
	}));
}

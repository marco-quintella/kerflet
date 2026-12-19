import { randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export type Db = { raw: DatabaseSync };

const email = (local: string): string => `${local}@example.com`;

export function openDb(): Db {
	const raw = new DatabaseSync(":memory:");
	raw.exec(`
		CREATE TABLE users (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			email TEXT NOT NULL UNIQUE,
			name TEXT NOT NULL
		);
		CREATE TABLE posts (
			id TEXT PRIMARY KEY,
			author_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
			title TEXT NOT NULL,
			created_at INTEGER NOT NULL
		);
	`);
	return { raw };
}

export async function createUser(db: Db, email: string, name: string) {
	const info = db.raw
		.prepare("INSERT INTO users (email, name) VALUES (?, ?)")
		.run(email, name);
	return { id: Number(info.lastInsertRowid) };
}

export async function seed(db: Db) {
	const ada = await createUser(db, email("ada"), "Ada");
	const grace = await createUser(db, email("grace"), "Grace");
	const insert = db.raw.prepare(
		"INSERT INTO posts (id, author_id, title, created_at) VALUES (?, ?, ?, ?)",
	);
	insert.run(randomUUID(), ada.id, "First", new Date("2026-01-01T00:00:00.000Z").getTime());
	insert.run(randomUUID(), ada.id, "Second", new Date("2026-01-03T00:00:00.000Z").getTime());
	insert.run(randomUUID(), grace.id, "Third", new Date("2026-01-02T00:00:00.000Z").getTime());
	return { ada, grace };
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

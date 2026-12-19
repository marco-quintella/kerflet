import { createClient } from "kerflet";
import schema from "./db/schema.ts";

const email = (local: string): string => `${local}@example.com`;

export async function openDb() {
	const db = createClient({ schema, database: ":memory:" });
	await db.sql`CREATE TABLE "users" ("id" INTEGER PRIMARY KEY, "email" TEXT NOT NULL UNIQUE, "name" TEXT NOT NULL)`.run();
	await db.sql`CREATE TABLE "posts" ("id" TEXT PRIMARY KEY, "authorId" INTEGER NOT NULL REFERENCES "users" ("id") ON DELETE CASCADE, "title" TEXT NOT NULL, "createdAt" INTEGER NOT NULL)`.run();
	return db;
}

export type Db = Awaited<ReturnType<typeof openDb>>;

export async function createUser(db: Db, email: string, name: string) {
	return db.users.insert({ email, name });
}

export async function seed(db: Db) {
	const ada = await createUser(db, email("ada"), "Ada");
	const grace = await createUser(db, email("grace"), "Grace");
	await db.posts.insert({
		authorId: ada.id,
		title: "First",
		createdAt: new Date("2026-01-01T00:00:00.000Z"),
	});
	await db.posts.insert({
		authorId: ada.id,
		title: "Second",
		createdAt: new Date("2026-01-03T00:00:00.000Z"),
	});
	await db.posts.insert({
		authorId: grace.id,
		title: "Third",
		createdAt: new Date("2026-01-02T00:00:00.000Z"),
	});
	return { ada, grace };
}

export async function userEmails(db: Db): Promise<string[]> {
	const rows = await db.users.findMany({ orderBy: [{ email: "asc" }] });
	return rows.map((row) => row.email);
}

export async function postTitles(db: Db): Promise<string[]> {
	const rows = await db.posts.findMany({ orderBy: [{ title: "asc" }] });
	return rows.map((row) => row.title);
}

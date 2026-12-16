import { db } from "./schema.ts";

async function main(): Promise<void> {
	await db.posts.findMany({ orderBy: [{ createdAt: "desc" }] });
	await db.posts.findMany({ limit: 10, orderBy: [{ createdAt: "desc" }, { id: "asc" }] });
	await db.posts.findMany({ limit: 10, offset: 20, orderBy: [{ title: "asc" }] });

	// F10 limit without orderBy
	// @ts-expect-error
	await db.posts.findMany({ limit: 10 });

	// F10 offset without orderBy
	// @ts-expect-error
	await db.posts.findMany({ offset: 5, limit: 5 });

	// F10 offset requires limit
	// @ts-expect-error
	await db.posts.findMany({ offset: 5, orderBy: [{ title: "asc" }] });

	// C01 json columns are not orderable
	// @ts-expect-error
	await db.posts.findMany({ orderBy: [{ meta: "asc" }] });
}

void main;

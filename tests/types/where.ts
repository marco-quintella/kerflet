import { db } from "./schema.ts";

async function main(): Promise<void> {
	await db.users.findMany({ where: { email: { like: "%ada%" } } });
	await db.users.findMany({ where: { id: { in: [1, 2] } } });
	await db.posts.findMany({ where: { views: { gt: 10 }, published: true } });
	await db.posts.findMany({ where: { createdAt: { gte: new Date() } } });
	await db.users.findMany({ where: { or: [{ name: "Ada" }, { email: "ada@example.com" }] } });
	await db.users.findMany({ where: { role: { in: ["admin"] } } });

	// F14 timestamp filter needs Date, not a string
	// @ts-expect-error
	await db.posts.findMany({ where: { createdAt: "2026-01-01" } });

	// F14 timestamp comparison needs Date, not a number
	// @ts-expect-error
	await db.posts.findMany({ where: { createdAt: { gt: 123 } } });

	// C04 json columns are not filterable
	// @ts-expect-error
	await db.posts.findMany({ where: { meta: null } });

	// C05 null on a nullable column is allowed, on a not-null column it is not
	await db.users.findMany({ where: { bio: null } });
	// C05
	// @ts-expect-error
	await db.users.findMany({ where: { name: null } });

	// F15 empty where object on update
	// @ts-expect-error
	await db.users.update({ where: {}, data: { name: "x" } });

	// F15 delete without a where
	// @ts-expect-error
	await db.users.delete({});

	// F15 findOne needs a where
	// @ts-expect-error
	await db.users.findOne({ where: {} });
}

void main;

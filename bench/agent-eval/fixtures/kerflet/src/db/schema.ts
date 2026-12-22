import { boolean, defineSchema, enumOf, id, integer, json, table, text, timestamp } from "@mq-dev/kerflet/schema";

export type PostMeta = { tags: string[] };

export function parsePostMeta(raw: unknown): PostMeta {
	if (
		typeof raw !== "object" ||
		raw === null ||
		!Array.isArray((raw as { tags?: unknown }).tags) ||
		!(raw as { tags: unknown[] }).tags.every((tag) => typeof tag === "string")
	) {
		throw new Error("post meta must be { tags: string[] }");
	}
	return raw as PostMeta;
}

export const users = table("users", {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	role: enumOf("admin", "member").default("member"),
});

export const posts = table("posts", {
	id: id.uuid(),
	authorId: integer().references("users", { onDelete: "restrict" }),
	title: text(),
	published: boolean().default(false),
	meta: json(parsePostMeta).nullable(),
	createdAt: timestamp().defaultNow(),
});

export default defineSchema({ users, posts });

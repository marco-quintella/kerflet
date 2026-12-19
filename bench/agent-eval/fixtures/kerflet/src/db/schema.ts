import { defineSchema, id, integer, table, text, timestamp } from "kerflet/schema";

export const users = table("users", {
	id: id.integer(),
	email: text().unique(),
	name: text(),
});

export const posts = table("posts", {
	id: id.uuid(),
	authorId: integer().references("users", { onDelete: "cascade" }),
	title: text(),
	createdAt: timestamp().defaultNow(),
});

export default defineSchema({ users, posts });

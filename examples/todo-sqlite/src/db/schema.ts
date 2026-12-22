import { defineSchema, table, id, text, integer, boolean, timestamp, index } from "@mq-dev/kerflet/schema";

export const users = table("users", {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	bio: text().nullable(),
	createdAt: timestamp().defaultNow(),
});

export const todos = table(
	"todos",
	{
		id: id.uuid(),
		userId: integer().references("users", { onDelete: "cascade" }),
		title: text(),
		done: boolean().default(false),
		createdAt: timestamp().defaultNow(),
	},
	[index("todos_user_done_idx", ["userId", "done"])],
);

export default defineSchema({ users, todos });

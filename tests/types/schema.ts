import { createClient } from "@mq-dev/kerflet";
import {
	boolean,
	defineSchema,
	enumOf,
	id,
	index,
	integer,
	json,
	real,
	table,
	text,
	timestamp,
} from "@mq-dev/kerflet/schema";

export interface PostMeta {
	tags: string[];
}

const parsePostMeta = (raw: unknown): PostMeta => {
	if (
		typeof raw !== "object" ||
		raw === null ||
		!Array.isArray((raw as { tags?: unknown }).tags)
	) {
		throw new Error("post meta must be { tags: string[] }");
	}
	return raw as PostMeta;
};

export const users = table("users", {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	bio: text().nullable(),
	role: enumOf("admin", "member").default("member"),
	createdAt: timestamp().defaultNow(),
});

export const posts = table(
	"posts",
	{
		id: id.uuid(),
		authorId: integer().references("users", { onDelete: "cascade" }),
		title: text(),
		views: integer().default(0),
		rating: real().nullable(),
		published: boolean().default(false),
		meta: json(parsePostMeta).nullable(),
		createdAt: timestamp().defaultNow(),
	},
	[index("posts_author_created_idx", ["authorId", "createdAt"])],
);

export const comments = table("comments", {
	id: id.integer(),
	author_id: integer().references("users"),
	body: text(),
});

export const tags = table("tags", {
	id: id.integer(),
	name: text(),
});

export const schema = defineSchema({ users, posts, comments, tags });

export const db = createClient({ schema, database: ":memory:" });

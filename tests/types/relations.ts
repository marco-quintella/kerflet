import type { InferSelect } from "@mq-dev/kerflet";
import { db, posts, users } from "./schema.ts";
import type { Equal, Expect } from "./type-assert.ts";

async function main(): Promise<void> {
	const post = await db.posts.findOne({ where: { title: "x" }, with: { author: true } });
	if (post !== null) {
		type _title = Expect<Equal<typeof post.title, string>>;
		type _author = Expect<Equal<typeof post.author, InferSelect<typeof users>>>;
		const author = post.author;
		const email: string = author.email;
		void email;
	}

	const user = await db.users.findOne({ where: { id: 1 }, with: { posts: true } });
	if (user !== null) {
		type _posts = Expect<Equal<typeof user.posts, InferSelect<typeof posts>[]>>;
		const titles: string[] = user.posts.map((item) => item.title);
		void titles;
	}

	// F11 nested with loads two levels and a third level is a compile error
	const nested = await db.posts.findOne({
		where: { title: "x" },
		with: { author: { with: { posts: true } } },
	});
	if (nested !== null) {
		type _nestedPosts = Expect<Equal<typeof nested.author.posts, InferSelect<typeof posts>[]>>;
		const nestedPosts = nested.author.posts;
		void nestedPosts;
	}
	// F11 third relation level is rejected
	// @ts-expect-error
	await db.posts.findMany({ with: { author: { with: { posts: { with: { author: true } } } } } });

	// F11 a relation value is true, not an object
	// @ts-expect-error
	await db.posts.findMany({ with: { author: { name: true } } });

	// snake_case foreign key column author_id exposes the relation as author
	const comment = await db.comments.findOne({ where: { id: 1 }, with: { author: true } });
	if (comment !== null) {
		type _commentAuthor = Expect<Equal<typeof comment.author, InferSelect<typeof users>>>;
	}

	// unknown relation keys and the raw column name are compile errors
	// F11 unknown relation keys
	// @ts-expect-error
	await db.comments.findOne({ where: { id: 1 }, with: { notARelation: true } });
	// F11 the raw column name is not a relation name
	// @ts-expect-error
	await db.comments.findOne({ where: { id: 1 }, with: { author_id: true } });
	// F11 the column name is not the relation name
	// @ts-expect-error
	await db.posts.findOne({ where: { title: "x" }, with: { authorId: true } });
	// F11 a table with no relations rejects every with key
	// @ts-expect-error
	await db.tags.findOne({ where: { id: 1 }, with: { bogus: true } });
	// F11 the column name on a relationless table is not a relation name
	// @ts-expect-error
	await db.tags.findOne({ where: { id: 1 }, with: { name: true } });
}

void main;

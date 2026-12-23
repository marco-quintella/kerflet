import type { InferSelect, TableId } from "@mq-dev/kerflet";
import { db, posts, users } from "./schema.ts";
import type { PostMeta } from "./schema.ts";
import type { Equal, Expect } from "./type-assert.ts";

async function main(): Promise<void> {
	const postRows = await db.posts.findMany({
		select: {
			id: true,
			title: true,
			meta: true,
			author: { select: { id: true, name: true, bio: true, createdAt: true } },
		},
	});
	type _postRow = Expect<
		Equal<
			typeof postRows,
			Array<
				Pick<InferSelect<typeof posts>, "id" | "title" | "meta"> & {
					author: Pick<InferSelect<typeof users>, "id" | "name" | "bio" | "createdAt">;
				}
			>
		>
	>;
	const postRow = postRows[0]!;
	const postId: TableId<typeof posts> = postRow.id;
	const title: string = postRow.title;
	const meta: PostMeta | null = postRow.meta;
	const authorId: TableId<typeof users> = postRow.author.id;
	const authorName: string = postRow.author.name;
	const authorBio: string | null = postRow.author.bio;
	const authorCreatedAt: Date = postRow.author.createdAt;
	void postId;
	void title;
	void meta;
	void authorId;
	void authorName;
	void authorBio;
	void authorCreatedAt;
	// C22 hidden join keys stay out of the result type and are not selectable fields
	// @ts-expect-error
	const hiddenKey = postRow.authorId;
	void hiddenKey;
	// C23 unselected relation columns stay out of the relation result type
	// @ts-expect-error
	const hiddenAuthor = postRow.author.email;
	void hiddenAuthor;

	const postWithAuthor = await db.posts.findOne({
		where: { title: "x" },
		select: { title: true, author: true },
	});
	type _postWithAuthor = Expect<
		Equal<
			typeof postWithAuthor,
			(Pick<InferSelect<typeof posts>, "title"> & {
				author: InferSelect<typeof users>;
			}) | null
		>
	>;
	if (postWithAuthor !== null) {
		const email: string = postWithAuthor.author.email;
		const role: "admin" | "member" = postWithAuthor.author.role;
		void email;
		void role;
	}

	const userRows = await db.users.findMany({
		select: {
			id: true,
			name: true,
			posts: { select: { id: true, title: true, rating: true } },
		},
	});
	type _userRows = Expect<
		Equal<
			typeof userRows,
			Array<
				Pick<InferSelect<typeof users>, "id" | "name"> & {
					posts: Array<Pick<InferSelect<typeof posts>, "id" | "title" | "rating">>;
				}
			>
		>
	>;
	const userRow = userRows[0]!;
	const userId: TableId<typeof users> = userRow.id;
	const postsList: Array<Pick<InferSelect<typeof posts>, "id" | "title" | "rating">> =
		userRow.posts;
	const firstPostId: TableId<typeof posts> = postsList[0]!.id;
	const firstRating: number | null = postsList[0]!.rating;
	void userId;
	void postsList;
	void firstPostId;
	void firstRating;

	const depthTwo = await db.posts.findOne({
		where: { title: "x" },
		select: {
			title: true,
			author: {
				select: {
					name: true,
					posts: { select: { id: true, title: true } },
				},
			},
		},
	});
	type _depthTwo = Expect<
		Equal<
			typeof depthTwo,
			(Pick<InferSelect<typeof posts>, "title"> & {
				author: Pick<InferSelect<typeof users>, "name"> & {
					posts: Array<Pick<InferSelect<typeof posts>, "id" | "title">>;
				};
			}) | null
		>
	>;
	void depthTwo;

	// C24 a third relation level in a select tree is rejected
	// @ts-expect-error
	await db.posts.findMany({ select: { author: { select: { posts: { select: { author: true } } } } } });

	// C25 unknown relation at the root of a select tree is rejected
	// @ts-expect-error
	await db.posts.findMany({ select: { notARelation: true } });

	// C26 unknown column in a relation select is rejected
	// @ts-expect-error
	await db.posts.findMany({ select: { author: { select: { nope: true } } } });

	// C27 unknown relation in a relation select is rejected
	// @ts-expect-error
	await db.posts.findMany({ select: { author: { select: { notARelation: true } } } });

	// C28 relation select cannot be false
	// @ts-expect-error
	await db.posts.findMany({ select: { author: false } });

	// C29 relation select cannot be an empty object
	// @ts-expect-error
	await db.posts.findMany({ select: { author: {} } });

	// C30 relation select cannot be empty
	// @ts-expect-error
	await db.posts.findMany({ select: { author: { select: {} } } });

	// C31 relation select needs exactly the select key
	// @ts-expect-error
	await db.posts.findMany({ select: { author: { select: { name: true }, extra: true } } });

	// C32 relation values must be true, not column names
	// @ts-expect-error
	await db.posts.findMany({ select: { author: { name: true } } });

	const hiddenRelationKeys = await db.posts.findMany({
		select: { title: true, author: { select: { name: true } } },
	});
	// C33 hidden target join keys stay out of relation result types
	// @ts-expect-error
	const hiddenRelationId = hiddenRelationKeys[0]!.author.id;
	void hiddenRelationId;
}

void main;

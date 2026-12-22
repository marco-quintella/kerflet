import type { InferSelect, TableId } from "@mq-dev/kerflet";
import { db, posts, users } from "./schema.ts";
import type { PostMeta } from "./schema.ts";
import type { Equal, Expect } from "./type-assert.ts";

async function main(): Promise<void> {
	const summary = await db.posts.findMany({
		select: { title: true, views: true, rating: true, meta: true },
	});
	type _summary = Expect<
		Equal<
			typeof summary,
			Pick<InferSelect<typeof posts>, "title" | "views" | "rating" | "meta">[]
		>
	>;
	const first = summary[0]!;
	const title: string = first.title;
	const views: number = first.views;
	const rating: number | null = first.rating;
	const meta: PostMeta | null = first.meta;
	void title;
	void views;
	void rating;
	void meta;
	// C06 unselected columns are absent from the result type
	// @ts-expect-error
	void first.published;

	const ids = await db.posts.findMany({ select: { id: true, createdAt: true } });
	type _ids = Expect<
		Equal<typeof ids, Pick<InferSelect<typeof posts>, "id" | "createdAt">[]>
	>;
	const postId: TableId<typeof posts> = ids[0]!.id;
	const createdAt: Date = ids[0]!.createdAt;
	void postId;
	void createdAt;

	const user = await db.users.findOne({
		where: { id: 1 },
		select: { id: true, bio: true, createdAt: true },
	});
	type _user = Expect<
		Equal<typeof user, Pick<InferSelect<typeof users>, "id" | "bio" | "createdAt"> | null>
	>;
	if (user !== null) {
		const userId: TableId<typeof users> = user.id;
		const bio: string | null = user.bio;
		const created: Date = user.createdAt;
		void userId;
		void bio;
		void created;
	}

	const chosenColumns = { title: true, views: true } as const;
	const chosen = await db.posts.findMany({ select: chosenColumns });
	type _chosen = Expect<
		Equal<typeof chosen, Pick<InferSelect<typeof posts>, "title" | "views">[]>
	>;
	void chosen;

	const withUndefined = await db.posts.findMany({
		select: undefined,
		with: { author: true },
	});
	const authorName: string | undefined = withUndefined[0]?.author?.name;
	void authorName;
	await db.posts.findMany({ with: { author: true } });
	await db.users.findOne({ where: { id: 1 }, with: { posts: true } });

	// C07 unknown select column in a literal
	// @ts-expect-error
	await db.posts.findMany({ select: { nope: true } });
	const badColumns = { title: true, nope: true } as const;
	// C08 unknown select column from a typed variable
	// @ts-expect-error
	await db.posts.findMany({ select: badColumns });
	// C09 select values must be true
	// @ts-expect-error
	await db.posts.findMany({ select: { title: false } });
	// C10 select values cannot be undefined
	// @ts-expect-error
	await db.posts.findMany({ select: { title: undefined } });
	// C11 select needs at least one column
	// @ts-expect-error
	await db.posts.findMany({ select: {} });
	// C12 select cannot combine with with
	// @ts-expect-error
	await db.posts.findMany({ select: { title: true }, with: { author: true } });
	// C13 findOne select cannot combine with with
	// @ts-expect-error
	await db.posts.findOne({ where: { title: "x" }, select: { title: true }, with: { author: true } });
	// C14 findOne rejects unknown select columns
	// @ts-expect-error
	await db.posts.findOne({ where: { title: "x" }, select: { nope: true } });
}

void main;

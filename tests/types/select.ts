import type { InferSelect, TableId } from "@mq-dev/kerflet";
import { db, posts, users } from "./schema.ts";
import type { PostMeta } from "./schema.ts";
import type { Equal, Expect } from "./type-assert.ts";

type User = InferSelect<typeof users>;

type _id = Expect<Equal<User["id"], TableId<typeof users>>>;
type _email = Expect<Equal<User["email"], string>>;
type _bio = Expect<Equal<User["bio"], string | null>>;
type _created = Expect<Equal<User["createdAt"], Date>>;
type _role = Expect<Equal<User["role"], "admin" | "member">>;
type _meta = Expect<Equal<InferSelect<typeof posts>["meta"], PostMeta | null>>;
type _views = Expect<Equal<InferSelect<typeof posts>["views"], number>>;

async function main(): Promise<void> {
	const user = await db.users.findOne({ where: { id: 1 } });
	const allUsers: number = await db.users.count();
	const admins: number = await db.users.count({ where: { role: "admin" } });
	const publishedPosts: number = await db.posts.count({ where: { published: true } });
	const totalViews: number | null = await db.posts.sum({ column: "views" });
	const publishedViews: number | null = await db.posts.sum({ column: "views", where: { published: true } });
	const averageRating: number | null = await db.posts.avg({ column: "rating" });
	type _sumReturn = Expect<Equal<Awaited<ReturnType<typeof db.posts.sum>>, number | null>>;
	type _avgReturn = Expect<Equal<Awaited<ReturnType<typeof db.posts.avg>>, number | null>>;
	void allUsers;
	void admins;
	void publishedPosts;
	void totalViews;
	void publishedViews;
	void averageRating;

	// F02 sum aggregates only integer and real columns
	// @ts-expect-error
	await db.posts.sum({ column: "title" });
	// F02 avg aggregates only integer and real columns
	// @ts-expect-error
	await db.posts.avg({ column: "title" });

	// F02 count filters only on columns of the table
	// @ts-expect-error
	await db.users.count({ where: { nope: 1 } });

	if (user !== null) {
		const email: string = user.email;
		const bio: string | null = user.bio;
		const created: Date = user.createdAt;
		void email;
		void bio;
		void created;

		// F01 hand-written row interface drifts from the schema
		// @ts-expect-error
		const drifted: { id: TableId<typeof users>; email: number } = user;
		void drifted;

		// F02 column that does not exist
		// @ts-expect-error
		void user.nope;

		// F02 filter on a column that does not exist
		// @ts-expect-error
		await db.users.findMany({ where: { nope: 1 } });

		// F03 nullable column treated as always set
		// @ts-expect-error
		void user.bio.length;

		// nullable column accepts null in a filter
		await db.users.findMany({ where: { bio: null } });
	}
}

void main;

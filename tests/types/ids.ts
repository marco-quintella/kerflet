import type { Expect } from "./type-assert.ts";
import type { Equal } from "./type-assert.ts";
import { db } from "./schema.ts";

async function main(): Promise<void> {
	const post = await db.posts.findOne({ where: { title: "x" } });
	const user = await db.users.findOne({ where: { id: 1 } });
	if (post !== null && user !== null) {
		// F04 wrong brand: a PostId passed where a UserId belongs
		// @ts-expect-error
		await db.users.findMany({ where: { id: post.id } });

		// F04 a PostId string is not an integer foreign key
		// @ts-expect-error
		await db.posts.insert({ authorId: post.id, title: "x" });

		// the right brand and a plain number both work
		await db.posts.insert({ authorId: user.id, title: "ok" });
		const row = await db.posts.insert({ authorId: 1, title: "ok" });
		const idOk: string = row.id;
		void idOk;
	}

	const usersA = await db.users.findMany();
	const first = usersA[0];
	if (first !== undefined) {
		// F04 the row id carries the users brand
		// @ts-expect-error
		await db.posts.findMany({ where: { id: first.id } });
	}
}

void main;
void (null as unknown as Expect<Equal<1, 1>>);

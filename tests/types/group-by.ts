import type { InferSelect, TableId } from "@mq-dev/kerflet";
import { db, posts } from "./schema.ts";
import type { Equal, Expect } from "./type-assert.ts";

async function main(): Promise<void> {
	const grouped = await db.posts.groupBy({
		by: ["authorId", "published"],
		aggregates: {
			rows: { count: true },
			totalViews: { sum: "views" },
			averageRating: { avg: "rating" },
		},
		where: { published: true },
	});
	type _grouped = Expect<
		Equal<
			typeof grouped,
			(Pick<InferSelect<typeof posts>, "authorId" | "published"> & {
				rows: number;
				totalViews: number | null;
				averageRating: number | null;
			})[]
		>
	>;
	const row = grouped[0]!;
	const authorId: number = row.authorId;
	const published: boolean = row.published;
	const rows: number = row.rows;
	const totalViews: number | null = row.totalViews;
	const averageRating: number | null = row.averageRating;
	void authorId;
	void published;
	void rows;
	void totalViews;
	void averageRating;

	const byRating = await db.posts.groupBy({
		by: ["rating"],
		aggregates: { n: { count: true } },
	});
	type _nullableKey = Expect<
		Equal<typeof byRating, (Pick<InferSelect<typeof posts>, "rating"> & { n: number })[]>
	>;
	const rating: number | null = byRating[0]!.rating;
	void rating;

	const keyed = await db.posts.groupBy({
		by: ["id", "createdAt"],
		aggregates: { n: { count: true } },
	});
	type _keyed = Expect<
		Equal<
			typeof keyed,
			(Pick<InferSelect<typeof posts>, "id" | "createdAt"> & { n: number })[]
		>
	>;
	const id: TableId<typeof posts> = keyed[0]!.id;
	const createdAt: Date = keyed[0]!.createdAt;
	void id;
	void createdAt;

	// C15 groupBy needs at least one by column
	// @ts-expect-error
	await db.posts.groupBy({ by: [], aggregates: { n: { count: true } } });

	// C16 groupBy rejects unknown group key columns
	// @ts-expect-error
	await db.posts.groupBy({ by: ["nope"], aggregates: { n: { count: true } } });

	// C17 groupBy rejects json group key columns
	// @ts-expect-error
	await db.posts.groupBy({ by: ["meta"], aggregates: { n: { count: true } } });

	// C18 groupBy sum needs a numeric column, not text
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { total: { sum: "title" } } });

	// C19 groupBy sum rejects an unknown column
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { total: { sum: "nope" } } });

	// C20 groupBy needs at least one aggregate
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: {} });

	// C21 groupBy aggregate names cannot collide with group keys
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { authorId: { count: true } } });
}

void main;

import type { InferSelect } from "@mq-dev/kerflet";
import { db, posts } from "./schema.ts";
import type { Equal, Expect } from "./type-assert.ts";

async function main(): Promise<void> {
	const grouped = await db.posts.groupBy({
		by: ["authorId", "rating"],
		aggregates: {
			rows: { count: true },
			total: { sum: "views" },
			averageRating: { avg: "rating" },
		},
		where: { published: true },
		having: {
			rows: { eq: 2, gte: 1 },
			total: { gt: 10, lte: 100 },
			averageRating: { lt: 5 },
		},
		orderBy: [{ total: "desc" }, { authorId: "asc" }, { rows: "asc" }],
		limit: 10,
		offset: 0,
	});
	type _grouped = Expect<
		Equal<
			typeof grouped,
			Array<
				Pick<InferSelect<typeof posts>, "authorId" | "rating"> & {
					rows: number;
					total: number | null;
					averageRating: number | null;
				}
			>
		>
	>;
	const row = grouped[0]!;
	const authorId: number = row.authorId;
	const rating: number | null = row.rating;
	const rows: number = row.rows;
	const total: number | null = row.total;
	const averageRating: number | null = row.averageRating;
	void authorId;
	void rating;
	void rows;
	void total;
	void averageRating;

	await db.posts.groupBy({
		by: ["authorId"],
		aggregates: { rows: { count: true } },
	});

	await db.posts.groupBy({
		by: ["authorId"],
		aggregates: { rows: { count: true } },
		orderBy: [{ rows: "asc" }, { authorId: "desc" }],
	});

	await db.posts.groupBy({
		by: ["authorId"],
		aggregates: { rows: { count: true } },
		orderBy: [{ rows: "asc" }],
		limit: 5,
		offset: 0,
	});

	// C34 having rejects unknown aggregate names
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, having: { nope: { gte: 1 } } });

	// C35 having rejects group keys
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, having: { authorId: { gte: 1 } } });

	// C36 having predicates must be numeric
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, having: { rows: { gte: "2" } } });

	// C37 having rejects unknown predicate operators
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, having: { rows: { ne: 2 } } });

	// C38 having must be an object
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, having: null });

	// C39 having cannot be empty
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, having: {} });

	// C40 having predicates cannot be empty
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, having: { rows: {} } });

	// C41 orderBy rejects unknown keys
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, orderBy: [{ nope: "asc" }] });

	// C42 orderBy directions must be asc or desc
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, orderBy: [{ rows: "up" }] });

	// C43 paging requires orderBy
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, limit: 10 });

	// C44 offset requires limit
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, orderBy: [{ rows: "asc" }], offset: 5 });

	// C45 paging and offset require orderBy and limit together
	// @ts-expect-error
	await db.posts.groupBy({ by: ["authorId"], aggregates: { rows: { count: true } }, offset: 5, limit: 10 });
}

void main;

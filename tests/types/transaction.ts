import type { Equal, Expect } from "./type-assert.ts";
import { db } from "./schema.ts";

async function main(): Promise<void> {
	const outer = db.transaction(async (tx) => {
		await tx.users.insert({ email: "outer@example.com", name: "Outer" });
		const count = tx.transaction(async (innerTx) => innerTx.users.count());
		const countValue: number = await count;
		void countValue;
		return count;
	});
	type _outerResult = Expect<Equal<Awaited<typeof outer>, number>>;
	const total: number = await outer;
	void total;

	const nested = db.transaction(async (tx) =>
		tx.transaction(async (innerTx) => innerTx.users.count()),
	);
	type _nestedResult = Expect<Equal<Awaited<typeof nested>, number>>;
	const nestedTotal: number = await nested;
	void nestedTotal;
}

void main;

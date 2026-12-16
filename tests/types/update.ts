import { db } from "./schema.ts";

async function main(): Promise<void> {
	await db.users.update({ where: { id: 1 }, data: { name: "Grace" } });
	await db.users.update({ where: { id: 1 }, data: { bio: null } });

	// F24 empty update data
	// @ts-expect-error
	await db.users.update({ where: { id: 1 }, data: {} });

	// C02 id is not writable
	// @ts-expect-error
	await db.users.update({ where: { id: 1 }, data: { id: 2 } });

	// C03 wrong value type in data
	// @ts-expect-error
	await db.users.update({ where: { id: 1 }, data: { name: 42 } });
}

void main;

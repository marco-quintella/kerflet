import type { InferSelect } from "@mq-dev/kerflet";
import { id, table, text } from "@mq-dev/kerflet/schema";
import { db } from "./schema.ts";

const testEmail = (local: string): string => `${local}@example.com`;

const dryUsers = table("dry_users", { id: id.integer(), name: text() });
type DryUser = InferSelect<typeof dryUsers>;
declare const dryUser: DryUser;

async function main(): Promise<void> {
	await db.users.insert({ email: testEmail("a"), name: "Ada" });
	await db.users.insert({ email: testEmail("b"), name: "Bob", role: "admin", bio: null });
	await db.users.insert({ id: 5, email: testEmail("c"), name: "Cy" });

	// F05 insert missing a required column
	// @ts-expect-error
	await db.users.insert({ email: testEmail("a") });

	// F05 insert with a column the table lacks
	// @ts-expect-error
	await db.users.insert({ email: testEmail("a"), name: "Ada", nickname: "ada" });

	// F06 enum column rejects an unknown literal
	// @ts-expect-error
	await db.users.insert({ email: testEmail("a"), name: "Ada", role: "owner" });

	// F07 a schema edit breaks call sites with no generate step: dry_users never had email
	// F07 column the edited schema does not have
	// @ts-expect-error
	void dryUser.email;

	// F37 an invented API remembered from another ORM
	// @ts-expect-error
	void db.users.findById(1);
}

void main;

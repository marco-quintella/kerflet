import type { InferSelect } from "mortise-orm";
import { id, table, text } from "mortise-orm/schema";
import { db } from "./schema.ts";

const dryUsers = table("dry_users", { id: id.integer(), name: text() });
type DryUser = InferSelect<typeof dryUsers>;
declare const dryUser: DryUser;

async function main(): Promise<void> {
	await db.users.insert({ email: "a@example.com", name: "Ada" });
	await db.users.insert({ email: "b@example.com", name: "Bob", role: "admin", bio: null });
	await db.users.insert({ id: 5, email: "c@example.com", name: "Cy" });

	// F05 insert missing a required column
	// @ts-expect-error
	await db.users.insert({ email: "a@example.com" });

	// F05 insert with a column the table lacks
	// @ts-expect-error
	await db.users.insert({ email: "a@example.com", name: "Ada", nickname: "ada" });

	// F06 enum column rejects an unknown literal
	// @ts-expect-error
	await db.users.insert({ email: "a@example.com", name: "Ada", role: "owner" });

	// F07 a schema edit breaks call sites with no generate step: dry_users never had email
	// F07 column the edited schema does not have
	// @ts-expect-error
	void dryUser.email;

	// F37 an invented API remembered from another ORM
	// @ts-expect-error
	void db.users.findById(1);
}

void main;

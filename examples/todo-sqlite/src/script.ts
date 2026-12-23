import { createClient } from "@mq-dev/kerflet";
import schema from "./db/schema.ts";

const db = createClient({ schema, database: "./data/app.db" });

async function main(): Promise<void> {
	const email = `ada-${Date.now()}@example.com`;
	const user = await db.users.insert({ email, name: "Ada" });
	await db.todos.insert({ userId: user.id, title: "Write the schema" });
	await db.todos.insert({ userId: user.id, title: "Ship v0.1" });
	await db.todos.update({ where: { userId: user.id, done: false }, data: { done: true } });
	await db.todos.insert({ userId: user.id, title: "Read the docs" });

	const rows = await db.todos.findMany({
		where: { userId: user.id },
		orderBy: [{ createdAt: "desc" }, { id: "asc" }],
		with: { user: true },
	});

	console.log(
		JSON.stringify(
			{
				user: { id: user.id, email: user.email },
				todos: rows.map((todo) => ({
					title: todo.title,
					done: todo.done,
					owner: todo.user?.name ?? null,
				})),
			},
			null,
			2,
		),
	);
	await db.close();
}

main().catch((error: unknown) => {
	console.error(error);
	process.exitCode = 1;
});

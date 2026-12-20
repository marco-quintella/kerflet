import { mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createClient } from "kerflet";
import schema from "./db/schema.ts";

export async function openDb() {
	mkdirSync("data", { recursive: true });
	rmSync("data/app.db", { force: true });
	const init = new DatabaseSync("data/app.db");
	for (const file of readdirSync("migrations").filter((name) => name.endsWith(".sql")).sort()) {
		init.exec(readFileSync(join("migrations", file), "utf8"));
	}
	init.close();
	return createClient({ schema, database: "./data/app.db", dialect: "sqlite" });
}

export type Db = Awaited<ReturnType<typeof openDb>>;

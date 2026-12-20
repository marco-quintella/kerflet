import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

export type Db = { raw: DatabaseSync };

export function openDb(): Db {
	mkdirSync("data", { recursive: true });
	rmSync("data/app.db", { force: true });
	const raw = new DatabaseSync("data/app.db");
	raw.exec("PRAGMA foreign_keys = ON");
	raw.exec(readFileSync("schema.sql", "utf8"));
	return { raw };
}

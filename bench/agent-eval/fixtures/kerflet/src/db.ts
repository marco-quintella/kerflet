import { createRequire } from "node:module";
import { mkdirSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pathToFileURL } from "node:url";
import type { Client } from "@mq-dev/kerflet";
import schema from "./db/schema.ts";

export type Db = Client<typeof schema>;

let queries = 0;

export function queryCount(_db: Db): number {
	return queries;
}

export function resetQueryCount(_db: Db): void {
	queries = 0;
}

type Driver = {
	dialect: "sqlite";
	exec(sql: string): void;
	all(sql: string, params: readonly unknown[]): Record<string, unknown>[];
	get(sql: string, params: readonly unknown[]): Record<string, unknown> | undefined;
	run(sql: string, params: readonly unknown[]): { changes: number; lastInsertRowid: number | bigint };
	close(): void;
};

export async function openDb(): Promise<Db> {
	mkdirSync("data", { recursive: true });
	rmSync("data/app.db", { force: true });
	const init = new DatabaseSync("data/app.db");
	for (const file of readdirSync("migrations").filter((name) => name.endsWith(".sql")).sort()) {
		init.exec(readFileSync(join("migrations", file), "utf8"));
	}
	init.close();

	const require = createRequire(import.meta.url);
	const entry = pathToFileURL(require.resolve("@mq-dev/kerflet"));
	const clientModule = (await import(new URL("./client/client.js", entry).href)) as {
		createClientWithDriver: (
			options: { schema: typeof schema; database: string; dialect: "sqlite" },
			driver: Driver,
		) => Db;
	};
	const sqliteModule = (await import(new URL("./sqlite/driver.js", entry).href)) as {
		openSqliteDriver: (path: string) => Driver;
	};
	const real = sqliteModule.openSqliteDriver("./data/app.db");
	const counting: Driver = {
		dialect: "sqlite",
		exec(sql) {
			queries += 1;
			return real.exec(sql);
		},
		all(sql, params) {
			queries += 1;
			return real.all(sql, params);
		},
		get(sql, params) {
			queries += 1;
			return real.get(sql, params);
		},
		run(sql, params) {
			queries += 1;
			return real.run(sql, params);
		},
		close() {
			return real.close();
		},
	};
	queries = 0;
	return clientModule.createClientWithDriver(
		{ schema, database: "./data/app.db", dialect: "sqlite" },
		counting,
	);
}

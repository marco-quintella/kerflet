import { mkdirSync, readFileSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

type RunResult = { changes: number | bigint; lastInsertRowid: number | bigint };

export type RawStatement = {
	all(...params: unknown[]): unknown[];
	get(...params: unknown[]): unknown;
	run(...params: unknown[]): RunResult;
};

export type RawLike = {
	prepare(sql: string): RawStatement;
	exec(sql: string): void;
	close(): void;
};

export type Db = { raw: RawLike };

let queries = 0;

export function queryCount(_db: Db): number {
	return queries;
}

export function resetQueryCount(_db: Db): void {
	queries = 0;
}

export function openDb(): Db {
	mkdirSync("data", { recursive: true });
	rmSync("data/app.db", { force: true });
	const real = new DatabaseSync("data/app.db");
	real.exec("PRAGMA foreign_keys = ON");
	real.exec(readFileSync("schema.sql", "utf8"));
	const raw: RawLike = {
		exec(sql) {
			queries += 1;
			real.exec(sql);
		},
		prepare(sql) {
			const statement = real.prepare(sql);
			return {
				all(...params) {
					queries += 1;
					return statement.all(...(params as never[]));
				},
				get(...params) {
					queries += 1;
					return statement.get(...(params as never[]));
				},
				run(...params) {
					queries += 1;
					return statement.run(...(params as never[])) as RunResult;
				},
			};
		},
		close() {
			real.close();
		},
	};
	queries = 0;
	return { raw };
}

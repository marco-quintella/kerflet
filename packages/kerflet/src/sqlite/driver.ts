import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Driver, RunResult } from "../driver.ts";
import { fail, isKerfletError, KerfletError } from "../errors.ts";

export type { Driver, RunResult } from "../driver.ts";

export interface SqliteDriver extends Driver {
	exec(sql: string): void;
	all(sql: string, params: readonly unknown[]): Record<string, unknown>[];
	get(sql: string, params: readonly unknown[]): Record<string, unknown> | undefined;
	run(sql: string, params: readonly unknown[]): RunResult;
	close(): void;
}

const CONSTRAINT_PATTERN = /constraint failed/i;

export function wrapSqliteError(error: unknown): KerfletError {
	if (isKerfletError(error)) return error;
	const message = error instanceof Error ? error.message : String(error);
	if (CONSTRAINT_PATTERN.test(message)) {
		return fail("KRF4007", { detail: [message], cause: error });
	}
	return fail("KRF4009", { detail: [message], cause: error });
}

export function openSqliteDriver(
	databasePath: string,
	options: { readOnly?: boolean } = {},
): SqliteDriver {
	if (!options.readOnly && databasePath !== ":memory:" && databasePath !== "") {
		try {
			mkdirSync(dirname(resolve(databasePath)), { recursive: true });
		} catch (error) {
			throw fail("KRF5003", {
				detail: [databasePath, error instanceof Error ? error.message : String(error)],
				cause: error,
			});
		}
	}
	let db: DatabaseSync;
	try {
		db = options.readOnly
			? new DatabaseSync(databasePath, { readOnly: true })
			: new DatabaseSync(databasePath);
	} catch (error) {
		throw fail("KRF5003", {
			detail: [databasePath, error instanceof Error ? error.message : String(error)],
			cause: error,
		});
	}
	try {
		db.exec("PRAGMA foreign_keys = ON");
		db.exec("PRAGMA busy_timeout = 5000");
	} catch {
		// Pragmas are best effort on unusual builds.
	}

	const statements = new Map<string, ReturnType<DatabaseSync["prepare"]>>();
	let closed = false;

	function statement(sql: string) {
		let stmt = statements.get(sql);
		if (stmt === undefined) {
			stmt = db.prepare(sql);
			statements.set(sql, stmt);
		}
		return stmt;
	}

	function checkOpen(): void {
		if (closed) {
			throw fail("KRF4009", { detail: ["database is closed"] });
		}
	}

	return {
		dialect: "sqlite",
		exec(sql: string): void {
			checkOpen();
			try {
				db.exec(sql);
			} catch (error) {
				throw wrapSqliteError(error);
			}
		},
		all(sql: string, params: readonly unknown[]): Record<string, unknown>[] {
			checkOpen();
			try {
				const rows = statement(sql).all(...(params as never[]));
				return rows.map((row) => ({ ...(row as Record<string, unknown>) }));
			} catch (error) {
				throw wrapSqliteError(error);
			}
		},
		get(sql: string, params: readonly unknown[]): Record<string, unknown> | undefined {
			checkOpen();
			try {
				const row = statement(sql).get(...(params as never[]));
				return row === undefined ? undefined : { ...(row as Record<string, unknown>) };
			} catch (error) {
				throw wrapSqliteError(error);
			}
		},
		run(sql: string, params: readonly unknown[]): RunResult {
			checkOpen();
			try {
				const result = statement(sql).run(...(params as never[]));
				return {
					changes: Number(result.changes),
					lastInsertRowid: result.lastInsertRowid,
				};
			} catch (error) {
				throw wrapSqliteError(error);
			}
		},
		close(): void {
			if (closed) return;
			closed = true;
			db.close();
		},
	};
}

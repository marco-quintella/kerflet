export type Dialect = "sqlite" | "postgres";

export type MaybePromise<T> = T | Promise<T>;

export interface RunResult {
	readonly changes: number;
	readonly lastInsertRowid: number | bigint;
}

export interface Driver {
	readonly dialect: Dialect;
	exec(sql: string): MaybePromise<void>;
	all(sql: string, params: readonly unknown[]): MaybePromise<Record<string, unknown>[]>;
	get(sql: string, params: readonly unknown[]): MaybePromise<Record<string, unknown> | undefined>;
	run(sql: string, params: readonly unknown[]): MaybePromise<RunResult>;
	close(): MaybePromise<void>;
}

export function beginSql(dialect: Dialect): string {
	return dialect === "postgres" ? "BEGIN" : "BEGIN IMMEDIATE";
}

export function placeholder(dialect: Dialect, index: number): string {
	return dialect === "postgres" ? `$${index}` : "?";
}

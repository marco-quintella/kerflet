import type { RawQuery } from "./types.ts";

export type RawExecutor = (
	mode: "all" | "get" | "run",
	sql: string,
	params: readonly unknown[],
) => Promise<unknown>;

function normalizeRawValue(value: unknown): unknown {
	if (typeof value === "boolean") return value ? 1 : 0;
	if (value instanceof Date) return value.getTime();
	return value;
}

export function makeRawSql(exec: RawExecutor) {
	return (strings: TemplateStringsArray, ...values: unknown[]): RawQuery => {
		let sql = "";
		for (let index = 0; index < strings.length; index += 1) {
			sql += strings[index] ?? "";
			if (index < values.length) sql += "?";
		}
		const params = values.map(normalizeRawValue);
		return {
			all: () => exec("all", sql, params) as Promise<unknown[]>,
			get: () => exec("get", sql, params) as Promise<unknown>,
			run: () => exec("run", sql, params) as Promise<{ changes: number }>,
		};
	};
}

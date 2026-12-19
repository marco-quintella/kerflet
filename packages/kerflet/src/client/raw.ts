import { placeholder, type Dialect } from "../driver.ts";
import type { RawQuery } from "./types.ts";

export type RawExecutor = (
	mode: "all" | "get" | "run",
	sql: string,
	params: readonly unknown[],
) => Promise<unknown>;

function normalizeRawValue(value: unknown, dialect: Dialect): unknown {
	if (dialect === "postgres") return value;
	if (typeof value === "boolean") return value ? 1 : 0;
	if (value instanceof Date) return value.getTime();
	return value;
}

export function makeRawSql(exec: RawExecutor, dialect: Dialect = "sqlite") {
	return (strings: TemplateStringsArray, ...values: unknown[]): RawQuery => {
		let sql = "";
		let paramIndex = 0;
		for (let index = 0; index < strings.length; index += 1) {
			sql += strings[index] ?? "";
			if (index < values.length) {
				paramIndex += 1;
				sql += placeholder(dialect, paramIndex);
			}
		}
		const params = values.map((value) => normalizeRawValue(value, dialect));
		return {
			all: () => exec("all", sql, params) as Promise<unknown[]>,
			get: () => exec("get", sql, params) as Promise<unknown>,
			run: () => exec("run", sql, params) as Promise<{ changes: number }>,
		};
	};
}

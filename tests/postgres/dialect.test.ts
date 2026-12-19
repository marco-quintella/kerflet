import { describe, expect, it } from "vitest";
import { makeRawSql } from "../../packages/kerflet/src/client/raw.ts";
import { redactConnectionString, wrapPostgresError } from "../../packages/kerflet/src/postgres/driver.ts";

describe("postgres dialect helpers", () => {
	it("F41 raw sql template emits $1..$n for postgres and ? for sqlite", async () => {
		let seen = "";
		const capture = (_mode: string, sql: string, params: readonly unknown[]) => {
			seen = sql;
			return Promise.resolve(params);
		};
		const date = new Date("2026-01-01T00:00:00.000Z");

		const pg = makeRawSql(capture, "postgres");
		const pgResult = await pg`SELECT ${1} FROM t WHERE flag = ${true} AND at = ${date}`.all();
		expect(seen).toBe("SELECT $1 FROM t WHERE flag = $2 AND at = $3");
		expect(pgResult).toEqual([1, true, date]);

		const sqlite = makeRawSql(capture, "sqlite");
		const sqliteResult = await sqlite`SELECT ${1} FROM t WHERE flag = ${true} AND at = ${date}`.all();
		expect(seen).toBe("SELECT ? FROM t WHERE flag = ? AND at = ?");
		expect(sqliteResult).toEqual([1, 1, date.getTime()]);
	});

	it("maps connection failures to KRF5003 and redacts the password", () => {
		const url = new URL("postgres://host/db");
		url.username = "u";
		url.password = "pw";
		const rawUrl = url.toString();
		const wrapped = wrapPostgresError(new Error("connect ECONNREFUSED 127.0.0.1:5432"), rawUrl);
		const expected = new URL(rawUrl);
		expected.password = "redacted";
		expect(wrapped.code).toBe("KRF5003");
		expect(wrapped.detail[0]).toBe(expected.toString());
		expect(redactConnectionString(rawUrl)).toBe(expected.toString());
	});
});

import type { Driver, RunResult } from "../driver.ts";
import { fail, isKerfletError, KerfletError } from "../errors.ts";

type PgClient = {
	connect(): Promise<void>;
	query(sql: string): Promise<{ rows: Record<string, unknown>[]; rowCount: number | null }>;
	query(config: { text: string; values: readonly unknown[] }): Promise<{
		rows: Record<string, unknown>[];
		rowCount: number | null;
	}>;
	end(): Promise<void>;
};

const PG_MODULE = "pg";

type PgModule = {
	Client: new (config: { connectionString: string }) => PgClient;
	types: { setTypeParser(oid: number, parser: (value: string) => unknown): void };
};

export function redactConnectionString(connectionString: string): string {
	try {
		const url = new URL(connectionString);
		if (url.password !== "") url.password = "redacted";
		return url.toString();
	} catch {
		return "postgres connection";
	}
}

function constraintCode(error: unknown): boolean {
	const code = typeof error === "object" && error !== null && "code" in error
		? String((error as { code?: unknown }).code ?? "")
		: "";
	return code.startsWith("23");
}

export function wrapPostgresError(error: unknown, connectionString: string): KerfletError {
	if (isKerfletError(error)) return error;
	const message = error instanceof Error ? error.message : String(error);
	if (constraintCode(error)) {
		return fail("KRF4007", { detail: [message], cause: error });
	}
	if (/connect|ECONNREFUSED|ENOTFOUND|password authentication|timeout/i.test(message)) {
		return fail("KRF5003", {
			detail: [redactConnectionString(connectionString), message],
			cause: error,
		});
	}
	return fail("KRF4009", { detail: [message], cause: error });
}

export function openPostgresDriver(connectionString: string): Driver {
	let client: PgClient | null = null;
	let connectPromise: Promise<PgClient> | null = null;
	let closed = false;

	async function ensureClient(): Promise<PgClient> {
		if (closed) {
			throw fail("KRF4009", { detail: ["database is closed"] });
		}
		if (client !== null) return client;
		if (connectPromise !== null) return connectPromise;
		connectPromise = (async () => {
			try {
				const pg = (await import(PG_MODULE)) as unknown as PgModule;
				pg.types.setTypeParser(20, (value) => Number(value));
				const next = new pg.Client({ connectionString }) as unknown as PgClient;
				await next.connect();
				client = next;
				return next;
			} catch (error) {
				connectPromise = null;
				throw wrapPostgresError(error, connectionString);
			}
		})();
		return connectPromise;
	}

	async function query(sql: string, params?: readonly unknown[]) {
		const active = await ensureClient();
		try {
			if (params === undefined) {
				return await active.query(sql);
			}
			return await active.query({ text: sql, values: params });
		} catch (error) {
			if (closed) {
				throw fail("KRF4009", { detail: ["database is closed"] });
			}
			throw wrapPostgresError(error, connectionString);
		}
	}

	return {
		dialect: "postgres",
		async exec(sql: string): Promise<void> {
			if (closed) {
				throw fail("KRF4009", { detail: ["database is closed"] });
			}
			try {
				const active = await ensureClient();
				await active.query(sql);
			} catch (error) {
				if (isKerfletError(error)) throw error;
				throw wrapPostgresError(error, connectionString);
			}
		},
		async all(sql: string, params: readonly unknown[]): Promise<Record<string, unknown>[]> {
			const result = await query(sql, params);
			return result.rows;
		},
		async get(
			sql: string,
			params: readonly unknown[],
		): Promise<Record<string, unknown> | undefined> {
			const result = await query(sql, params);
			return result.rows[0];
		},
		async run(sql: string, params: readonly unknown[]): Promise<RunResult> {
			const result = await query(sql, params);
			return { changes: result.rowCount ?? 0, lastInsertRowid: 0 };
		},
		async close(): Promise<void> {
			if (closed) return;
			closed = true;
			if (connectPromise !== null) {
				try {
					await connectPromise;
				} catch {
					// A failed connection leaves nothing to close.
				}
			}
			if (client !== null) {
				try {
					await client.end();
				} catch {
					// Closing is best effort, matching the SQLite driver.
				}
				client = null;
			}
		},
	};
}

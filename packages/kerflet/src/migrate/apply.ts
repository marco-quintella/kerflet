import { beginSql, type Dialect } from "../driver.ts";
import { fail, KerfletError, isKerfletError } from "../errors.ts";
import { openPostgresDriver } from "../postgres/driver.ts";
import { quoteIdent } from "../query/compile.ts";
import { openSqliteDriver } from "../sqlite/driver.ts";
import { loadMigrationFiles, type MigrationFile } from "./files.ts";
import { ensureLedger, insertLedgerRow, readLedger } from "./ledger.ts";
import { validateLedger } from "./validate.ts";

export interface ApplyOptions {
	readonly database: string;
	readonly migrations: string;
	readonly dialect?: Dialect;
}

export interface ApplyInfo {
	readonly applied: string[];
	readonly totalApplied: number;
}

export interface ApplyResult {
	readonly findings: KerfletError[];
	readonly info: ApplyInfo;
}

interface AlterCandidate {
	readonly table: string;
	readonly column: string;
}

function notNullAlterCandidates(sql: string): AlterCandidate[] {
	const candidates: AlterCandidate[] = [];
	const withoutComments = sql.replace(/--[^\n]*/g, "");
	for (const raw of withoutComments.split(";")) {
		const statement = raw.trim();
		if (statement === "") continue;
		const match =
			/^ALTER\s+TABLE\s+(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s+ADD\s+(?:COLUMN\s+)?(?:"([^"]+)"|([A-Za-z_][A-Za-z0-9_]*))\s+([\s\S]*)$/i.exec(
				statement,
			);
		if (match === null) continue;
		const table = (match[1] ?? match[2]) as string;
		const column = (match[3] ?? match[4]) as string;
		const rest = match[5] ?? "";
		const hasNotNull = /\bNOT\s+NULL\b/i.test(rest);
		const hasDefault = /\bDEFAULT\b/i.test(rest);
		if (hasNotNull && !hasDefault) {
			candidates.push({ table, column });
		}
	}
	return candidates;
}

function messageOf(error: unknown): string {
	if (isKerfletError(error)) return error.detail[0] ?? error.message;
	return error instanceof Error ? error.message : String(error);
}

export async function applyMigrations(options: ApplyOptions): Promise<ApplyResult> {
	const empty: ApplyInfo = { applied: [], totalApplied: 0 };
	const loaded = loadMigrationFiles(options.migrations);
	if (loaded.findings.length > 0) {
		return { findings: loaded.findings, info: empty };
	}

	const dialect = options.dialect ?? "sqlite";
	let driver;
	try {
		driver =
			dialect === "postgres"
				? openPostgresDriver(options.database)
				: openSqliteDriver(options.database);
	} catch (error) {
		if (error instanceof KerfletError) return { findings: [error], info: empty };
		throw error;
	}

	try {
		await ensureLedger(driver);
		const ledger = await readLedger(driver);
		const validation = validateLedger(loaded.files, ledger);
		if (validation.findings.length > 0) {
			return { findings: validation.findings, info: { applied: [], totalApplied: ledger.length } };
		}
		const pending: MigrationFile[] = validation.pending;
		if (pending.length === 0) {
			return { findings: [], info: { applied: [], totalApplied: ledger.length } };
		}

		const preconditionFindings: KerfletError[] = [];
		for (const file of pending) {
			for (const candidate of notNullAlterCandidates(file.sql)) {
				const tableRow =
					dialect === "postgres"
						? await driver.get(
								"SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name = $1",
								[candidate.table],
							)
						: await driver.get(
								"SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
								[candidate.table],
							);
				if (tableRow === undefined) continue;
				const countRow = await driver.get(
					`SELECT COUNT(*) AS n FROM ${quoteIdent(candidate.table)}`,
					[],
				);
				const rows = Number(countRow?.n ?? 0);
				if (rows > 0) {
					preconditionFindings.push(
						fail("KRF3008", {
							detail: [
								`file ${file.fileName}`,
								`table ${candidate.table}`,
								`column ${candidate.column}`,
								`rows ${rows}`,
							],
							file: file.fileName,
						}),
					);
				}
			}
		}
		if (preconditionFindings.length > 0) {
			return { findings: preconditionFindings, info: { applied: [], totalApplied: ledger.length } };
		}

		await driver.exec(beginSql(dialect));
		try {
			for (const file of pending) {
				try {
					await driver.exec(file.sql);
				} catch (error) {
					throw fail("KRF3009", {
						detail: [`file ${file.fileName}`, messageOf(error)],
						file: file.fileName,
					});
				}
				await insertLedgerRow(driver, file, new Date().toISOString());
			}
			await driver.exec("COMMIT");
		} catch (error) {
			try {
				await driver.exec("ROLLBACK");
			} catch {
				// The original error is the useful one.
			}
			if (error instanceof KerfletError) {
				return { findings: [error], info: { applied: [], totalApplied: ledger.length } };
			}
			return {
				findings: [fail("KRF3009", { detail: [messageOf(error)] })],
				info: { applied: [], totalApplied: ledger.length },
			};
		}

		return {
			findings: [],
			info: {
				applied: pending.map((file) => file.fileName.replace(/\.sql$/, "")),
				totalApplied: ledger.length + pending.length,
			},
		};
	} catch (error) {
		if (error instanceof KerfletError) {
			return { findings: [error], info: empty };
		}
		throw error;
	} finally {
		await driver.close();
	}
}

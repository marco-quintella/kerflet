import { fail, MortiseError, isMortiseError } from "../errors.ts";
import { quoteIdent } from "../query/compile.ts";
import { openSqliteDriver } from "../sqlite/driver.ts";
import { loadMigrationFiles, type MigrationFile } from "./files.ts";
import { ensureLedger, insertLedgerRow, readLedger } from "./ledger.ts";
import { validateLedger } from "./validate.ts";

export interface ApplyOptions {
	readonly database: string;
	readonly migrations: string;
}

export interface ApplyInfo {
	readonly applied: string[];
	readonly totalApplied: number;
}

export interface ApplyResult {
	readonly findings: MortiseError[];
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
	if (isMortiseError(error)) return error.detail[0] ?? error.message;
	return error instanceof Error ? error.message : String(error);
}

export function applyMigrations(options: ApplyOptions): ApplyResult {
	const empty: ApplyInfo = { applied: [], totalApplied: 0 };
	const loaded = loadMigrationFiles(options.migrations);
	if (loaded.findings.length > 0) {
		return { findings: loaded.findings, info: empty };
	}

	let driver;
	try {
		driver = openSqliteDriver(options.database);
	} catch (error) {
		if (error instanceof MortiseError) return { findings: [error], info: empty };
		throw error;
	}

	try {
		ensureLedger(driver);
		const ledger = readLedger(driver);
		const validation = validateLedger(loaded.files, ledger);
		if (validation.findings.length > 0) {
			return { findings: validation.findings, info: { applied: [], totalApplied: ledger.length } };
		}
		const pending: MigrationFile[] = validation.pending;
		if (pending.length === 0) {
			return { findings: [], info: { applied: [], totalApplied: ledger.length } };
		}

		const preconditionFindings: MortiseError[] = [];
		for (const file of pending) {
			for (const candidate of notNullAlterCandidates(file.sql)) {
				const tableRow = driver.get(
					"SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
					[candidate.table],
				);
				if (tableRow === undefined) continue;
				const countRow = driver.get(
					`SELECT COUNT(*) AS n FROM ${quoteIdent(candidate.table)}`,
					[],
				);
				const rows = Number(countRow?.n ?? 0);
				if (rows > 0) {
					preconditionFindings.push(
						fail("MTS3008", {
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

		driver.exec("BEGIN IMMEDIATE");
		try {
			for (const file of pending) {
				try {
					driver.exec(file.sql);
				} catch (error) {
					throw fail("MTS3009", {
						detail: [`file ${file.fileName}`, messageOf(error)],
						file: file.fileName,
					});
				}
				insertLedgerRow(driver, file, new Date().toISOString());
			}
			driver.exec("COMMIT");
		} catch (error) {
			try {
				driver.exec("ROLLBACK");
			} catch {
				// The original error is the useful one.
			}
			if (error instanceof MortiseError) {
				return { findings: [error], info: { applied: [], totalApplied: ledger.length } };
			}
			return {
				findings: [fail("MTS3009", { detail: [messageOf(error)] })],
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
	} finally {
		driver.close();
	}
}

import { placeholder, type Driver } from "../driver.ts";
import type { MigrationFile } from "./files.ts";

export const LEDGER_TABLE = "_kerflet_migrations";

export interface LedgerRow {
	readonly version: number;
	readonly name: string;
	readonly checksum: string;
	readonly appliedAt: string;
}

export async function ensureLedger(driver: Driver): Promise<void> {
	const ddl =
		driver.dialect === "postgres"
			? `CREATE TABLE IF NOT EXISTS ${LEDGER_TABLE} (version BIGINT PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)`
			: `CREATE TABLE IF NOT EXISTS ${LEDGER_TABLE} (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)`;
	await driver.exec(ddl);
}

export async function ledgerExists(driver: Driver): Promise<boolean> {
	const row =
		driver.dialect === "postgres"
			? await driver.get(
					"SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name = $1",
					[LEDGER_TABLE],
				)
			: await driver.get(
					"SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
					[LEDGER_TABLE],
				);
	return row !== undefined;
}

export async function readLedger(driver: Driver): Promise<LedgerRow[]> {
	if (!(await ledgerExists(driver))) return [];
	const rows = await driver.all(
		`SELECT version, name, checksum, applied_at FROM ${LEDGER_TABLE} ORDER BY version ASC`,
		[],
	);
	return rows.map((row) => ({
		version: Number(row.version),
		name: String(row.name),
		checksum: String(row.checksum),
		appliedAt: String(row.applied_at),
	}));
}

export async function insertLedgerRow(
	driver: Driver,
	file: MigrationFile,
	appliedAt: string,
): Promise<void> {
	const p = (index: number) => placeholder(driver.dialect, index);
	await driver.run(
		`INSERT INTO ${LEDGER_TABLE} (version, name, checksum, applied_at) VALUES (${p(1)}, ${p(2)}, ${p(3)}, ${p(4)})`,
		[file.version, file.name, file.checksum, appliedAt],
	);
}

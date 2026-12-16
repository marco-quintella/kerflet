import type { Driver } from "../sqlite/driver.ts";
import type { MigrationFile } from "./files.ts";

export const LEDGER_TABLE = "_mortise_migrations";

export interface LedgerRow {
	readonly version: number;
	readonly name: string;
	readonly checksum: string;
	readonly appliedAt: string;
}

export function ensureLedger(driver: Driver): void {
	driver.exec(
		`CREATE TABLE IF NOT EXISTS ${LEDGER_TABLE} (version INTEGER PRIMARY KEY, name TEXT NOT NULL, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)`,
	);
}

export function ledgerExists(driver: Driver): boolean {
	const row = driver.get(
		"SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?",
		[LEDGER_TABLE],
	);
	return row !== undefined;
}

export function readLedger(driver: Driver): LedgerRow[] {
	if (!ledgerExists(driver)) return [];
	const rows = driver.all(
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

export function insertLedgerRow(driver: Driver, file: MigrationFile, appliedAt: string): void {
	driver.run(
		`INSERT INTO ${LEDGER_TABLE} (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)`,
		[file.version, file.name, file.checksum, appliedAt],
	);
}

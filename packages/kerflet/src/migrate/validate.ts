import { fail, KerfletError } from "../errors.ts";
import { padVersion, type MigrationFile } from "./files.ts";
import type { LedgerRow } from "./ledger.ts";

export interface LedgerValidation {
	readonly findings: KerfletError[];
	readonly applied: MigrationFile[];
	readonly pending: MigrationFile[];
	readonly unknown: LedgerRow[];
}

export function validateLedger(
	files: readonly MigrationFile[],
	ledger: readonly LedgerRow[],
): LedgerValidation {
	const findings: KerfletError[] = [];
	const appliedByVersion = new Map<number, LedgerRow>();
	for (const row of ledger) appliedByVersion.set(row.version, row);

	const filesByVersion = new Map<number, MigrationFile>();
	for (const file of files) filesByVersion.set(file.version, file);

	const applied: MigrationFile[] = [];
	const pending: MigrationFile[] = [];
	const unknown: LedgerRow[] = [];

	for (const row of ledger) {
		const file = filesByVersion.get(row.version);
		if (file === undefined) {
			unknown.push(row);
			findings.push(
				fail("KRF3003", {
					detail: [`applied version ${padVersion(row.version)} (${row.name}) has no file in migrations/`],
				}),
			);
			continue;
		}
		if (file.checksum !== row.checksum) {
			findings.push(
				fail("KRF3002", {
					detail: [`file ${file.fileName}`, `recorded ${row.checksum}`, `on disk ${file.checksum}`],
					file: file.fileName,
				}),
			);
		}
		applied.push(file);
	}

	let maxApplied = 0;
	for (const row of ledger) if (row.version > maxApplied) maxApplied = row.version;

	for (const file of files) {
		if (appliedByVersion.has(file.version)) continue;
		pending.push(file);
		if (file.version < maxApplied) {
			findings.push(
				fail("KRF3003", {
					detail: [
						`${file.fileName} is not applied but version ${padVersion(maxApplied)} is`,
					],
					file: file.fileName,
				}),
			);
		}
	}

	applied.sort((a, b) => a.version - b.version);
	pending.sort((a, b) => a.version - b.version);
	unknown.sort((a, b) => a.version - b.version);
	return { findings, applied, pending, unknown };
}

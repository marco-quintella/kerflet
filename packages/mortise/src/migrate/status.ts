import { existsSync } from "node:fs";
import { MortiseError, isMortiseError } from "../errors.ts";
import { openSqliteDriver, type Driver } from "../sqlite/driver.ts";
import { loadMigrationFiles, padVersion, stripSqlExtension } from "./files.ts";
import { ledgerExists, readLedger } from "./ledger.ts";
import { validateLedger } from "./validate.ts";

export interface StatusOptions {
	readonly database: string;
	readonly migrations: string;
}

export interface StatusInfo {
	readonly applied: string[];
	readonly pending: string[];
	readonly unknown: string[];
}

export interface StatusResult {
	readonly findings: MortiseError[];
	readonly info: StatusInfo;
}

export function migrationStatus(options: StatusOptions): StatusResult {
	const loaded = loadMigrationFiles(options.migrations);
	const findings: MortiseError[] = [...loaded.findings];
	const noLedger = { applied: [], pending: [], unknown: [] } satisfies StatusInfo;

	if (options.database !== ":memory:" && !existsSync(options.database)) {
		const pending = loaded.files.map((file) => stripSqlExtension(file.fileName));
		return { findings, info: { applied: [], pending, unknown: [] } };
	}

	let driver: Driver;
	try {
		driver = openSqliteDriver(options.database, { readOnly: options.database !== ":memory:" });
	} catch (error) {
		if (isMortiseError(error)) findings.push(error);
		return { findings, info: noLedger };
	}
	try {
		const ledger = ledgerExists(driver) ? readLedger(driver) : [];
		const validation = validateLedger(loaded.files, ledger);
		findings.push(...validation.findings);
		return {
			findings,
			info: {
				applied: validation.applied.map((file) => stripSqlExtension(file.fileName)),
				pending: validation.pending.map((file) => stripSqlExtension(file.fileName)),
				unknown: validation.unknown.map((row) => `${padVersion(row.version)}_${row.name}`),
			},
		};
	} finally {
		driver.close();
	}
}

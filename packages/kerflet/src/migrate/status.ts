import { existsSync } from "node:fs";
import type { Dialect, Driver } from "../driver.ts";
import { KerfletError, isKerfletError } from "../errors.ts";
import { openPostgresDriver } from "../postgres/driver.ts";
import { openSqliteDriver } from "../sqlite/driver.ts";
import { loadMigrationFiles, padVersion, stripSqlExtension } from "./files.ts";
import { ledgerExists, readLedger } from "./ledger.ts";
import { validateLedger } from "./validate.ts";

export interface StatusOptions {
	readonly database: string;
	readonly migrations: string;
	readonly dialect?: Dialect;
}

export interface StatusInfo {
	readonly applied: string[];
	readonly pending: string[];
	readonly unknown: string[];
}

export interface StatusResult {
	readonly findings: KerfletError[];
	readonly info: StatusInfo;
}

export async function migrationStatus(options: StatusOptions): Promise<StatusResult> {
	const loaded = loadMigrationFiles(options.migrations);
	const findings: KerfletError[] = [...loaded.findings];
	const noLedger = { applied: [], pending: [], unknown: [] } satisfies StatusInfo;
	const dialect = options.dialect ?? "sqlite";

	if (dialect === "sqlite" && options.database !== ":memory:" && !existsSync(options.database)) {
		const pending = loaded.files.map((file) => stripSqlExtension(file.fileName));
		return { findings, info: { applied: [], pending, unknown: [] } };
	}

	let driver: Driver;
	try {
		driver =
			dialect === "postgres"
				? openPostgresDriver(options.database)
				: openSqliteDriver(options.database, { readOnly: options.database !== ":memory:" });
	} catch (error) {
		if (isKerfletError(error)) findings.push(error);
		return { findings, info: noLedger };
	}
	try {
		const ledger = (await ledgerExists(driver)) ? await readLedger(driver) : [];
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
	} catch (error) {
		if (error instanceof KerfletError) findings.push(error);
		else throw error;
		return { findings, info: noLedger };
	} finally {
		await driver.close();
	}
}

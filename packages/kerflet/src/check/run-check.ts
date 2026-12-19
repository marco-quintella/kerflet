import { existsSync } from "node:fs";
import type { Dialect, Driver } from "../driver.ts";
import {
	fail,
	findingFromError,
	isKerfletError,
	type KerfletError,
	type SerializedFinding,
} from "../errors.ts";
import { diffModels, formatDriftLine, type DiffResult } from "../migrate/diff.ts";
import { loadMigrationFiles, stripSqlExtension } from "../migrate/files.ts";
import { ledgerExists, readLedger } from "../migrate/ledger.ts";
import { replayIntoMemory } from "../migrate/replay.ts";
import { validateLedger } from "../migrate/validate.ts";
import { openPostgresDriver } from "../postgres/driver.ts";
import { introspectPostgresModel } from "../postgres/introspect.ts";
import { loadSchemaModule } from "../schema/load.ts";
import type { SchemaModel } from "../schema/model.ts";
import { openSqliteDriver } from "../sqlite/driver.ts";
import { introspectModel } from "../sqlite/introspect.ts";

export interface CheckOptions {
	readonly schemaPath: string;
	readonly databasePath: string;
	readonly migrationsDir: string;
	readonly offline?: boolean;
	readonly dialect?: Dialect;
}

export interface CheckInfo {
	readonly schemaTables: number;
	readonly migrationFiles: number;
	readonly replayed: boolean;
	readonly databaseChecked: boolean;
	readonly pending: number;
}

export interface CheckResult {
	readonly ok: boolean;
	readonly findings: SerializedFinding[];
	readonly info: CheckInfo;
}

export function slugFromDiff(diff: DiffResult): string {
	const op = diff.supported[0];
	if (op === undefined) return "change";
	switch (op.kind) {
		case "createTable":
			return `create-${op.table.name}`;
		case "addColumn":
			return `add-${op.table}-${op.column.name}`;
		case "createIndex":
			return `create-${op.index.name.replaceAll("_", "-")}`;
		case "dropIndex":
			return `drop-${op.index.name.replaceAll("_", "-")}`;
	}
}

function driftHint(diff: DiffResult): string {
	if (diff.supported.length > 0) {
		return `kerflet migrate create --name ${slugFromDiff(diff)}`;
	}
	return "Write migrations/NNNN_<slug>.sql yourself, then run kerflet check.";
}

async function checkLiveDatabase(
	options: CheckOptions,
	model: SchemaModel,
	loadedFiles: ReturnType<typeof loadMigrationFiles>["files"],
	pushError: (error: KerfletError) => void,
	info: { pending: number; databaseChecked: boolean },
): Promise<void> {
	const dialect = options.dialect ?? "sqlite";
	if (dialect === "sqlite") {
		if (
			options.offline === true ||
			options.databasePath === ":memory:" ||
			!existsSync(options.databasePath)
		) {
			return;
		}
	}
	if (options.offline === true && dialect === "sqlite") return;
	if (options.offline === true && dialect === "postgres") return;
	info.databaseChecked = true;
	const driver: Driver =
		dialect === "postgres"
			? openPostgresDriver(options.databasePath)
			: openSqliteDriver(options.databasePath, { readOnly: true });
	try {
		const ledger = (await ledgerExists(driver)) ? await readLedger(driver) : [];
		const validation = validateLedger(loadedFiles, ledger);
		for (const error of validation.findings) pushError(error);
		info.pending = validation.pending.length;
		if (validation.pending.length > 0) {
			pushError(
				fail("KRF3004", {
					detail: validation.pending.map((file) => `pending ${stripSqlExtension(file.fileName)}`),
					hint: "kerflet migrate apply",
					file: options.databasePath,
				}),
			);
		}
		const live =
			dialect === "postgres"
				? await introspectPostgresModel(driver)
				: await introspectModel(driver);
		const diff = diffModels(live, model);
		if (!diff.empty) {
			pushError(
				fail("KRF3006", {
					detail: diff.drift.map(formatDriftLine),
					hint: driftHint(diff),
					file: options.databasePath,
				}),
			);
		}
	} catch (error) {
		if (isKerfletError(error)) pushError(error);
		else throw error;
	} finally {
		await driver.close();
	}
}

export async function runCheck(options: CheckOptions): Promise<CheckResult> {
	const findings: SerializedFinding[] = [];
	const info = {
		schemaTables: 0,
		migrationFiles: 0,
		replayed: false,
		databaseChecked: false,
		pending: 0,
	};
	const pushError = (error: KerfletError): void => {
		findings.push(findingFromError(error));
	};
	const dialect = options.dialect ?? "sqlite";

	let model: SchemaModel;
	try {
		model = await loadSchemaModule(options.schemaPath);
	} catch (error) {
		if (isKerfletError(error)) {
			pushError(error);
			return { ok: false, findings, info };
		}
		throw error;
	}
	info.schemaTables = model.tables.size;

	const loaded = loadMigrationFiles(options.migrationsDir);
	info.migrationFiles = loaded.files.length;
	for (const error of loaded.findings) pushError(error);

	if (loaded.numberingValid && !(dialect === "postgres" && options.offline === true)) {
		let replay;
		try {
			replay = await replayIntoMemory(loaded.files, {
				dialect,
				database: options.databasePath,
			});
		} catch (error) {
			if (isKerfletError(error)) {
				pushError(error);
				return { ok: false, findings, info };
			}
			throw error;
		}
		if (replay.finding !== null) {
			pushError(replay.finding);
		} else if (replay.model !== null) {
			info.replayed = true;
			const diff = diffModels(replay.model, model);
			if (!diff.empty) {
				pushError(
					fail("KRF3006", {
						detail: diff.drift.map(formatDriftLine),
						hint: driftHint(diff),
						file: options.schemaPath,
					}),
				);
			}
		}
	}

	await checkLiveDatabase(options, model, loaded.files, pushError, info);

	return { ok: findings.length === 0, findings, info };
}

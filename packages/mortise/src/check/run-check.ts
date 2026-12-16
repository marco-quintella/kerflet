import { existsSync } from "node:fs";
import {
	fail,
	findingFromError,
	isMortiseError,
	type MortiseError,
	type SerializedFinding,
} from "../errors.ts";
import { diffModels, formatDriftLine, type DiffResult } from "../migrate/diff.ts";
import { loadMigrationFiles, stripSqlExtension } from "../migrate/files.ts";
import { ledgerExists, readLedger } from "../migrate/ledger.ts";
import { replayIntoMemory } from "../migrate/replay.ts";
import { validateLedger } from "../migrate/validate.ts";
import { loadSchemaModule } from "../schema/load.ts";
import type { SchemaModel } from "../schema/model.ts";
import { openSqliteDriver } from "../sqlite/driver.ts";
import { introspectModel } from "../sqlite/introspect.ts";

export interface CheckOptions {
	readonly schemaPath: string;
	readonly databasePath: string;
	readonly migrationsDir: string;
	readonly offline?: boolean;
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
		return `mortise migrate create --name ${slugFromDiff(diff)}`;
	}
	return "Write migrations/NNNN_<slug>.sql yourself, then run mortise check.";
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
	const pushError = (error: MortiseError): void => {
		findings.push(findingFromError(error));
	};

	let model: SchemaModel;
	try {
		model = await loadSchemaModule(options.schemaPath);
	} catch (error) {
		if (isMortiseError(error)) {
			pushError(error);
			return { ok: false, findings, info };
		}
		throw error;
	}
	info.schemaTables = model.tables.size;

	const loaded = loadMigrationFiles(options.migrationsDir);
	info.migrationFiles = loaded.files.length;
	for (const error of loaded.findings) pushError(error);

	if (loaded.numberingValid) {
		const replay = replayIntoMemory(loaded.files);
		if (replay.finding !== null) {
			pushError(replay.finding);
		} else if (replay.model !== null) {
			info.replayed = true;
			const diff = diffModels(replay.model, model);
			if (!diff.empty) {
				pushError(
					fail("MTS3006", {
						detail: diff.drift.map(formatDriftLine),
						hint: driftHint(diff),
						file: options.schemaPath,
					}),
				);
			}
		}
	}

	if (
		options.offline !== true &&
		options.databasePath !== ":memory:" &&
		existsSync(options.databasePath)
	) {
		info.databaseChecked = true;
		try {
			const driver = openSqliteDriver(options.databasePath, { readOnly: true });
			try {
				const ledger = ledgerExists(driver) ? readLedger(driver) : [];
				const validation = validateLedger(loaded.files, ledger);
				for (const error of validation.findings) pushError(error);
				info.pending = validation.pending.length;
				if (validation.pending.length > 0) {
					pushError(
						fail("MTS3004", {
							detail: validation.pending.map((file) => `pending ${stripSqlExtension(file.fileName)}`),
							hint: "mortise migrate apply",
							file: options.databasePath,
						}),
					);
				}
				const live = introspectModel(driver);
				const diff = diffModels(live, model);
				if (!diff.empty) {
					pushError(
						fail("MTS3006", {
							detail: diff.drift.map(formatDriftLine),
							hint: driftHint(diff),
							file: options.databasePath,
						}),
					);
				}
			} finally {
				driver.close();
			}
		} catch (error) {
			if (isMortiseError(error)) pushError(error);
			else throw error;
		}
	}

	return { ok: findings.length === 0, findings, info };
}

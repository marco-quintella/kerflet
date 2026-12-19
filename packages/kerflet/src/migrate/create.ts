import { mkdirSync, writeFileSync } from "node:fs";
import { relative, resolve, sep } from "node:path";
import type { Dialect } from "../driver.ts";
import { fail, type KerfletError } from "../errors.ts";
import { loadSchemaModule } from "../schema/load.ts";
import { diffModels } from "./diff.ts";
import { emitMigrationSql } from "./emit.ts";
import { isValidMigrationName, loadMigrationFiles, padVersion } from "./files.ts";
import { replayIntoMemory } from "./replay.ts";

export interface CreateMigrationOptions {
	readonly schemaPath: string;
	readonly migrationsDir: string;
	readonly name: string;
	readonly dialect?: Dialect;
	readonly database?: string;
}

export interface CreateInfo {
	readonly file: string;
	readonly operations: number;
}

export interface CreateResult {
	readonly findings: KerfletError[];
	readonly info: CreateInfo;
}

export async function createMigration(options: CreateMigrationOptions): Promise<CreateResult> {
	if (!isValidMigrationName(options.name)) {
		return {
			findings: [
				fail("KRF3001", {
					detail: [
						`invalid migration name ${JSON.stringify(options.name)}`,
						"expected [a-z0-9][a-z0-9_-]* in 1 to 64 characters",
					],
				}),
			],
			info: { file: "", operations: 0 },
		};
	}
	const target = await loadSchemaModule(options.schemaPath);
	const loaded = loadMigrationFiles(options.migrationsDir);
	if (loaded.findings.length > 0) {
		return { findings: loaded.findings, info: { file: "", operations: 0 } };
	}
	const replay = await replayIntoMemory(loaded.files, {
		dialect: options.dialect,
		...(options.database !== undefined ? { database: options.database } : {}),
	});
	if (replay.finding !== null || replay.model === null) {
		return {
			findings: replay.finding !== null ? [replay.finding] : [],
			info: { file: "", operations: 0 },
		};
	}

	const diff = diffModels(replay.model, target);
	if (diff.empty) {
		return { findings: [fail("KRF3007", { detail: ["schema matches the migrations"] })], info: { file: "", operations: 0 } };
	}

	const findings: KerfletError[] = [];
	for (const op of diff.unsupported) {
		findings.push(fail("KRF3005", { detail: [op.description] }));
	}
	for (const op of diff.supported) {
		if (op.kind !== "addColumn") continue;
		const table = target.tables.get(op.table);
		const hasForeignKey = table?.foreignKeys.some((fk) => fk.column === op.column.name) ?? false;
		const lacksStaticDefault = op.column.defaultValue === undefined;
		if (!op.column.nullable && lacksStaticDefault) {
			findings.push(
				fail("KRF3008", {
					detail: [
						`table ${op.table}`,
						`column ${op.column.name}`,
						"NOT NULL column needs a static default",
					],
				}),
			);
		} else if (!op.column.nullable && hasForeignKey) {
			findings.push(
				fail("KRF3008", {
					detail: [
						`table ${op.table}`,
						`column ${op.column.name}`,
						"NOT NULL foreign key column cannot be added to an existing table",
					],
				}),
			);
		}
	}
	if (findings.length > 0) {
		return { findings, info: { file: "", operations: 0 } };
	}

	const version = loaded.files.length + 1;
	const fileName = `${padVersion(version)}_${options.name}.sql`;
	const migrationsRoot = resolve(options.migrationsDir);
	const fullPath = resolve(migrationsRoot, fileName);
	if (relative(migrationsRoot, fullPath) !== fileName) {
		return {
			findings: [fail("KRF3001", { detail: [`invalid migration path ${fileName}`] })],
			info: { file: "", operations: 0 },
		};
	}
	try {
		mkdirSync(migrationsRoot, { recursive: true });
		writeFileSync(fullPath, emitMigrationSql(diff, target, options.dialect), "utf8");
	} catch (error) {
		return {
			findings: [
				fail("KRF3010", {
					detail: [`file ${fileName}`, error instanceof Error ? error.message : String(error)],
				}),
			],
			info: { file: "", operations: 0 },
		};
	}
	const reportPath = relative(process.cwd(), fullPath).split(sep).join("/");
	return { findings: [], info: { file: reportPath, operations: diff.supported.length } };
}

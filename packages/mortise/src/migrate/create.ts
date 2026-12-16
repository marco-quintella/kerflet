import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { fail, type MortiseError } from "../errors.ts";
import { loadSchemaModule } from "../schema/load.ts";
import { diffModels } from "./diff.ts";
import { emitMigrationSql } from "./emit.ts";
import { loadMigrationFiles, padVersion } from "./files.ts";
import { replayIntoMemory } from "./replay.ts";

export interface CreateMigrationOptions {
	readonly schemaPath: string;
	readonly migrationsDir: string;
	readonly name: string;
}

export interface CreateInfo {
	readonly file: string;
	readonly operations: number;
}

export interface CreateResult {
	readonly findings: MortiseError[];
	readonly info: CreateInfo;
}

export async function createMigration(options: CreateMigrationOptions): Promise<CreateResult> {
	const target = await loadSchemaModule(options.schemaPath);
	const loaded = loadMigrationFiles(options.migrationsDir);
	if (loaded.findings.length > 0) {
		return { findings: loaded.findings, info: { file: "", operations: 0 } };
	}
	const replay = replayIntoMemory(loaded.files);
	if (replay.finding !== null || replay.model === null) {
		return {
			findings: replay.finding !== null ? [replay.finding] : [],
			info: { file: "", operations: 0 },
		};
	}

	const diff = diffModels(replay.model, target);
	if (diff.empty) {
		return { findings: [fail("MTS3007", { detail: ["schema matches the migrations"] })], info: { file: "", operations: 0 } };
	}

	const findings: MortiseError[] = [];
	for (const op of diff.unsupported) {
		findings.push(fail("MTS3005", { detail: [op.description] }));
	}
	for (const op of diff.supported) {
		if (op.kind !== "addColumn") continue;
		const table = target.tables.get(op.table);
		const hasForeignKey = table?.foreignKeys.some((fk) => fk.column === op.column.name) ?? false;
		const lacksStaticDefault = op.column.defaultValue === undefined;
		if (!op.column.nullable && lacksStaticDefault) {
			findings.push(
				fail("MTS3008", {
					detail: [
						`table ${op.table}`,
						`column ${op.column.name}`,
						"NOT NULL column needs a static default",
					],
				}),
			);
		} else if (!op.column.nullable && hasForeignKey) {
			findings.push(
				fail("MTS3008", {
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
	const fullPath = join(options.migrationsDir, fileName);
	mkdirSync(options.migrationsDir, { recursive: true });
	writeFileSync(fullPath, emitMigrationSql(diff, target), "utf8");
	const reportPath = relative(process.cwd(), resolve(fullPath)).split(sep).join("/");
	return { findings: [], info: { file: reportPath, operations: diff.supported.length } };
}

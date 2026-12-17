import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fail, KerfletError } from "../errors.ts";
import { checksumSql } from "./checksum.ts";

const FILE_PATTERN = /^(\d{4})_([a-z0-9][a-z0-9_-]{0,63})\.sql$/;
const MIGRATION_NAME_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;

export function isValidMigrationName(name: string): boolean {
	return MIGRATION_NAME_PATTERN.test(name);
}

export interface MigrationFile {
	readonly version: number;
	readonly name: string;
	readonly fileName: string;
	readonly sql: string;
	readonly checksum: string;
}

export function padVersion(version: number): string {
	return String(version).padStart(4, "0");
}

export function stripSqlExtension(fileName: string): string {
	return fileName.replace(/\.sql$/, "");
}

export interface LoadedMigrations {
	readonly files: MigrationFile[];
	readonly findings: KerfletError[];
	readonly numberingValid: boolean;
}

export function loadMigrationFiles(migrationsDir: string): LoadedMigrations {
	const findings: KerfletError[] = [];
	const files: MigrationFile[] = [];
	if (!existsSync(migrationsDir)) {
		return { files, findings, numberingValid: true };
	}
	if (!statSync(migrationsDir).isDirectory()) {
		findings.push(fail("KRF3001", { detail: [`migrations path is not a directory: ${migrationsDir}`] }));
		return { files, findings, numberingValid: false };
	}
	const names = readdirSync(migrationsDir)
		.filter((name) => name.endsWith(".sql"))
		.sort();
	const seenVersions = new Set<number>();
	for (const fileName of names) {
		const match = FILE_PATTERN.exec(fileName);
		if (match === null) {
			findings.push(fail("KRF3001", { detail: [`invalid migration file name ${fileName}`, "expected NNNN_slug.sql"] }));
			continue;
		}
		const version = Number(match[1]);
		if (seenVersions.has(version)) {
			findings.push(fail("KRF3001", { detail: [`duplicate version ${padVersion(version)} (${fileName})`] }));
			continue;
		}
		seenVersions.add(version);
		const sql = readFileSync(join(migrationsDir, fileName), "utf8");
		files.push({
			version,
			name: match[2] as string,
			fileName,
			sql,
			checksum: checksumSql(sql),
		});
	}
	files.sort((a, b) => a.version - b.version);
	for (let index = 0; index < files.length; index += 1) {
		const expected = index + 1;
		const file = files[index] as MigrationFile;
		if (file.version !== expected) {
			findings.push(
				fail("KRF3001", {
					detail: [`expected ${padVersion(expected)}, found ${padVersion(file.version)} (${file.fileName})`],
				}),
			);
			break;
		}
	}
	return { files, findings, numberingValid: findings.length === 0 };
}

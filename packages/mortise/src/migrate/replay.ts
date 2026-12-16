import { formatDriftLine } from "./diff.ts";
import { fail, MortiseError } from "../errors.ts";
import { introspectModel } from "../sqlite/introspect.ts";
import { openSqliteDriver } from "../sqlite/driver.ts";
import type { SchemaModel } from "../schema/model.ts";
import type { MigrationFile } from "./files.ts";

export interface ReplayResult {
	readonly model: SchemaModel | null;
	readonly finding: MortiseError | null;
}

function sqliteMessage(error: unknown): string {
	if (error instanceof MortiseError) {
		return error.detail[0] ?? error.message;
	}
	return error instanceof Error ? error.message : String(error);
}

export function replayIntoMemory(files: readonly MigrationFile[]): ReplayResult {
	const driver = openSqliteDriver(":memory:");
	try {
		driver.exec("BEGIN");
		for (const file of files) {
			try {
				driver.exec(file.sql);
			} catch (error) {
				try {
					driver.exec("ROLLBACK");
				} catch {
					// nothing to roll back
				}
				return {
					model: null,
					finding: fail("MTS3009", {
						detail: [`file ${file.fileName}`, sqliteMessage(error)],
						file: file.fileName,
					}),
				};
			}
		}
		driver.exec("COMMIT");
		return { model: introspectModel(driver), finding: null };
	} finally {
		driver.close();
	}
}

export { formatDriftLine };

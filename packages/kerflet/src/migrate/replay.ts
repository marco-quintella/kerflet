import { randomUUID } from "node:crypto";
import { beginSql, type Dialect } from "../driver.ts";
import { fail, KerfletError } from "../errors.ts";
import { openPostgresDriver } from "../postgres/driver.ts";
import { introspectPostgresModel } from "../postgres/introspect.ts";
import { quoteIdent } from "../query/compile.ts";
import { introspectModel } from "../sqlite/introspect.ts";
import { openSqliteDriver } from "../sqlite/driver.ts";
import { emptySchemaModel, type SchemaModel } from "../schema/model.ts";
import type { MigrationFile } from "./files.ts";

export interface ReplayOptions {
	readonly dialect?: Dialect;
	readonly database?: string;
}

export interface ReplayResult {
	readonly model: SchemaModel | null;
	readonly finding: KerfletError | null;
}

function messageOf(error: unknown): string {
	if (error instanceof KerfletError) {
		return error.detail[0] ?? error.message;
	}
	return error instanceof Error ? error.message : String(error);
}

export async function replayIntoMemory(
	files: readonly MigrationFile[],
	options: ReplayOptions = {},
): Promise<ReplayResult> {
	const dialect = options.dialect ?? "sqlite";
	if (dialect === "postgres") {
		if (files.length === 0) {
			return { model: emptySchemaModel(), finding: null };
		}
		if (options.database === undefined || options.database === "") {
			throw fail("KRF5003", { detail: ["postgres replay needs a database connection string"] });
		}
		const driver = openPostgresDriver(options.database);
		const schema = `_kerflet_replay_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
		try {
			await driver.exec("BEGIN");
			await driver.exec(`CREATE SCHEMA ${quoteIdent(schema)}`);
			await driver.exec(`SET LOCAL search_path TO ${quoteIdent(schema)}`);
			for (const file of files) {
				try {
					await driver.exec(file.sql);
				} catch (error) {
					try {
						await driver.exec("ROLLBACK");
					} catch {
						// nothing to roll back
					}
					return {
						model: null,
						finding: fail("KRF3009", {
							detail: [`file ${file.fileName}`, messageOf(error)],
							file: file.fileName,
						}),
					};
				}
			}
			const model = await introspectPostgresModel(driver);
			await driver.exec("ROLLBACK");
			return { model, finding: null };
		} catch (error) {
			if (error instanceof KerfletError) {
				return { model: null, finding: error };
			}
			throw error;
		} finally {
			await driver.close();
		}
	}

	const driver = openSqliteDriver(":memory:");
	try {
		await driver.exec(beginSql("sqlite"));
		for (const file of files) {
			try {
				await driver.exec(file.sql);
			} catch (error) {
				try {
					await driver.exec("ROLLBACK");
				} catch {
					// nothing to roll back
				}
				return {
					model: null,
					finding: fail("KRF3009", {
						detail: [`file ${file.fileName}`, messageOf(error)],
						file: file.fileName,
					}),
				};
			}
		}
		await driver.exec("COMMIT");
		return { model: await introspectModel(driver), finding: null };
	} finally {
		await driver.close();
	}
}

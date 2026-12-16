import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { fail, isKerfletError } from "../errors.ts";
import { nextImportStamp } from "./import-stamp.ts";
import type { SchemaModel } from "./model.ts";

export async function loadSchemaModule(schemaPath: string): Promise<SchemaModel> {
	const url = `${pathToFileURL(resolve(schemaPath)).href}?v=${nextImportStamp()}`;
	let module: Record<string, unknown>;
	try {
		module = (await import(url)) as Record<string, unknown>;
	} catch (error) {
		if (isKerfletError(error) && error.code.startsWith("KRF1")) throw error;
		throw fail("KRF5004", {
			detail: [schemaPath, error instanceof Error ? error.message : String(error)],
			cause: error,
		});
	}
	const def = module.default as { model?: SchemaModel } | undefined;
	if (
		def !== undefined &&
		def !== null &&
		typeof def === "object" &&
		def.model !== undefined &&
		def.model.tables instanceof Map
	) {
		return def.model;
	}
	throw fail("KRF5004", {
		detail: [schemaPath, "schema module must default-export defineSchema(...)"],
	});
}

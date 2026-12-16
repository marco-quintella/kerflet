import type { AnyTableDefinition, TableDefinition } from "./builders.ts";
import type { SchemaModel } from "./model.ts";
import { parseSchema } from "./parse.ts";

export interface Schema<
	TO extends Record<string, AnyTableDefinition> = Record<string, AnyTableDefinition>,
> {
	readonly __schemaTables: TO;
	readonly tables: TO;
	readonly model: SchemaModel;
}

export function defineSchema<const TO extends Record<string, AnyTableDefinition>>(
	tables: TO,
): Schema<TO> {
	return { __schemaTables: tables, tables, model: parseSchema(tables) };
}

export type { TableDefinition };

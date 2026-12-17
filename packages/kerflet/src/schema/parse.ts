import { fail } from "../errors.ts";
import type { AnyTableDefinition, ColumnSpec, TableDefinition } from "./builders.ts";
import { isDateInRange, isValidIdentifier, isValidUuid } from "./ident.ts";
import {
	declaredTypeOf,
	type ColumnModel,
	type ForeignKeyModel,
	type IndexModel,
	type SchemaModel,
	type TableModel,
} from "./model.ts";

export function deriveRelationName(columnName: string): string {
	if (columnName.endsWith("Id") && columnName.length > 2) {
		return columnName.slice(0, -2);
	}
	if (columnName.endsWith("_id") && columnName.length > 3) {
		return columnName.slice(0, -3);
	}
	return columnName;
}

export function assertUniqueColumnNames(columns: readonly { name: string }[]): void {
	const seen = new Set<string>();
	for (const column of columns) {
		if (seen.has(column.name)) {
			throw fail("KRF1001", { detail: [`column ${column.name}`] });
		}
		seen.add(column.name);
	}
}

function jsonDefaultIsValid(value: unknown, parser: (raw: unknown) => unknown): boolean {
	try {
		const roundTripped: unknown = JSON.parse(JSON.stringify(value) ?? "null");
		parser(roundTripped);
		return true;
	} catch {
		return false;
	}
}

function defaultMismatch(
	spec: ColumnSpec,
	value: unknown,
): string | null {
	const expected = (text: string): string => `expected ${text}, received ${describeValue(value)}`;
	switch (spec.kind) {
		case "text":
			return typeof value === "string" ? null : expected("string");
		case "uuid":
			return typeof value === "string" && isValidUuid(value) ? null : expected("uuid string");
		case "enum":
			return typeof value === "string" && (spec.enumValues ?? []).includes(value)
				? null
				: expected(`one of ${JSON.stringify(spec.enumValues ?? [])}`);
		case "integer":
			return typeof value === "number" && Number.isSafeInteger(value)
				? null
				: expected("safe integer");
		case "real":
			return typeof value === "number" && Number.isFinite(value) ? null : expected("finite number");
		case "boolean":
			return typeof value === "boolean" ? null : expected("boolean");
		case "timestamp":
			return value instanceof Date && Number.isFinite(value.getTime()) && isDateInRange(value.getTime())
				? null
				: expected("valid Date");
		case "json": {
			if (typeof spec.jsonParser !== "function") return "json column has no parser";
			return jsonDefaultIsValid(value, spec.jsonParser) ? null : expected("value accepted by the parser");
		}
	}
}

function describeValue(value: unknown): string {
	if (value === null) return "null";
	if (value === undefined) return "undefined";
	if (value instanceof Date) return `Date(${value.getTime()})`;
	if (typeof value === "string") return `string ${JSON.stringify(value)}`;
	return `${typeof value} ${JSON.stringify(value) ?? String(value)}`;
}

function parseColumn(tableName: string, name: string, spec: ColumnSpec): ColumnModel {
	if (spec.kind === "json" && typeof spec.jsonParser !== "function") {
		throw fail("KRF1006", { detail: [`table ${tableName}`, `column ${name}`] });
	}
	if (spec.hasDefault && !spec.defaultNow) {
		const mismatch = defaultMismatch(spec, spec.defaultValue);
		if (mismatch !== null) {
			throw fail("KRF1004", {
				detail: [`table ${tableName}`, `column ${name}`, mismatch],
			});
		}
	}
	const model: ColumnModel = {
		name,
		kind: spec.kind,
		nullable: spec.nullable,
		hasDefault: spec.hasDefault,
		...(spec.hasDefault && !spec.defaultNow ? { defaultValue: spec.defaultValue } : {}),
		...(spec.kind === "enum" ? { enumValues: [...(spec.enumValues ?? [])] } : {}),
		unique: spec.unique,
		...(spec.jsonParser !== undefined ? { parser: spec.jsonParser } : {}),
		isId: spec.isId,
		declaredType: declaredTypeOf(spec.kind, spec.isId),
	};
	return model;
}

interface RawTable {
	name: string;
	columns: ColumnModel[];
	indexes: IndexModel[];
	fkSources: { column: string; table: string; onDelete: "cascade" | "restrict" | "set null"; relation?: string; inverse?: string }[];
}

function parseRawTable(name: string, def: AnyTableDefinition): RawTable {
	if (!isValidIdentifier(name)) {
		throw fail("KRF1007", { detail: [`table name ${JSON.stringify(name)}`] });
	}
	const entries = Object.entries(def.columns);
	const columns: ColumnModel[] = [];
	const indexes: IndexModel[] = [];
	const fkSources: RawTable["fkSources"] = [];

	for (const [key, builder] of entries) {
		if (!isValidIdentifier(key)) {
			throw fail("KRF1007", { detail: [`column name ${JSON.stringify(key)} in table ${name}`] });
		}
		assertUniqueColumnNames([...columns, { name: key }]);
		const spec = builder.spec;
		columns.push(parseColumn(name, key, spec));
		if (spec.unique) {
			indexes.push({ name: `${name}_${key}_key`, columns: [key], unique: true });
		}
		if (spec.references !== undefined) {
			fkSources.push({ column: key, ...spec.references });
		}
	}

	const idColumns = columns.filter((column) => column.isId);
	const columnNamedId = columns.find((column) => column.name === "id");
	if (idColumns.length !== 1 || columnNamedId === undefined || !columnNamedId.isId) {
		throw fail("KRF1005", {
			detail: [`table ${name}`, `id columns found ${idColumns.length}`],
		});
	}

	const columnNames = new Set(columns.map((column) => column.name));
	for (const spec of def.indexes) {
		if (!isValidIdentifier(spec.name)) {
			throw fail("KRF1007", { detail: [`index name ${JSON.stringify(spec.name)} in table ${name}`] });
		}
		for (const columnName of spec.columns) {
			if (!columnNames.has(columnName)) {
				throw fail("KRF1003", {
					detail: [`index ${spec.name}`, `column ${columnName}`],
				});
			}
		}
		indexes.push({ name: spec.name, columns: [...spec.columns], unique: false });
	}

	return { name, columns, indexes, fkSources };
}

export function parseSchema(
	tables: Record<string, TableDefinition<string, Record<string, any>>>,
): SchemaModel {
	const rawTables: RawTable[] = [];
	const rawByName = new Map<string, RawTable>();
	const tableByLower = new Map<string, string>();

	for (const [exportName, def] of Object.entries(tables)) {
		const name = def.name;
		if (typeof name !== "string" || !isValidIdentifier(name)) {
			throw fail("KRF1007", { detail: [`table name ${JSON.stringify(name)}`] });
		}
		const existing = tableByLower.get(name.toLowerCase());
		if (existing !== undefined) {
			throw fail("KRF1001", {
				detail: [
					existing === name
						? `table ${name} is defined twice as ${exportName}`
						: `table ${name} collides with table ${existing} (SQLite names are case-insensitive)`,
				],
			});
		}
		if (exportName !== name) {
			throw fail("KRF1009", { detail: [`export key ${exportName}`, `table ${name}`] });
		}
		const raw = parseRawTable(name, def);
		rawTables.push(raw);
		rawByName.set(name, raw);
		tableByLower.set(name.toLowerCase(), name);
	}

	const tableNamesLower = new Set(tableByLower.keys());
	const indexOwners = new Map<string, string>();
	for (const raw of rawTables) {
		for (const index of raw.indexes) {
			const lower = index.name.toLowerCase();
			if (tableNamesLower.has(lower)) {
				throw fail("KRF1010", {
					detail: [
						`index ${index.name}`,
						`collides with table ${tableByLower.get(lower)}; SQLite tables and indexes share one namespace`,
					],
				});
			}
			const owner = indexOwners.get(lower);
			if (owner !== undefined) {
				throw fail("KRF1010", {
					detail: [
						`index ${index.name}`,
						`defined in tables ${owner} and ${raw.name}; SQLite index names are case-insensitive`,
					],
				});
			}
			indexOwners.set(lower, raw.name);
		}
	}

	const models = new Map<string, TableModel>();
	for (const raw of rawTables) {
		const foreignKeys: ForeignKeyModel[] = [];
		for (const fk of raw.fkSources) {
			const target = rawByName.get(fk.table);
			if (target === undefined) {
				throw fail("KRF1002", {
					detail: [`table ${raw.name}`, `column ${fk.column}`, `target ${fk.table}.id`],
				});
			}
			const targetId = target.columns.find((column) => column.isId);
			const sourceColumn = raw.columns.find((column) => column.name === fk.column);
			if (targetId === undefined || sourceColumn === undefined) {
				throw fail("KRF1002", {
					detail: [`table ${raw.name}`, `column ${fk.column}`, `target ${fk.table}.id`],
				});
			}
			const compatible =
				(sourceColumn.kind === "integer" && targetId.kind === "integer") ||
				(sourceColumn.kind === "text" && targetId.kind === "uuid");
			if (!compatible) {
				throw fail("KRF1008", {
					detail: [
						`column ${raw.name}.${sourceColumn.name} is ${sourceColumn.kind}`,
						`target ${fk.table}.id is ${targetId.kind}`,
					],
				});
			}
			foreignKeys.push({
				column: fk.column,
				table: fk.table,
				onDelete: fk.onDelete,
				relation: fk.relation ?? deriveRelationName(fk.column),
				inverse: fk.inverse ?? raw.name,
			});
		}
		models.set(raw.name, {
			name: raw.name,
			columns: raw.columns,
			primaryKey: "id",
			indexes: raw.indexes,
			foreignKeys,
		});
	}

	return { tables: models };
}

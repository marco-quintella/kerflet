import crypto from "node:crypto";
import type { Dialect } from "../driver.ts";
import { fail, formatValue } from "../errors.ts";
import type { ColumnModel, TableModel } from "../schema/model.ts";
import { describeRaw, decodeValue, encodeValue, kindDescription } from "./codecs.ts";

export function parseRow(
	table: TableModel,
	raw: Record<string, unknown>,
	dialect: Dialect = "sqlite",
): Record<string, unknown> {
	return parseSelectedRow(
		table,
		raw,
		table.columns.map((column) => column.name),
		dialect,
	);
}

export function parseSelectedRow(
	table: TableModel,
	raw: Record<string, unknown>,
	columns: readonly string[],
	dialect: Dialect = "sqlite",
): Record<string, unknown> {
	const selected = new Set(columns);
	const rowId = selected.has("id") ? raw.id : undefined;
	const row: Record<string, unknown> = {};
	for (const column of table.columns) {
		if (!selected.has(column.name)) continue;
		row[column.name] = decodeValue(table, column, rowId, raw[column.name], dialect);
	}
	return row;
}

function columnByName(table: TableModel, name: string): ColumnModel | undefined {
	return table.columns.find((column) => column.name === name);
}

function invalidColumn(table: TableModel, column: string, expected: string, received: string): never {
	throw fail("KRF4005", {
		detail: [`column ${table.name}.${column}`, `expected ${expected}`, `received ${received}`],
	});
}

export function prepareInsertRow(
	table: TableModel,
	values: Record<string, unknown>,
	dialect: Dialect = "sqlite",
): Record<string, unknown> {
	for (const key of Object.keys(values)) {
		if (columnByName(table, key) === undefined) {
			invalidColumn(table, key, "a column of the table", "unknown column");
		}
	}
	const row: Record<string, unknown> = {};
	for (const column of table.columns) {
		const provided =
			Object.prototype.hasOwnProperty.call(values, column.name) &&
			values[column.name] !== undefined;
		if (provided) {
			row[column.name] = encodeValue(table, column, values[column.name], dialect);
			continue;
		}
		if (column.isId && column.kind === "integer") {
			// Let SQLite rowid and PostgreSQL identity generate the id.
			continue;
		}
		if (column.isId && column.kind === "uuid") {
			row[column.name] = crypto.randomUUID();
			continue;
		}
		if (column.hasDefault) {
			const value = column.defaultValue === undefined && column.kind === "timestamp"
				? new Date()
				: column.defaultValue;
			row[column.name] = encodeValue(table, column, value, dialect);
			continue;
		}
		if (column.nullable) {
			row[column.name] = null;
			continue;
		}
		throw fail("KRF4005", {
			detail: [
				`column ${table.name}.${column.name}`,
				`expected ${kindDescription(column)}`,
				"received missing",
			],
		});
	}
	return row;
}

export function prepareUpdateData(
	table: TableModel,
	data: Record<string, unknown>,
	dialect: Dialect = "sqlite",
): Record<string, unknown> {
	const keys = Object.keys(data).filter((key) => data[key] !== undefined);
	if (keys.length === 0) {
		throw fail("KRF4006", { detail: [`table ${table.name}`, "no columns to set"] });
	}
	const set: Record<string, unknown> = {};
	for (const key of keys) {
		const column = columnByName(table, key);
		if (column === undefined) {
			invalidColumn(table, key, "a column of the table", "unknown column");
		}
		if (column.isId) {
			throw fail("KRF4005", {
				detail: [`column ${table.name}.${column.name}`, "expected a writable column", `received id ${formatValue(data[key])}`],
			});
		}
		set[key] = encodeValue(table, column, data[key], dialect);
	}
	return set;
}

export function describeEncodedValue(value: unknown): string {
	return describeRaw(value);
}

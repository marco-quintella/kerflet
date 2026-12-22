import type { Dialect } from "../driver.ts";
import { fail, formatValue } from "../errors.ts";
import { isDateInRange, isValidUuid } from "../schema/ident.ts";
import type { ColumnModel, TableModel } from "../schema/model.ts";
import { decodeBooleanNumber, decodeTimestampValue, encodeBoolean } from "./kinds.ts";

export function kindDescription(column: ColumnModel): string {
	switch (column.kind) {
		case "text":
			return "string";
		case "integer":
			return "safe integer";
		case "real":
			return "finite number";
		case "boolean":
			return "boolean";
		case "timestamp":
			return "valid Date";
		case "uuid":
			return "uuid string";
		case "enum":
			return `one of ${JSON.stringify(column.enumValues ?? [])}`;
		case "json":
			return "value accepted by the parser";
		default:
			return "a known Kerflet column kind";
	}
}

export function describeRaw(value: unknown): string {
	if (value === null) return "null";
	if (value === undefined) return "undefined";
	return `${typeof value} ${formatValue(value)}`;
}

function describeValueForWrite(table: TableModel, column: ColumnModel, value: unknown): string[] {
	return [
		`column ${table.name}.${column.name}`,
		`expected ${kindDescription(column)}`,
		`received ${describeRaw(value)}`,
	];
}

function invalidWrite(table: TableModel, column: ColumnModel, value: unknown): never {
	throw fail("KRF4005", { detail: describeValueForWrite(table, column, value) });
}

export function encodeValue(
	table: TableModel,
	column: ColumnModel,
	value: unknown,
	dialect: Dialect = "sqlite",
): unknown {
	if (value === null) {
		if (column.nullable) return null;
		invalidWrite(table, column, value);
	}
	switch (column.kind) {
		case "text":
			if (typeof value !== "string") invalidWrite(table, column, value);
			return value;
		case "integer":
			if (typeof value !== "number" || !Number.isSafeInteger(value)) invalidWrite(table, column, value);
			return value;
		case "real":
			if (typeof value !== "number" || !Number.isFinite(value)) invalidWrite(table, column, value);
			return value;
		case "boolean":
			if (typeof value !== "boolean") invalidWrite(table, column, value);
			return dialect === "postgres" ? value : encodeBoolean(value);
		case "timestamp":
			if (
				!(value instanceof Date) ||
				!Number.isFinite(value.getTime()) ||
				!isDateInRange(value.getTime())
			) {
				invalidWrite(table, column, value);
			}
			return dialect === "postgres" ? value : value.getTime();
		case "uuid":
			if (typeof value !== "string" || !isValidUuid(value)) invalidWrite(table, column, value);
			return value;
		case "enum":
			if (typeof value !== "string" || !(column.enumValues ?? []).includes(value)) {
				invalidWrite(table, column, value);
			}
			return value;
		case "json": {
			const parser = column.parser;
			if (typeof parser !== "function") invalidWrite(table, column, value);
			try {
				const serialized = JSON.stringify(value);
				if (serialized === undefined) invalidWrite(table, column, value);
				const parsed: unknown = JSON.parse(serialized);
				parser(parsed);
				return serialized;
			} catch {
				invalidWrite(table, column, value);
			}
		}
		default:
			invalidWrite(table, column, value);
	}
}

function invalidRow(
	table: TableModel,
	column: ColumnModel,
	rowId: unknown,
	raw: unknown,
	reason?: string,
): never {
	const detail = [`table ${table.name}`, `column ${table.name}.${column.name}`];
	if (rowId !== undefined) detail.push(`row id ${formatValue(rowId)}`);
	detail.push(`expected ${kindDescription(column)}`, `received ${describeRaw(raw)}`);
	if (reason !== undefined) detail.push(reason);
	throw fail("KRF4004", { detail });
}

export function decodeValue(
	table: TableModel,
	column: ColumnModel,
	rowId: unknown,
	raw: unknown,
	dialect: Dialect = "sqlite",
): unknown {
	if (raw === null) {
		if (column.nullable) return null;
		invalidRow(table, column, rowId, raw);
	}
	switch (column.kind) {
		case "text":
			if (typeof raw !== "string") invalidRow(table, column, rowId, raw);
			return raw;
		case "integer":
			if (typeof raw !== "number" || !Number.isSafeInteger(raw)) invalidRow(table, column, rowId, raw);
			return raw;
		case "real":
			if (typeof raw !== "number" || !Number.isFinite(raw)) invalidRow(table, column, rowId, raw);
			return raw;
		case "boolean": {
			if (dialect === "postgres" && typeof raw === "boolean") return raw;
			const decoded = decodeBooleanNumber(raw);
			if (decoded === null) invalidRow(table, column, rowId, raw);
			return decoded;
		}
		case "timestamp": {
			const decoded = raw instanceof Date ? raw.getTime() : decodeTimestampValue(raw);
			if (decoded === null) invalidRow(table, column, rowId, raw);
			return new Date(decoded);
		}
		case "uuid":
			if (typeof raw !== "string" || !isValidUuid(raw)) invalidRow(table, column, rowId, raw);
			return raw;
		case "enum":
			if (typeof raw !== "string" || !(column.enumValues ?? []).includes(raw)) {
				invalidRow(table, column, rowId, raw);
			}
			return raw;
		case "json": {
			const parser = column.parser;
			if (typeof parser !== "function") invalidRow(table, column, rowId, raw);
			if (typeof raw !== "string" && !(dialect === "postgres" && typeof raw === "object")) {
				invalidRow(table, column, rowId, raw);
			}
			try {
				const parsed: unknown = typeof raw === "string" ? JSON.parse(raw) : raw;
				return parser(parsed);
			} catch {
				invalidRow(table, column, rowId, raw, "reason JSON parse or parser failed");
			}
		}
		default:
			invalidRow(table, column, rowId, raw);
	}
}

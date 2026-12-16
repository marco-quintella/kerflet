import { quoteIdent } from "../query/compile.ts";
import type { ColumnModel, SchemaModel, TableModel } from "../schema/model.ts";
import type { DiffResult, DiffOp } from "./diff.ts";

function sqlString(value: string): string {
	return `'${value.replaceAll("'", "''")}'`;
}

function defaultValueLiteral(column: ColumnModel): string {
	const value = column.defaultValue;
	switch (column.kind) {
		case "text":
		case "enum":
		case "uuid":
			return sqlString(String(value));
		case "integer":
			return String(value);
		case "real":
			return String(value);
		case "boolean":
			return value ? "1" : "0";
		case "timestamp":
			return String(value instanceof Date ? value.getTime() : value);
		case "json":
			return sqlString(JSON.stringify(value) ?? "null");
		default:
			throw new Error(`unsupported default kind ${column.kind}`);
	}
}

function onDeleteSql(onDelete: string): string {
	if (onDelete === "cascade") return "CASCADE";
	if (onDelete === "set null") return "SET NULL";
	return "RESTRICT";
}

function columnDdl(table: TableModel, column: ColumnModel): string {
	const parts = [`${quoteIdent(column.name)} ${column.declaredType}`];
	if (column.isId) parts.push("PRIMARY KEY");
	if (!column.nullable && !column.isId) parts.push("NOT NULL");
	if (column.hasDefault && column.defaultValue !== undefined) {
		parts.push(`DEFAULT ${defaultValueLiteral(column)}`);
	}
	const fk = table.foreignKeys.find((candidate) => candidate.column === column.name);
	if (fk !== undefined) {
		parts.push(`REFERENCES ${quoteIdent(fk.table)} ("id") ON DELETE ${onDeleteSql(fk.onDelete)}`);
	}
	return parts.join(" ");
}

function createTableSql(table: TableModel): string {
	const lines = table.columns.map((column) => `  ${columnDdl(table, column)}`);
	return `CREATE TABLE ${quoteIdent(table.name)} (\n${lines.join(",\n")}\n);`;
}

function createIndexSql(tableName: string, index: { name: string; columns: readonly string[]; unique: boolean }): string {
	return `CREATE ${index.unique ? "UNIQUE " : ""}INDEX ${quoteIdent(index.name)} ON ${quoteIdent(tableName)} (${index.columns.map((column) => quoteIdent(column)).join(", ")});`;
}

function emitOp(op: DiffOp, target: SchemaModel): string[] {
	switch (op.kind) {
		case "createTable": {
			const statements = [createTableSql(op.table)];
			const indexes = [...op.table.indexes].sort((a, b) => a.name.localeCompare(b.name));
			for (const index of indexes) {
				statements.push(createIndexSql(op.table.name, index));
			}
			return statements;
		}
		case "addColumn": {
			const table = target.tables.get(op.table);
			if (table === undefined) return [];
			return [`ALTER TABLE ${quoteIdent(table.name)} ADD COLUMN ${columnDdl(table, op.column)};`];
		}
		case "createIndex":
			return [createIndexSql(op.table, op.index)];
		case "dropIndex":
			return [`DROP INDEX ${quoteIdent(op.index.name)};`];
	}
}

export function emitMigrationSql(diff: DiffResult, target: SchemaModel): string {
	const statements: string[] = [];
	for (const op of diff.supported) {
		statements.push(...emitOp(op, target));
	}
	return `${statements.join("\n\n")}\n`;
}

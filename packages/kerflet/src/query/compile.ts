import { placeholder, type Dialect } from "../driver.ts";
import { encodeValue } from "../codec/codecs.ts";
import { fail, formatValue } from "../errors.ts";
import type { ColumnModel, ColumnModelKind, SchemaModel, TableModel } from "../schema/model.ts";
import type { CompiledSql, Condition, OrderTerm, QueryPlan } from "./plan.ts";

export function quoteIdent(name: string): string {
	return `"${name.replaceAll('"', '""')}"`;
}

const COMPARISON_OPS = new Set(["gt", "gte", "lt", "lte"]);
const ALL_OPS = new Set(["in", "notIn", "like", "gt", "gte", "lt", "lte"]);

const SQL_OPERATOR: Record<string, string> = {
	gt: ">",
	gte: ">=",
	lt: "<",
	lte: "<=",
};

function allowedComparisonKinds(kind: ColumnModelKind): boolean {
	return kind === "integer" || kind === "real" || kind === "timestamp";
}

export function hasAnyCondition(where: unknown): boolean {
	if (typeof where !== "object" || where === null || Array.isArray(where)) return false;
	for (const [key, value] of Object.entries(where)) {
		if (value === undefined) continue;
		if (key === "or") {
			if (Array.isArray(value) && value.some((item) => hasAnyCondition(item))) return true;
		} else {
			return true;
		}
	}
	return false;
}

function invalidFilter(table: TableModel, column: string, expected: string, received: unknown): never {
	throw fail("KRF4005", {
		detail: [`column ${table.name}.${column}`, `expected ${expected}`, `received ${formatValue(received)}`],
	});
}

function isPlainOperatorObject(value: unknown): value is Record<string, unknown> {
	if (typeof value !== "object" || value === null || value instanceof Date || Array.isArray(value)) {
		return false;
	}
	const keys = Object.keys(value);
	return keys.length > 0 && keys.every((key) => ALL_OPS.has(key));
}

function conditionForValue(
	table: TableModel,
	column: ColumnModel,
	value: unknown,
): Condition {
	if (value === null) {
		if (!column.nullable) {
			invalidFilter(table, column.name, `${column.kind} value or null on a nullable column`, value);
		}
		return { op: "null", column: column.name, equals: true };
	}
	if (isPlainOperatorObject(value)) {
		const terms: Condition[] = [];
		for (const [op, operand] of Object.entries(value)) {
			if (op === "in" || op === "notIn") {
				if (!Array.isArray(operand)) {
					invalidFilter(table, column.name, `${op} needs an array`, operand);
				}
				const values = operand.map((item) => encodeValue(table, column, item));
				terms.push({ op: "in", column: column.name, values, negate: op === "notIn" });
				continue;
			}
			if (op === "like") {
				if (column.kind !== "text") invalidFilter(table, column.name, "like on a text column", value);
				if (typeof operand !== "string") invalidFilter(table, column.name, "like pattern string", operand);
				terms.push({ op: "cmp", column: column.name, operator: "like", value: operand });
				continue;
			}
			if (COMPARISON_OPS.has(op)) {
				if (!allowedComparisonKinds(column.kind)) {
					invalidFilter(table, column.name, `comparison operator on a ${column.kind} column`, value);
				}
				terms.push({
					op: "cmp",
					column: column.name,
					operator: SQL_OPERATOR[op] as "<" | "<=" | ">" | ">=",
					value: encodeValue(table, column, operand),
				});
				continue;
			}
			invalidFilter(table, column.name, "a supported filter operator", value);
		}
		if (terms.length === 1) return terms[0] as Condition;
		return { op: "and", terms };
	}
	if (typeof value === "object" && !(value instanceof Date)) {
		invalidFilter(table, column.name, "a value, null, or a filter operator object", value);
	}
	return { op: "cmp", column: column.name, operator: "=", value: encodeValue(table, column, value) };
}

function buildConditionInternal(table: TableModel, where: Record<string, unknown>): Condition {
	const terms: Condition[] = [];
	for (const [key, value] of Object.entries(where)) {
		if (value === undefined) continue;
		if (key === "or") {
			if (!Array.isArray(value) || value.length === 0) {
				throw fail("KRF4001", { detail: [`table ${table.name}`, "or needs at least one condition"] });
			}
			const orTerms = value.map((item) => {
				if (typeof item !== "object" || item === null || Array.isArray(item) || !hasAnyCondition(item)) {
					throw fail("KRF4001", { detail: [`table ${table.name}`, "or item has 0 conditions"] });
				}
				return buildConditionInternal(table, item as Record<string, unknown>);
			});
			terms.push({ op: "or", terms: orTerms });
			continue;
		}
		const column = table.columns.find((candidate) => candidate.name === key);
		if (column === undefined) {
			invalidFilter(table, key, "a column of the table", value);
		}
		if (column.kind === "json") {
			invalidFilter(table, key, "a filterable column (json columns are not filterable)", value);
		}
		terms.push(conditionForValue(table, column, value));
	}
	if (terms.length === 0) {
		throw fail("KRF4001", { detail: [`table ${table.name}`, "0 conditions"] });
	}
	if (terms.length === 1) return terms[0] as Condition;
	return { op: "and", terms };
}

export function buildCondition(
	table: TableModel,
	where: unknown,
	label = "where",
): Condition {
	if (typeof where !== "object" || where === null || Array.isArray(where)) {
		throw fail("KRF4001", { detail: [`table ${table.name}`, `${label} must be an object`] });
	}
	if (!hasAnyCondition(where)) {
		throw fail("KRF4001", { detail: [`table ${table.name}`, "0 conditions"] });
	}
	return buildConditionInternal(table, where as Record<string, unknown>);
}

export function buildOrderBy(table: TableModel, orderBy: unknown): OrderTerm[] {
	if (!Array.isArray(orderBy)) {
		throw fail("KRF4005", {
			detail: [`table ${table.name}`, "expected orderBy to be an array", `received ${formatValue(orderBy)}`],
		});
	}
	const terms: OrderTerm[] = [];
	for (const term of orderBy) {
		if (typeof term !== "object" || term === null || Array.isArray(term)) {
			throw fail("KRF4005", {
				detail: [`table ${table.name}`, "expected orderBy items like { column: 'asc' }", `received ${formatValue(term)}`],
			});
		}
		for (const [columnName, direction] of Object.entries(term)) {
			const column = table.columns.find((candidate) => candidate.name === columnName);
			if (column === undefined || column.kind === "json") {
				throw fail("KRF4005", {
					detail: [`column ${table.name}.${columnName}`, "expected an orderable column", "received unknown or json column"],
				});
			}
			if (direction !== "asc" && direction !== "desc") {
				throw fail("KRF4005", {
					detail: [`column ${table.name}.${columnName}`, "expected 'asc' or 'desc'", `received ${formatValue(direction)}`],
				});
			}
			terms.push({ column: columnName, direction });
		}
	}
	return terms;
}

export function validatePaging(limit: unknown, offset: unknown, orderCount: number, tableName: string): void {
	if (limit !== undefined) {
		if (typeof limit !== "number" || !Number.isSafeInteger(limit) || limit < 1) {
			throw fail("KRF4005", {
				detail: [`table ${tableName}`, "expected limit to be an integer of 1 or more", `received ${formatValue(limit)}`],
			});
		}
	}
	if (offset !== undefined) {
		if (typeof offset !== "number" || !Number.isSafeInteger(offset) || offset < 0) {
			throw fail("KRF4005", {
				detail: [`table ${tableName}`, "expected offset to be an integer of 0 or more", `received ${formatValue(offset)}`],
			});
		}
	}
	if (offset !== undefined && limit === undefined) {
		throw fail("KRF4005", {
			detail: [`table ${tableName}`, "offset requires limit", `received offset ${offset} without limit`],
		});
	}
	if ((limit !== undefined || offset !== undefined) && orderCount === 0) {
		throw fail("KRF4005", {
			detail: [`table ${tableName}`, "paged queries require orderBy", "received paging without orderBy"],
		});
	}
}

function push(params: unknown[], dialect: Dialect, value: unknown): string {
	params.push(value);
	return placeholder(dialect, params.length);
}

function compileCondition(condition: Condition, params: unknown[], dialect: Dialect): string {
	switch (condition.op) {
		case "cmp": {
			const column = quoteIdent(condition.column);
			if (condition.operator === "like") {
				return `${column} LIKE ${push(params, dialect, condition.value)}`;
			}
			return `${column} ${condition.operator} ${push(params, dialect, condition.value)}`;
		}
		case "in": {
			if (condition.values.length === 0) {
				return condition.negate ? "1 = 1" : "0 = 1";
			}
			const placeholders = condition.values
				.map((value) => push(params, dialect, value))
				.join(", ");
			return `${quoteIdent(condition.column)} ${condition.negate ? "NOT IN" : "IN"} (${placeholders})`;
		}
		case "null":
			return `${quoteIdent(condition.column)} IS ${condition.equals ? "NULL" : "NOT NULL"}`;
		case "and": {
			const parts = condition.terms.map((term) => compileCondition(term, params, dialect));
			return parts.length === 1 ? (parts[0] as string) : `(${parts.join(" AND ")})`;
		}
		case "or": {
			const parts = condition.terms.map((term) => compileCondition(term, params, dialect));
			return parts.length === 1 ? (parts[0] as string) : `(${parts.join(" OR ")})`;
		}
	}
}

function columnList(table: TableModel): string {
	return table.columns.map((column) => quoteIdent(column.name)).join(", ");
}

function selectedColumnList(table: TableModel, columns: readonly string[]): string {
	if (columns.length === 0) {
		throw fail("KRF4005", {
			detail: [`table ${table.name}`, "expected at least one selected column", "received 0 columns"],
		});
	}
	const names = columns.map((name) => {
		const column = table.columns.find((candidate) => candidate.name === name);
		if (column === undefined) {
			throw fail("KRF4005", {
				detail: [`column ${table.name}.${name}`, "expected a column of the table", "received unknown column"],
			});
		}
		return quoteIdent(column.name);
	});
	return names.join(", ");
}

function whereClause(
	condition: Condition | undefined,
	params: unknown[],
	required: boolean,
	dialect: Dialect,
): string {
	if (condition === undefined) {
		if (required) {
			throw fail("KRF4001", { detail: ["update and delete need a where condition"] });
		}
		return "";
	}
	return ` WHERE ${compileCondition(condition, params, dialect)}`;
}

export function compilePlan(
	plan: QueryPlan,
	model: SchemaModel,
	dialect: Dialect,
): CompiledSql {
	const table = model.tables.get(plan.table);
	if (table === undefined) {
		throw fail("KRF4005", { detail: [`table ${plan.table}`, "expected a table in the schema", "received unknown table"] });
	}
	const params: unknown[] = [];
	switch (plan.kind) {
		case "select": {
			validatePaging(plan.limit, plan.offset, plan.orderBy.length, table.name);
			let sql = `SELECT ${selectedColumnList(table, plan.columns)} FROM ${quoteIdent(table.name)}`;
			sql += whereClause(plan.where, params, false, dialect);
			if (plan.orderBy.length > 0) {
				const order = plan.orderBy
					.map((term: OrderTerm) => `${quoteIdent(term.column)} ${term.direction === "desc" ? "DESC" : "ASC"}`)
					.join(", ");
				sql += ` ORDER BY ${order}`;
			}
			if (plan.limit !== undefined) {
				sql += ` LIMIT ${push(params, dialect, plan.limit)}`;
				if (plan.offset !== undefined) {
					sql += ` OFFSET ${push(params, dialect, plan.offset)}`;
				}
			}
			return { sql, params };
		}
		case "insert": {
			const keys = Object.keys(plan.values);
			if (keys.length === 0) {
				return {
					sql: `INSERT INTO ${quoteIdent(table.name)} DEFAULT VALUES RETURNING ${columnList(table)}`,
					params,
				};
			}
			const cols = keys.map((key) => quoteIdent(key)).join(", ");
			const values = keys.map((key) => push(params, dialect, plan.values[key]));
			return {
				sql: `INSERT INTO ${quoteIdent(table.name)} (${cols}) VALUES (${values.join(", ")}) RETURNING ${columnList(table)}`,
				params,
			};
		}
		case "insertMany": {
			if (plan.rows.length === 0) {
				throw fail("KRF4005", { detail: [`table ${table.name}`, "expected at least one row", "received 0 rows"] });
			}
			const first = plan.rows[0] as Record<string, unknown>;
			const keys = Object.keys(first);
			const cols = keys.map((key) => quoteIdent(key)).join(", ");
			const rowPlaceholders: string[] = [];
			for (const row of plan.rows) {
				const placeholders = keys.map((key) => push(params, dialect, row[key]));
				rowPlaceholders.push(`(${placeholders.join(", ")})`);
			}
			return {
				sql: `INSERT INTO ${quoteIdent(table.name)} (${cols}) VALUES ${rowPlaceholders.join(", ")} RETURNING ${columnList(table)}`,
				params,
			};
		}
		case "update": {
			const keys = Object.keys(plan.set);
			if (keys.length === 0) {
				throw fail("KRF4006", { detail: [`table ${table.name}`, "no columns to set"] });
			}
			const sets = keys.map((key) => {
				const column = table.columns.find((candidate) => candidate.name === key);
				if (column === undefined || column.isId) {
					throw fail("KRF4005", { detail: [`column ${table.name}.${key}`, "expected a writable column", "received invalid column"] });
				}
				return `${quoteIdent(key)} = ${push(params, dialect, plan.set[key])}`;
			});
			if (plan.where === undefined || plan.where === null) {
				throw fail("KRF4001", { detail: [`table ${table.name}`, "update needs a where condition"] });
			}
			const sql = `UPDATE ${quoteIdent(table.name)} SET ${sets.join(", ")}${whereClause(plan.where, params, true, dialect)} RETURNING ${columnList(table)}`;
			return { sql, params };
		}
		case "delete": {
			if (plan.where === undefined || plan.where === null) {
				throw fail("KRF4001", { detail: [`table ${table.name}`, "delete needs a where condition"] });
			}
			const sql = `DELETE FROM ${quoteIdent(table.name)}${whereClause(plan.where, params, true, dialect)} RETURNING ${columnList(table)}`;
			return { sql, params };
		}
		case "count": {
			let sql = `SELECT COUNT(*) AS "count" FROM ${quoteIdent(table.name)}`;
			sql += whereClause(plan.where, params, false, dialect);
			return { sql, params };
		}
		case "sum":
		case "avg": {
			const column = table.columns.find((candidate) => candidate.name === plan.column);
			if (column === undefined || (column.kind !== "integer" && column.kind !== "real")) {
				throw fail("KRF4005", {
					detail: [
						`column ${table.name}.${plan.column}`,
						"expected a numeric column (integer or real)",
						column === undefined ? "received unknown column" : `received ${column.kind} column`,
					],
				});
			}
			const fn = plan.kind === "sum" ? "SUM" : "AVG";
			let sql = `SELECT ${fn}(${quoteIdent(column.name)}) AS "value" FROM ${quoteIdent(table.name)}`;
			sql += whereClause(plan.where, params, false, dialect);
			return { sql, params };
		}
	}
}

export function compileSqlite(plan: QueryPlan, model: SchemaModel): CompiledSql {
	return compilePlan(plan, model, "sqlite");
}

export function compilePostgres(plan: QueryPlan, model: SchemaModel): CompiledSql {
	return compilePlan(plan, model, "postgres");
}

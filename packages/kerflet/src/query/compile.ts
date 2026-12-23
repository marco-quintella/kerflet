import { placeholder, type Dialect } from "../driver.ts";
import { encodeValue } from "../codec/codecs.ts";
import { fail, formatValue } from "../errors.ts";
import type { ColumnModel, ColumnModelKind, SchemaModel, TableModel } from "../schema/model.ts";
import type {
	CompiledSql,
	Condition,
	GroupByAggregate,
	GroupByHaving,
	GroupByPlan,
	OrderTerm,
	QueryPlan,
} from "./plan.ts";

const HAVING_OPERATORS: Record<string, GroupByHaving["comparisons"][number]["operator"]> = {
	eq: "=",
	gt: ">",
	gte: ">=",
	lt: "<",
	lte: "<=",
};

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

function isPlainArgumentObject(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function validateGroupByColumns(table: TableModel, by: unknown): ColumnModel[] {
	if (!Array.isArray(by)) {
		throw fail("KRF4005", {
			detail: [
				`table ${table.name}`,
				"expected by to be an array of column names",
				`received ${formatValue(by)}`,
			],
			hint: "Pass by as a non-empty array of column names.",
		});
	}
	if (by.length === 0) {
		throw fail("KRF4005", {
			detail: [`table ${table.name}`, "groupBy needs at least one group key", "received []"],
			hint: 'Pass at least one column in by: ["column"].',
		});
	}
	const seen = new Set<string>();
	const columns: ColumnModel[] = [];
	for (const entry of by) {
		if (typeof entry !== "string") {
			throw fail("KRF4005", {
				detail: [
					`table ${table.name}`,
					"expected by entries to be column name strings",
					`received ${formatValue(entry)}`,
				],
				hint: "Use table column names in by.",
			});
		}
		const column = table.columns.find((candidate) => candidate.name === entry);
		if (column === undefined) {
			throw fail("KRF4005", {
				detail: [`column ${table.name}.${entry}`, "expected a column of the table", "received unknown column"],
				hint: "Group by columns of the table.",
			});
		}
		if (column.kind === "json") {
			throw fail("KRF4005", {
				detail: [
					`column ${table.name}.${entry}`,
					"expected a groupable column (json columns cannot be grouped)",
					"received json column",
				],
				hint: "Group by non-json columns.",
			});
		}
		if (seen.has(entry)) {
			throw fail("KRF4005", {
				detail: [`column ${table.name}.${entry}`, "expected distinct group key columns", "received duplicate column"],
				hint: "List each group key column once.",
			});
		}
		seen.add(entry);
		columns.push(column);
	}
	return columns;
}

function requireNumericColumn(table: TableModel, columnName: unknown, hint?: string): ColumnModel {
	if (typeof columnName !== "string") {
		throw fail("KRF4005", {
			detail: [
				`table ${table.name}`,
				"expected a numeric column name",
				`received ${formatValue(columnName)}`,
			],
			...(hint !== undefined ? { hint } : {}),
		});
	}
	const column = table.columns.find((candidate) => candidate.name === columnName);
	if (column === undefined || (column.kind !== "integer" && column.kind !== "real")) {
		throw fail("KRF4005", {
			detail: [
				`column ${table.name}.${columnName}`,
				"expected a numeric column (integer or real)",
				column === undefined ? "received unknown column" : `received ${column.kind} column`,
			],
			...(hint !== undefined ? { hint } : {}),
		});
	}
	return column;
}

function parseGroupByAggregates(
	table: TableModel,
	by: readonly string[],
	aggregates: unknown,
): GroupByAggregate[] {
	if (!isPlainArgumentObject(aggregates)) {
		throw fail("KRF4005", {
			detail: [
				`table ${table.name}`,
				"expected aggregates to be an object of named aggregates",
				`received ${formatValue(aggregates)}`,
			],
			hint: 'Pass aggregates such as { total: { count: true } }.',
		});
	}
	const entries = Object.entries(aggregates);
	if (entries.length === 0) {
		throw fail("KRF4005", {
			detail: [`table ${table.name}`, "groupBy needs at least one aggregate", "received empty aggregates"],
			hint: "Add at least one named aggregate.",
		});
	}
	const byKeys = new Set(by);
	const names = new Set<string>();
	const parsed: GroupByAggregate[] = [];
	for (const [name, spec] of entries) {
		if (name.length === 0) {
			throw fail("KRF4005", {
				detail: [`table ${table.name}`, "aggregate name cannot be empty", `received ${formatValue(name)}`],
				hint: "Give each aggregate a non-empty name.",
			});
		}
		if (byKeys.has(name)) {
			throw fail("KRF4005", {
				detail: [`table ${table.name}`, `aggregate ${name} collides with a group key`, `received group key ${name}`],
				hint: "Name each aggregate differently from the group key columns.",
			});
		}
		if (names.has(name)) {
			throw fail("KRF4005", {
				detail: [`table ${table.name}`, `aggregate ${name} repeats`, "received duplicate aggregate name"],
				hint: "Use a distinct name for each aggregate.",
			});
		}
		names.add(name);
		if (!isPlainArgumentObject(spec)) {
			throw fail("KRF4005", {
				detail: [
					`table ${table.name}`,
					`aggregate ${name}`,
					"expected { count: true }, { sum: column } or { avg: column }",
					`received ${formatValue(spec)}`,
				],
				hint: 'Use { count: true }, { sum: "column" } or { avg: "column" }.',
			});
		}
		const keys = Object.keys(spec);
		const key = keys[0];
		if (keys.length !== 1 || key === undefined) {
			throw fail("KRF4005", {
				detail: [
					`table ${table.name}`,
					`aggregate ${name}`,
					"expected exactly one of count, sum or avg",
					`received ${formatValue(spec)}`,
				],
				hint: 'Use exactly one of { count: true }, { sum: "column" } or { avg: "column" }.',
			});
		}
		if (key === "count") {
			if (spec.count !== true) {
				throw fail("KRF4005", {
					detail: [
						`table ${table.name}`,
						`aggregate ${name}`,
						"expected count to be true",
						`received ${formatValue(spec.count)}`,
					],
					hint: "Use { count: true } to count rows.",
				});
			}
			parsed.push({ name, kind: "count" });
			continue;
		}
		if (key === "sum" || key === "avg") {
			const hint = `Use { ${key}: "column" } with an integer or real column.`;
			const value = spec[key];
			if (typeof value !== "string") {
				throw fail("KRF4005", {
					detail: [
						`table ${table.name}`,
						`aggregate ${name}`,
						`expected ${key} to be a column name`,
						`received ${formatValue(value)}`,
					],
					hint,
				});
			}
			const column = requireNumericColumn(table, value, hint);
			parsed.push({ name, kind: key, column: column.name });
			continue;
		}
		throw fail("KRF4005", {
			detail: [
				`table ${table.name}`,
				`aggregate ${name}`,
				"expected one of count, sum or avg",
				`received ${formatValue(key)}`,
			],
			hint: 'Use { count: true }, { sum: "column" } or { avg: "column" }.',
		});
	}
	return parsed;
}

export function buildGroupByPlan(table: TableModel, args: unknown): GroupByPlan {
	if (!isPlainArgumentObject(args)) {
		throw fail("KRF4005", {
			detail: [`table ${table.name}`, "groupBy takes an argument object", `received ${formatValue(args)}`],
			hint: 'Call groupBy({ by: ["column"], aggregates: { total: { count: true } } }).',
		});
	}
	for (const [key, value] of Object.entries(args)) {
		if (value === undefined) continue;
		if (
			key !== "by" &&
			key !== "aggregates" &&
			key !== "where" &&
			key !== "having" &&
			key !== "orderBy" &&
			key !== "limit" &&
			key !== "offset"
		) {
			throw fail("KRF4005", {
				detail: [`table ${table.name}`, `groupBy does not accept ${key}`, `received ${formatValue(value)}`],
				hint: "groupBy accepts by, aggregates, where, having, orderBy, limit and offset.",
			});
		}
	}
	const columns = validateGroupByColumns(table, args.by);
	const by = columns.map((column) => column.name);
	const aggregates = parseGroupByAggregates(table, by, args.aggregates);
	const where = args.where === undefined ? undefined : buildCondition(table, args.where);
	const having =
		args.having === undefined ? undefined : parseGroupByHaving(table, by, aggregates, args.having);
	const orderBy =
		args.orderBy === undefined
			? undefined
			: parseGroupByOrderBy(table, by, aggregates, args.orderBy);
	const limit = args.limit as number | undefined;
	const offset = args.offset as number | undefined;
	validatePaging(limit, offset, orderBy?.length ?? 0, table.name);
	return {
		kind: "groupBy",
		table: table.name,
		by,
		aggregates,
		...(where !== undefined ? { where } : {}),
		...(having !== undefined ? { having } : {}),
		...(orderBy !== undefined ? { orderBy } : {}),
		...(limit !== undefined ? { limit } : {}),
		...(offset !== undefined ? { offset } : {}),
	};
}

function parseGroupByHaving(
	table: TableModel,
	by: readonly string[],
	aggregates: readonly GroupByAggregate[],
	having: unknown,
): GroupByHaving[] {
	if (!isPlainArgumentObject(having)) {
		throw fail("KRF4005", {
			detail: [
				`table ${table.name}`,
				"expected having to be an object by aggregate name",
				`received ${formatValue(having)}`,
			],
			hint: 'Pass having such as { rows: { gte: 2 }, total: { gt: 10 } }.',
		});
	}
	const entries = Object.entries(having);
	if (entries.length === 0) {
		throw fail("KRF4005", {
			detail: [`table ${table.name}`, "having needs at least one aggregate predicate", "received empty having"],
			hint: "Add a predicate for at least one aggregate name.",
		});
	}
	const bySet = new Set(by);
	const aggregateNames = new Set(aggregates.map((aggregate) => aggregate.name));
	const parsed: GroupByHaving[] = [];
	for (const [name, predicate] of entries) {
		if (bySet.has(name)) {
			throw fail("KRF4005", {
				detail: [
					`table ${table.name}`,
					`having ${name}`,
					"expected an aggregate name, received group key",
				],
				hint: "Use aggregate names in having; filter group keys with where.",
			});
		}
		if (!aggregateNames.has(name)) {
			throw fail("KRF4005", {
				detail: [
					`table ${table.name}`,
					`having ${name}`,
					"expected a defined aggregate name",
					"received unknown aggregate",
				],
				hint: "Reference aggregate names in having.",
			});
		}
		if (!isPlainArgumentObject(predicate)) {
			throw fail("KRF4005", {
				detail: [
					`table ${table.name}`,
					`having ${name}`,
					"expected a predicate object with eq, gt, gte, lt or lte",
					`received ${formatValue(predicate)}`,
				],
				hint: "Use numeric predicates such as { gte: 2 }.",
			});
		}
		const predicateEntries = Object.entries(predicate);
		if (predicateEntries.length === 0) {
			throw fail("KRF4005", {
				detail: [
					`table ${table.name}`,
					`having ${name}`,
					"expected at least one numeric predicate",
					"received empty predicate",
				],
				hint: "Use at least one of eq, gt, gte, lt or lte.",
			});
		}
		const comparisons: GroupByHaving["comparisons"][number][] = [];
		for (const [op, value] of predicateEntries) {
			const operator = HAVING_OPERATORS[op];
			if (operator === undefined) {
				throw fail("KRF4005", {
					detail: [
						`table ${table.name}`,
						`having ${name}`,
						"expected one of eq, gt, gte, lt or lte",
						`received ${formatValue(op)}`,
					],
					hint: "Use eq, gt, gte, lt or lte numeric predicates.",
				});
			}
			if (typeof value !== "number" || !Number.isFinite(value)) {
				throw fail("KRF4005", {
					detail: [
						`table ${table.name}`,
						`having ${name}.${op}`,
						"expected a finite numeric value",
						`received ${formatValue(value)}`,
					],
					hint: "Compare aggregates with numbers.",
				});
			}
			comparisons.push({ operator, value });
		}
		parsed.push({ aggregate: name, comparisons });
	}
	return parsed;
}

function parseGroupByOrderBy(
	table: TableModel,
	by: readonly string[],
	aggregates: readonly GroupByAggregate[],
	orderBy: unknown,
): OrderTerm[] {
	if (!Array.isArray(orderBy)) {
		throw fail("KRF4005", {
			detail: [
				`table ${table.name}`,
				"expected orderBy to be an array",
				`received ${formatValue(orderBy)}`,
			],
		});
	}
	const allowed = new Set<string>([...by, ...aggregates.map((aggregate) => aggregate.name)]);
	const terms: OrderTerm[] = [];
	for (const term of orderBy) {
		if (!isPlainArgumentObject(term)) {
			throw fail("KRF4005", {
				detail: [
					`table ${table.name}`,
					"expected orderBy items like { key: 'asc' }",
					`received ${formatValue(term)}`,
				],
			});
		}
		for (const [key, direction] of Object.entries(term)) {
			if (!allowed.has(key)) {
				throw fail("KRF4005", {
					detail: [
						`table ${table.name}`,
						`orderBy ${key}`,
						"expected a group key or aggregate name",
						"received unknown order key",
					],
				});
			}
			if (direction !== "asc" && direction !== "desc") {
				throw fail("KRF4005", {
					detail: [
						`table ${table.name}`,
						`orderBy ${key}`,
						"expected 'asc' or 'desc'",
						`received ${formatValue(direction)}`,
					],
				});
			}
			terms.push({ column: key, direction });
		}
	}
	return terms;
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
			const column = requireNumericColumn(table, plan.column);
			const fn = plan.kind === "sum" ? "SUM" : "AVG";
			let sql = `SELECT ${fn}(${quoteIdent(column.name)}) AS "value" FROM ${quoteIdent(table.name)}`;
			sql += whereClause(plan.where, params, false, dialect);
			return { sql, params };
		}
		case "groupBy": {
			const byColumns = validateGroupByColumns(table, plan.by);
			if (!Array.isArray(plan.aggregates) || plan.aggregates.length === 0) {
				throw fail("KRF4005", {
					detail: [`table ${table.name}`, "groupBy needs at least one aggregate", "received empty aggregates"],
					hint: "Add at least one named aggregate.",
				});
			}
			const planOrderBy = plan.orderBy ?? [];
			if (!Array.isArray(planOrderBy)) {
				throw fail("KRF4005", {
					detail: [`table ${table.name}`, "expected orderBy to be an array", `received ${formatValue(planOrderBy)}`],
				});
			}
			validatePaging(plan.limit, plan.offset, planOrderBy.length, table.name);
			const selectParts = byColumns.map((column) => quoteIdent(column.name));
			const names = new Set<string>();
			const aggregateExpressions = new Map<string, string>();
			const byNames = new Set(byColumns.map((column) => column.name));
			for (const rawAggregate of plan.aggregates as readonly unknown[]) {
				if (!isPlainArgumentObject(rawAggregate)) {
					throw fail("KRF4005", {
						detail: [
							`table ${table.name}`,
							"expected an aggregate { name, kind, column? }",
							`received ${formatValue(rawAggregate)}`,
						],
						hint: 'Use count, sum or avg aggregates with unique names.',
					});
				}
				const name = rawAggregate.name;
				const kind = rawAggregate.kind;
				if (typeof name !== "string" || name.length === 0) {
					throw fail("KRF4005", {
						detail: [`table ${table.name}`, "aggregate name must be a non-empty string", `received ${formatValue(name)}`],
						hint: "Give each aggregate a non-empty name.",
					});
				}
				if (names.has(name)) {
					throw fail("KRF4005", {
						detail: [`table ${table.name}`, `aggregate ${name} repeats`, "received duplicate aggregate name"],
						hint: "Use a distinct name for each aggregate.",
					});
				}
				if (byNames.has(name)) {
					throw fail("KRF4005", {
						detail: [`table ${table.name}`, `aggregate ${name} collides with a group key`, `received group key ${name}`],
						hint: "Name each aggregate differently from the group key columns.",
					});
				}
				names.add(name);
				if (kind === "count") {
					aggregateExpressions.set(name, "COUNT(*)");
					selectParts.push(`COUNT(*) AS ${quoteIdent(name)}`);
					continue;
				}
				if (kind === "sum" || kind === "avg") {
					const column = requireNumericColumn(
						table,
						rawAggregate.column,
						`Use an integer or real column in ${kind}.`,
					);
					const fn = kind === "sum" ? "SUM" : "AVG";
					const expression = `${fn}(${quoteIdent(column.name)})`;
					aggregateExpressions.set(name, expression);
					selectParts.push(`${expression} AS ${quoteIdent(name)}`);
					continue;
				}
				throw fail("KRF4005", {
					detail: [
						`table ${table.name}`,
						`aggregate ${name}`,
						"expected kind count, sum or avg",
						`received ${formatValue(kind)}`,
					],
					hint: "Use count, sum or avg aggregates.",
				});
			}
			let sql = `SELECT ${selectParts.join(", ")} FROM ${quoteIdent(table.name)}`;
			sql += whereClause(plan.where, params, false, dialect);
			sql += ` GROUP BY ${byColumns.map((column) => quoteIdent(column.name)).join(", ")}`;
			if (plan.having !== undefined) {
				if (!Array.isArray(plan.having)) {
					throw fail("KRF4005", {
						detail: [`table ${table.name}`, "expected having to be an array", `received ${formatValue(plan.having)}`],
					});
				}
				const havingParts: string[] = [];
				for (const rawHaving of plan.having as readonly unknown[]) {
					if (!isPlainArgumentObject(rawHaving)) {
						throw fail("KRF4005", {
							detail: [
								`table ${table.name}`,
								"expected a having entry { aggregate, comparisons }",
								`received ${formatValue(rawHaving)}`,
							],
						});
					}
					const aggregateName = rawHaving.aggregate;
					if (typeof aggregateName !== "string") {
						throw fail("KRF4005", {
							detail: [`table ${table.name}`, "having aggregate must be a string", `received ${formatValue(aggregateName)}`],
						});
					}
					const expression = aggregateExpressions.get(aggregateName);
					if (expression === undefined) {
						throw fail("KRF4005", {
							detail: [
								`table ${table.name}`,
								`having ${aggregateName}`,
								"expected a defined aggregate name",
								"received unknown aggregate",
							],
							hint: "Reference aggregate names in having.",
						});
					}
					const comparisons = rawHaving.comparisons;
					if (!Array.isArray(comparisons) || comparisons.length === 0) {
						throw fail("KRF4005", {
							detail: [`table ${table.name}`, `having ${aggregateName}`, "expected at least one comparison"],
						});
					}
					for (const comparison of comparisons as readonly unknown[]) {
						if (!isPlainArgumentObject(comparison)) {
							throw fail("KRF4005", {
								detail: [`table ${table.name}`, `having ${aggregateName}`, "expected a comparison object"],
							});
						}
						const operator = comparison.operator;
						if (
							operator !== "=" &&
							operator !== ">" &&
							operator !== ">=" &&
							operator !== "<" &&
							operator !== "<="
						) {
							throw fail("KRF4005", {
								detail: [
									`table ${table.name}`,
									`having ${aggregateName}`,
									"expected a supported comparison operator",
									`received ${formatValue(operator)}`,
								],
							});
						}
						const value = comparison.value;
						if (typeof value !== "number" || !Number.isFinite(value)) {
							throw fail("KRF4005", {
								detail: [
									`table ${table.name}`,
									`having ${aggregateName}`,
									"expected a finite numeric value",
									`received ${formatValue(value)}`,
								],
							});
						}
						havingParts.push(`${expression} ${operator} ${push(params, dialect, value)}`);
					}
				}
				if (havingParts.length > 0) sql += ` HAVING ${havingParts.join(" AND ")}`;
			}
			if (planOrderBy.length > 0) {
				const orderParts = planOrderBy.map((term: OrderTerm) => {
					if (
						!isPlainArgumentObject(term) ||
						typeof term.column !== "string" ||
						(!byNames.has(term.column) && !names.has(term.column))
					) {
						throw fail("KRF4005", {
							detail: [
								`table ${table.name}`,
								"expected orderBy to reference group keys or aggregate names",
								`received ${formatValue(term)}`,
							],
						});
					}
					if (term.direction !== "asc" && term.direction !== "desc") {
						throw fail("KRF4005", {
							detail: [
								`table ${table.name}`,
								`orderBy ${term.column}`,
								"expected 'asc' or 'desc'",
								`received ${formatValue(term.direction)}`,
							],
						});
					}
					return `${quoteIdent(term.column)} ${
						term.direction === "desc" ? "DESC NULLS FIRST" : "ASC NULLS LAST"
					}`;
				});
				sql += ` ORDER BY ${orderParts.join(", ")}`;
			}
			if (plan.limit !== undefined) {
				sql += ` LIMIT ${push(params, dialect, plan.limit)}`;
				if (plan.offset !== undefined) {
					sql += ` OFFSET ${push(params, dialect, plan.offset)}`;
				}
			}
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

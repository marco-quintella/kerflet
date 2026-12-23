import { encodeValue } from "../codec/codecs.ts";
import { parseRow, parseSelectedRow, prepareInsertRow, prepareUpdateData } from "../codec/row.ts";
import { beginSql, type Dialect, type Driver } from "../driver.ts";
import { fail, formatValue } from "../errors.ts";
import { openPostgresDriver } from "../postgres/driver.ts";
import {
	buildCondition,
	buildGroupByPlan,
	buildOrderBy,
	compilePlan,
	validatePaging,
} from "../query/compile.ts";
import type { AggregatePlan, Condition, CountPlan, InsertManyPlan, SelectPlan } from "../query/plan.ts";
import type { Schema } from "../schema/define.ts";
import type { ForeignKeyModel, SchemaModel, TableModel } from "../schema/model.ts";
import { openSqliteDriver } from "../sqlite/driver.ts";
import { OpQueue } from "./queue.ts";
import { makeRawSql, type RawExecutor } from "./raw.ts";
import { txStorage } from "./tx.ts";
import type { Client, QueryClient, RawQuery } from "./types.ts";

export interface ClientOptions<S extends Schema<any> = Schema<any>> {
	readonly schema: S;
	readonly database: string;
	readonly dialect?: Dialect;
}

interface OpMode {
	readonly direct: boolean;
	readonly txState?: { open: boolean };
}

interface Runtime {
	readonly model: SchemaModel;
	readonly driver: Driver;
	readonly dialect: Dialect;
	readonly queue: OpQueue;
	readonly owner: object;
	closed: boolean;
	savepoints: number;
}

type Run = <T>(mode: OpMode, fn: () => T | Promise<T>) => Promise<T>;

const MAX_INSERT_PARAMS = 900;
const MAX_RELATION_DEPTH = 2;

function makeRun(runtime: Runtime): Run {
	return <T>(mode: OpMode, fn: () => T | Promise<T>): Promise<T> => {
		if (runtime.closed) {
			return Promise.reject(fail("KRF4009", { detail: ["database is closed"] }));
		}
		if (!mode.direct) {
			if (txStorage.getStore()?.owner === runtime.owner) {
				return Promise.reject(
					fail("KRF4008", {
						detail: ["db called from inside a transaction callback", "call the query on tx instead"],
					}),
				);
			}
			return runtime.queue.run(async () => fn());
		}
		if (mode.txState !== undefined && !mode.txState.open) {
			return Promise.reject(
				fail("KRF4008", { detail: ["transaction handle used after the transaction ended"] }),
			);
		}
		return Promise.resolve().then(fn);
	};
}

async function withTransaction<T>(runtime: Runtime, fn: () => Promise<T> | T): Promise<T> {
	await runtime.driver.exec(beginSql(runtime.dialect));
	try {
		const result = await fn();
		await runtime.driver.exec("COMMIT");
		return result;
	} catch (error) {
		try {
			await runtime.driver.exec("ROLLBACK");
		} catch {
			// The original error is the useful one.
		}
		throw error;
	}
}

async function withSavepoint<T>(runtime: Runtime, name: string, fn: () => Promise<T> | T): Promise<T> {
	await runtime.driver.exec(`SAVEPOINT ${name}`);
	try {
		const result = await fn();
		await runtime.driver.exec(`RELEASE SAVEPOINT ${name}`);
		return result;
	} catch (error) {
		try {
			await runtime.driver.exec(`ROLLBACK TO SAVEPOINT ${name}`);
			await runtime.driver.exec(`RELEASE SAVEPOINT ${name}`);
		} catch {
			// The original error is the useful one.
		}
		throw error;
	}
}

function tableOf(model: SchemaModel, name: string): TableModel {
	const table = model.tables.get(name);
	if (table === undefined) {
		throw fail("KRF4005", { detail: [`table ${name}`, "expected a table in the schema", "received unknown table"] });
	}
	return table;
}

type ResolvedRelation =
	| { readonly direction: "forward"; readonly target: TableModel; readonly fk: ForeignKeyModel }
	| { readonly direction: "inverse"; readonly target: TableModel; readonly fk: ForeignKeyModel };

interface SelectRelationEntry {
	readonly name: string;
	readonly relation: ResolvedRelation;
	readonly full: boolean;
	readonly node?: SelectNode;
}

interface SelectNode {
	readonly table: TableModel;
	readonly columns: readonly string[];
	readonly relations: readonly SelectRelationEntry[];
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value) && !(value instanceof Date);
}

function relationOf(
	model: SchemaModel,
	source: TableModel,
	name: string,
): ResolvedRelation | undefined {
	const forward = source.foreignKeys.find((fk) => fk.relation === name);
	if (forward !== undefined) {
		return { direction: "forward", target: tableOf(model, forward.table), fk: forward };
	}
	for (const other of model.tables.values()) {
		const inverse = other.foreignKeys.find(
			(fk) => fk.table === source.name && fk.inverse === name,
		);
		if (inverse !== undefined) {
			return { direction: "inverse", target: other, fk: inverse };
		}
	}
	return undefined;
}

function parseSelectNode(
	model: SchemaModel,
	table: TableModel,
	value: unknown,
	depth: number,
): SelectNode {
	if (!isPlainRecord(value)) {
		throw fail("KRF4005", {
			detail: [
				`table ${table.name}`,
				"expected select to be an object of columns set to true",
				`received ${formatValue(value)}`,
			],
			hint: "Select columns with true: select: { id: true }.",
		});
	}
	const entries = Object.entries(value);
	if (entries.length === 0) {
		throw fail("KRF4005", {
			detail: [`table ${table.name}`, "select needs at least one column", "received empty select"],
			hint: "Select at least one column with true: select: { id: true }.",
		});
	}
	const selected = new Set<string>();
	const relations: SelectRelationEntry[] = [];
	for (const [key, entryValue] of entries) {
		const column = table.columns.find((candidate) => candidate.name === key);
		if (column !== undefined) {
			if (entryValue !== true) {
				throw fail("KRF4005", {
					detail: [
						`column ${table.name}.${key}`,
						"expected true",
						`received ${formatValue(entryValue)}`,
					],
					hint: "Set each selected column to true: select: { id: true }.",
				});
			}
			selected.add(key);
			continue;
		}
		const relation = relationOf(model, table, key);
		if (relation === undefined) {
			throw fail("KRF4005", {
				detail: [
					`column ${table.name}.${key}`,
					"expected a column or relation of the table",
					"received unknown column or relation",
				],
				hint: "Select columns or relations from the table schema.",
			});
		}
		if (depth >= MAX_RELATION_DEPTH) {
			throw fail("KRF4002", {
				detail: [
					`table ${table.name}`,
					`relation ${key}`,
					`loads up to ${MAX_RELATION_DEPTH} relation levels per query`,
				],
			});
		}
		if (entryValue === true) {
			relations.push({ name: key, relation, full: true });
			continue;
		}
		if (
			isPlainRecord(entryValue) &&
			Object.keys(entryValue).length === 1 &&
			Object.keys(entryValue)[0] === "select" &&
			isPlainRecord(entryValue.select)
		) {
			const nested = parseSelectNode(model, relation.target, entryValue.select, depth + 1);
			relations.push({ name: key, relation, full: false, node: nested });
			continue;
		}
		throw fail("KRF4005", {
			detail: [
				`table ${table.name}`,
				`relation ${key}`,
				"expected true or { select: { ... } }",
				`received ${formatValue(entryValue)}`,
			],
			hint: "Select a relation with true or select its columns with { select: { ... } }.",
		});
	}
	return {
		table,
		columns: table.columns
			.filter((column) => selected.has(column.name))
			.map((column) => column.name),
		relations,
	};
}

function selectFetchColumns(node: SelectNode): string[] {
	const fetched = new Set<string>(node.columns);
	for (const entry of node.relations) {
		if (entry.relation.direction === "forward") fetched.add(entry.relation.fk.column);
		else fetched.add("id");
	}
	return node.table.columns
		.filter((column) => fetched.has(column.name))
		.map((column) => column.name);
}

function nestedWithSpec(
	value: unknown,
	tableName: string,
	relName: string,
	depth: number,
): Record<string, unknown> | undefined {
	if (typeof value === "object" && value !== null && !Array.isArray(value)) {
		if (depth >= MAX_RELATION_DEPTH) {
			throw fail("KRF4002", {
				detail: [`table ${tableName}`, `relation ${relName}`, `loads up to ${MAX_RELATION_DEPTH} relation levels per query`],
			});
		}
		const record = value as Record<string, unknown>;
		const keys = Object.keys(record);
		if (
			keys.length !== 1 ||
			keys[0] !== "with" ||
			typeof record.with !== "object" ||
			record.with === null ||
			Array.isArray(record.with)
		) {
			throw fail("KRF4005", {
				detail: [`table ${tableName}`, `relation ${relName}`, "expected true or { with: { ... } }"],
			});
		}
		return record.with as Record<string, unknown>;
	}
	return undefined;
}

function buildTableApi(
	runtime: Runtime,
	table: TableModel,
	mode: OpMode,
	run: Run,
): Record<string, unknown> {
	const model = runtime.model;
	const dialect = runtime.dialect;
	const compile = (plan: SelectPlan | InsertManyPlan | Parameters<typeof compilePlan>[0]) =>
		compilePlan(plan, model, dialect);

	async function selectRawRows(plan: SelectPlan): Promise<Record<string, unknown>[]> {
		const compiled = compile(plan);
		return runtime.driver.all(compiled.sql, compiled.params);
	}

	async function attachForward(
		source: TableModel,
		rows: Record<string, unknown>[],
		fk: ForeignKeyModel,
		nestedSpec: Record<string, unknown> | undefined,
		depth: number,
	): Promise<void> {
		const target = tableOf(model, fk.table);
		const fkColumn = source.columns.find((column) => column.name === fk.column);
		if (fkColumn === undefined) return;
		const values = [
			...new Set(
				rows
					.map((row) => row[fk.column])
					.filter((value) => value !== null && value !== undefined),
			),
		];
		if (values.length === 0) {
			for (const row of rows) row[fk.relation] = null;
			return;
		}
		const encodedValues = values.map((value) => encodeValue(source, fkColumn, value, dialect));
		const compiled = compile({
			kind: "select",
			table: target.name,
			columns: target.columns.map((column) => column.name),
			where: { op: "in", column: "id", values: encodedValues, negate: false },
			orderBy: [{ column: "id", direction: "asc" }],
		});
		const rawTargets = await runtime.driver.all(compiled.sql, compiled.params);
		const targets = rawTargets.map((raw) => parseRow(target, raw, dialect));
		if (nestedSpec !== undefined) {
			await attachRelations(target, targets, nestedSpec, depth);
		}
		const byId = new Map<unknown, Record<string, unknown>>();
		for (const child of targets) byId.set(child.id, child);
		for (const row of rows) {
			const key = row[fk.column];
			row[fk.relation] =
				key === null || key === undefined ? null : (byId.get(key) ?? null);
		}
	}

	async function attachInverse(
		rows: Record<string, unknown>[],
		other: TableModel,
		fk: ForeignKeyModel,
		nestedSpec: Record<string, unknown> | undefined,
		depth: number,
	): Promise<void> {
		const fkColumn = other.columns.find((column) => column.name === fk.column);
		if (fkColumn === undefined) return;
		const parentIds = rows
			.map((row) => row.id)
			.filter((value) => value !== null && value !== undefined);
		if (parentIds.length === 0) {
			for (const row of rows) row[fk.inverse] = [];
			return;
		}
		const encodedIds = parentIds.map((value) => encodeValue(other, fkColumn, value, dialect));
		const condition: Condition = {
			op: "in",
			column: fk.column,
			values: encodedIds,
			negate: false,
		};
		const compiled = compile({
			kind: "select",
			table: other.name,
			columns: other.columns.map((column) => column.name),
			where: condition,
			orderBy: [{ column: "id", direction: "asc" }],
		});
		const rawChildren = await runtime.driver.all(compiled.sql, compiled.params);
		const children = rawChildren.map((raw) => parseRow(other, raw, dialect));
		if (nestedSpec !== undefined) {
			await attachRelations(other, children, nestedSpec, depth);
		}
		const groups = new Map<unknown, Record<string, unknown>[]>();
		for (const child of children) {
			const key = child[fk.column];
			const list = groups.get(key);
			if (list === undefined) groups.set(key, [child]);
			else list.push(child);
		}
		for (const row of rows) {
			row[fk.inverse] = groups.get(row.id) ?? [];
		}
	}

	async function attachRelations(
		targetTable: TableModel,
		rows: Record<string, unknown>[],
		withSpec: unknown,
		depth: number,
	): Promise<void> {
		if (withSpec === undefined) return;
		if (typeof withSpec !== "object" || withSpec === null || Array.isArray(withSpec)) {
			throw fail("KRF4005", {
				detail: [`table ${targetTable.name}`, "expected with to be an object", "received invalid with"],
			});
		}
		for (const [relName, value] of Object.entries(withSpec as Record<string, unknown>)) {
			if (value === undefined || value === false) continue;
			const nestedSpec = nestedWithSpec(value, targetTable.name, relName, depth);
			if (value !== true && nestedSpec === undefined) {
				throw fail("KRF4005", {
					detail: [`table ${targetTable.name}`, `relation ${relName}`, "expected true"],
				});
			}
			const relation = relationOf(model, targetTable, relName);
			if (relation === undefined) {
				throw fail("KRF4005", {
					detail: [`table ${targetTable.name}`, `relation ${relName}`, "expected a relation name"],
				});
			}
			if (relation.direction === "forward") {
				await attachForward(targetTable, rows, relation.fk, nestedSpec, depth + 1);
			} else {
				await attachInverse(rows, relation.target, relation.fk, nestedSpec, depth + 1);
			}
		}
	}

	async function loadSelectRelationRows(
		entry: SelectRelationEntry,
		condition: Condition,
	): Promise<{ rawRows: Record<string, unknown>[]; outputs: Record<string, unknown>[] }> {
		const target = entry.relation.target;
		if (entry.full) {
			const columns = target.columns.map((column) => column.name);
			const compiled = compile({
				kind: "select",
				table: target.name,
				columns,
				where: condition,
				orderBy: [{ column: "id", direction: "asc" }],
			});
			const rawRows = await runtime.driver.all(compiled.sql, compiled.params);
			const outputs = rawRows.map((raw) => parseSelectedRow(target, raw, columns, dialect));
			return { rawRows, outputs };
		}
		const node = entry.node;
		if (node === undefined) {
			throw fail("KRF4005", {
				detail: [`table ${target.name}`, `relation ${entry.name}`, "missing nested select"],
			});
		}
		const fetched = new Set(selectFetchColumns(node));
		if (entry.relation.direction === "forward") fetched.add("id");
		else fetched.add(entry.relation.fk.column);
		const columns = target.columns
			.filter((column) => fetched.has(column.name))
			.map((column) => column.name);
		const compiled = compile({
			kind: "select",
			table: target.name,
			columns,
			where: condition,
			orderBy: [{ column: "id", direction: "asc" }],
		});
		const rawRows = await runtime.driver.all(compiled.sql, compiled.params);
		const outputs = rawRows.map((raw) => parseSelectedRow(target, raw, node.columns, dialect));
		if (node.relations.length > 0) await attachSelectNode(node, rawRows, outputs);
		return { rawRows, outputs };
	}

	async function attachSelectNode(
		node: SelectNode,
		rawRows: Record<string, unknown>[],
		outputs: Record<string, unknown>[],
	): Promise<void> {
		if (rawRows.length === 0) return;
		for (const entry of node.relations) {
			if (entry.relation.direction === "forward") {
				const sourceColumn = node.table.columns.find(
					(column) => column.name === entry.relation.fk.column,
				);
				if (sourceColumn === undefined) continue;
				const ids = [
					...new Set(
						rawRows
							.map((raw) => raw[entry.relation.fk.column])
							.filter((value) => value !== null && value !== undefined),
					),
				];
				if (ids.length === 0) {
					for (const output of outputs) output[entry.name] = null;
					continue;
				}
				const encoded = ids.map((value) =>
					encodeValue(node.table, sourceColumn, value, dialect),
				);
				const loaded = await loadSelectRelationRows(entry, {
					op: "in",
					column: "id",
					values: encoded,
					negate: false,
				});
				const byId = new Map<unknown, Record<string, unknown>>();
				for (let index = 0; index < loaded.rawRows.length; index += 1) {
					byId.set(loaded.rawRows[index]!.id, loaded.outputs[index]!);
				}
				for (let index = 0; index < rawRows.length; index += 1) {
					const key = rawRows[index]![entry.relation.fk.column];
					outputs[index]![entry.name] =
						key === null || key === undefined ? null : (byId.get(key) ?? null);
				}
				continue;
			}
			const target = entry.relation.target;
			const fkColumn = target.columns.find(
				(column) => column.name === entry.relation.fk.column,
			);
			if (fkColumn === undefined) continue;
			const parentIds = [
				...new Set(
					rawRows
						.map((raw) => raw.id)
						.filter((value) => value !== null && value !== undefined),
				),
			];
			if (parentIds.length === 0) {
				for (const output of outputs) output[entry.name] = [];
				continue;
			}
			const encoded = parentIds.map((value) => encodeValue(target, fkColumn, value, dialect));
			const loaded = await loadSelectRelationRows(entry, {
				op: "in",
				column: entry.relation.fk.column,
				values: encoded,
				negate: false,
			});
			const groups = new Map<unknown, Record<string, unknown>[]>();
			for (let index = 0; index < loaded.rawRows.length; index += 1) {
				const key = loaded.rawRows[index]![entry.relation.fk.column];
				const list = groups.get(key);
				if (list === undefined) groups.set(key, [loaded.outputs[index]!]);
				else list.push(loaded.outputs[index]!);
			}
			for (let index = 0; index < rawRows.length; index += 1) {
				outputs[index]![entry.name] = groups.get(rawRows[index]!.id) ?? [];
			}
		}
	}

	function parseSelectSpec(args: Record<string, unknown>): SelectNode | undefined {
		if (args.select === undefined) return undefined;
		if (args.with !== undefined) {
			throw fail("KRF4005", {
				detail: [`table ${table.name}`, "select cannot be combined with with", "received select and with"],
				hint: "Use select or with, not both.",
			});
		}
		return parseSelectNode(model, table, args.select, 0);
	}

	function selectPlanArgs(
		args: Record<string, unknown>,
		allowPaging: boolean,
	): { plan: SelectPlan; selectNode: SelectNode | undefined } {
		const where =
			args.where === undefined ? undefined : buildCondition(table, args.where);
		const orderBy = buildOrderBy(table, args.orderBy ?? []);
		const limit = args.limit as number | undefined;
		const offset = args.offset as number | undefined;
		if (allowPaging) validatePaging(limit, offset, orderBy.length, table.name);
		const selectNode = parseSelectSpec(args);
		const columns =
			selectNode === undefined
				? table.columns.map((column) => column.name)
				: selectFetchColumns(selectNode);
		return {
			plan: {
				kind: "select",
				table: table.name,
				columns,
				...(where !== undefined ? { where } : {}),
				orderBy,
				...(limit !== undefined ? { limit } : {}),
				...(offset !== undefined ? { offset } : {}),
			},
			selectNode,
		};
	}

	async function aggregate(kind: "sum" | "avg", args: Record<string, unknown>): Promise<number | null> {
		return run(mode, async () => {
			if (args === null || typeof args !== "object" || Array.isArray(args)) {
				throw fail("KRF4001", { detail: [`table ${table.name}`, `${kind} takes an argument object`] });
			}
			const where = args.where === undefined ? undefined : buildCondition(table, args.where);
			const plan: AggregatePlan = {
				kind,
				table: table.name,
				column: args.column as string,
				...(where !== undefined ? { where } : {}),
			};
			const compiled = compile(plan);
			const row = await runtime.driver.get(compiled.sql, compiled.params);
			const value = row?.value;
			return value === null || value === undefined ? null : Number(value);
		});
	}

	async function insertRows(rows: Record<string, unknown>[]): Promise<Record<string, unknown>[]> {
		if (rows.length === 0) return [];
		const perChunk = Math.max(1, Math.floor(MAX_INSERT_PARAMS / table.columns.length));
		const output: Record<string, unknown>[] = [];
		for (let start = 0; start < rows.length; start += perChunk) {
			const chunk = rows.slice(start, start + perChunk);
			const plan: InsertManyPlan = { kind: "insertMany", table: table.name, rows: chunk };
			const compiled = compile(plan);
			const returned = await runtime.driver.all(compiled.sql, compiled.params);
			output.push(...returned.map((raw) => parseRow(table, raw, dialect)));
		}
		return output;
	}

	return {
		async findMany(args: Record<string, unknown> = {}): Promise<unknown[]> {
			return run(mode, async () => {
				const { plan, selectNode } = selectPlanArgs(args, true);
				const rawRows = await selectRawRows(plan);
				const visibleColumns =
					selectNode === undefined ? plan.columns : selectNode.columns;
				const rows = rawRows.map((raw) =>
					parseSelectedRow(table, raw, visibleColumns, dialect),
				);
				if (selectNode !== undefined) {
					await attachSelectNode(selectNode, rawRows, rows);
				} else {
					await attachRelations(table, rows, args.with, 1);
				}
				return rows;
			});
		},
		async findOne(args: Record<string, unknown>): Promise<unknown> {
			return run(mode, async () => {
				if (args === null || typeof args !== "object") {
					throw fail("KRF4001", { detail: [`table ${table.name}`, "findOne needs a where object"] });
				}
				const where = buildCondition(table, args.where);
				const orderBy =
					args.orderBy === undefined
						? [{ column: "id", direction: "asc" as const }]
						: buildOrderBy(table, args.orderBy);
				const selectNode = parseSelectSpec(args);
				const plan: SelectPlan = {
					kind: "select",
					table: table.name,
					columns:
						selectNode === undefined
							? table.columns.map((column) => column.name)
							: selectFetchColumns(selectNode),
					where,
					orderBy,
					limit: 1,
				};
				const rawRows = await selectRawRows(plan);
				const visibleColumns =
					selectNode === undefined ? plan.columns : selectNode.columns;
				const rows = rawRows.map((raw) =>
					parseSelectedRow(table, raw, visibleColumns, dialect),
				);
				if (selectNode !== undefined) {
					await attachSelectNode(selectNode, rawRows, rows);
				} else {
					await attachRelations(table, rows, args.with, 1);
				}
				return rows[0] ?? null;
			});
		},
		async insert(values: Record<string, unknown>): Promise<unknown> {
			return run(mode, async () => {
				if (values === null || typeof values !== "object" || Array.isArray(values)) {
					throw fail("KRF4005", { detail: [`table ${table.name}`, "expected an object of values", "received invalid values"] });
				}
				const prepared = prepareInsertRow(table, values, dialect);
				const compiled = compile({ kind: "insert", table: table.name, values: prepared });
				const returned = await runtime.driver.all(compiled.sql, compiled.params);
				const raw = returned[0];
				if (raw === undefined) {
					throw fail("KRF4009", { detail: [`table ${table.name}`, "insert returned no row"] });
				}
				return parseRow(table, raw, dialect);
			});
		},
		async insertMany(values: unknown): Promise<unknown[]> {
			return run(mode, async () => {
				if (!Array.isArray(values)) {
					throw fail("KRF4005", { detail: [`table ${table.name}`, "expected an array of rows", "received invalid values"] });
				}
				const prepared = values.map((value) =>
					prepareInsertRow(table, value as Record<string, unknown>, dialect),
				);
				if (prepared.length === 0) return [];
				if (mode.direct) return insertRows(prepared);
				return withTransaction(runtime, () => insertRows(prepared));
			});
		},
		async update(args: Record<string, unknown>): Promise<unknown[]> {
			return run(mode, async () => {
				if (args === null || typeof args !== "object") {
					throw fail("KRF4006", { detail: [`table ${table.name}`, "no columns to set"] });
				}
				const set = prepareUpdateData(table, (args.data ?? {}) as Record<string, unknown>, dialect);
				const where = buildCondition(table, args.where);
				const compiled = compile({ kind: "update", table: table.name, set, where });
				const returned = await runtime.driver.all(compiled.sql, compiled.params);
				return returned.map((raw) => parseRow(table, raw, dialect));
			});
		},
		async delete(args: Record<string, unknown>): Promise<unknown[]> {
			return run(mode, async () => {
				if (args === null || typeof args !== "object") {
					throw fail("KRF4001", { detail: [`table ${table.name}`, "delete needs a where object"] });
				}
				const where = buildCondition(table, args.where);
				const compiled = compile({ kind: "delete", table: table.name, where });
				const returned = await runtime.driver.all(compiled.sql, compiled.params);
				return returned.map((raw) => parseRow(table, raw, dialect));
			});
		},
		async count(args: Record<string, unknown> = {}): Promise<number> {
			return run(mode, async () => {
				if (args === null || typeof args !== "object" || Array.isArray(args)) {
					throw fail("KRF4001", { detail: [`table ${table.name}`, "count takes an argument object"] });
				}
				const where = args.where === undefined ? undefined : buildCondition(table, args.where);
				const plan: CountPlan = {
					kind: "count",
					table: table.name,
					...(where !== undefined ? { where } : {}),
				};
				const compiled = compile(plan);
				const row = await runtime.driver.get(compiled.sql, compiled.params);
				return Number(row?.count ?? 0);
			});
		},
		async sum(args: Record<string, unknown>): Promise<number | null> {
			return aggregate("sum", args);
		},
		async avg(args: Record<string, unknown>): Promise<number | null> {
			return aggregate("avg", args);
		},
		async groupBy(args: Record<string, unknown>): Promise<unknown[]> {
			return run(mode, async () => {
				const plan = buildGroupByPlan(table, args);
				const compiled = compile(plan);
				const rawRows = await runtime.driver.all(compiled.sql, compiled.params);
				return rawRows.map((raw) => {
					const row = parseSelectedRow(table, raw, plan.by, dialect);
					for (const aggregate of plan.aggregates) {
						const value = raw[aggregate.name];
						row[aggregate.name] =
							value === null || value === undefined ? null : Number(value);
					}
					return row;
				});
			});
		},
	};
}

function makeRaw(
	runtime: Runtime,
	mode: OpMode,
	run: Run,
): (strings: TemplateStringsArray, ...values: unknown[]) => RawQuery {
	const exec: RawExecutor = (kind, sql, params) =>
		run(mode, async () => {
			if (kind === "all") return runtime.driver.all(sql, params);
			if (kind === "get") return runtime.driver.get(sql, params);
			const result = await runtime.driver.run(sql, params);
			return { changes: result.changes };
		});
	return makeRawSql(exec, runtime.dialect);
}

function makeQueryClient<S extends Schema<any>>(
	runtime: Runtime,
	mode: OpMode,
	run: Run,
): QueryClient<S> {
	const client: Record<string, unknown> = {};
	for (const [name, table] of runtime.model.tables) {
		client[name] = buildTableApi(runtime, table, mode, run);
	}
	client.sql = makeRaw(runtime, mode, run);
	if (mode.txState !== undefined) {
		client.transaction = makeNestedTransaction<S>(runtime, mode, run);
	}
	return client as unknown as QueryClient<S>;
}

function makeNestedTransaction<S extends Schema<any>>(
	runtime: Runtime,
	mode: OpMode,
	run: Run,
): <R>(fn: (tx: QueryClient<S>) => Promise<R>) => Promise<R> {
	return async <R>(fn: (tx: QueryClient<S>) => Promise<R>): Promise<R> => {
		if (runtime.closed) {
			throw fail("KRF4009", { detail: ["database is closed"] });
		}
		if (mode.txState === undefined || !mode.txState.open) {
			throw fail("KRF4008", {
				detail: ["transaction handle used after the transaction ended"],
			});
		}
		runtime.savepoints += 1;
		const name = `kerflet_sp_${runtime.savepoints}`;
		return withSavepoint(runtime, name, () =>
			txStorage.run({ owner: runtime.owner }, async () => {
				const txState = { open: true };
				try {
					const txClient = makeQueryClient<S>(runtime, { direct: true, txState }, run);
					return await fn(txClient);
				} finally {
					txState.open = false;
				}
			}),
		);
	};
}

export function createClientWithDriver<S extends Schema<any>>(
	options: ClientOptions<S>,
	driver: Driver,
): Client<S> {
	const model = options.schema?.model;
	if (model === undefined || !(model.tables instanceof Map)) {
		void Promise.resolve(driver.close()).catch(() => undefined);
		throw fail("KRF5004", { detail: ["schema option must come from defineSchema(...)"] });
	}
	const runtime: Runtime = {
		model,
		driver,
		dialect: driver.dialect,
		queue: new OpQueue(),
		owner: {},
		closed: false,
		savepoints: 0,
	};
	const run = makeRun(runtime);
	const queuedMode: OpMode = { direct: false };
	const client = makeQueryClient<S>(runtime, queuedMode, run) as Client<S> & Record<string, unknown>;

	client.transaction = async <R>(fn: (tx: QueryClient<S>) => Promise<R>): Promise<R> => {
		if (txStorage.getStore()?.owner === runtime.owner) {
			throw fail("KRF4003", { detail: ["a transaction callback started another transaction"] });
		}
		if (runtime.closed) {
			throw fail("KRF4009", { detail: ["database is closed"] });
		}
		return runtime.queue.run(async () => {
			const txState = { open: true };
			try {
				return await withTransaction(runtime, () =>
					txStorage.run({ owner: runtime.owner }, () => {
						const txClient = makeQueryClient<S>(runtime, { direct: true, txState }, run);
						return fn(txClient);
					}),
				);
			} finally {
				txState.open = false;
			}
		});
	};

	client.close = async (): Promise<void> => {
		await runtime.queue.run(async () => {
			if (runtime.closed) return;
			runtime.closed = true;
			await runtime.driver.close();
		});
	};

	return client;
}

export function createClient<S extends Schema<any>>(options: ClientOptions<S>): Client<S> {
	const dialect = options.dialect ?? "sqlite";
	const driver = dialect === "postgres" ? openPostgresDriver(options.database) : openSqliteDriver(options.database);
	return createClientWithDriver(options, driver);
}

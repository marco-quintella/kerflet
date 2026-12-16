import { encodeValue } from "../codec/codecs.ts";
import { parseRow, prepareInsertRow, prepareUpdateData } from "../codec/row.ts";
import { fail } from "../errors.ts";
import { buildCondition, buildOrderBy, compileSqlite, validatePaging } from "../query/compile.ts";
import type { Condition, InsertManyPlan, SelectPlan } from "../query/plan.ts";
import type { Schema } from "../schema/define.ts";
import type { ForeignKeyModel, SchemaModel, TableModel } from "../schema/model.ts";
import { openSqliteDriver, type Driver } from "../sqlite/driver.ts";
import { OpQueue } from "./queue.ts";
import { makeRawSql, type RawExecutor } from "./raw.ts";
import { txStorage } from "./tx.ts";
import type { Client, QueryClient, RawQuery } from "./types.ts";

export interface ClientOptions<S extends Schema<any> = Schema<any>> {
	readonly schema: S;
	readonly database: string;
}

interface OpMode {
	readonly direct: boolean;
	readonly txState?: { open: boolean };
}

interface Runtime {
	readonly model: SchemaModel;
	readonly driver: Driver;
	readonly queue: OpQueue;
	readonly owner: object;
	closed: boolean;
}

type Run = <T>(mode: OpMode, fn: () => T) => Promise<T>;

const MAX_INSERT_PARAMS = 900;

function makeRun(runtime: Runtime): Run {
	return <T>(mode: OpMode, fn: () => T): Promise<T> => {
		if (runtime.closed) {
			return Promise.reject(fail("MTS4009", { detail: ["database is closed"] }));
		}
		if (!mode.direct) {
			if (txStorage.getStore()?.owner === runtime.owner) {
				return Promise.reject(
					fail("MTS4008", {
						detail: ["db called from inside a transaction callback", "call the query on tx instead"],
					}),
				);
			}
			return runtime.queue.run(async () => fn());
		}
		if (mode.txState !== undefined && !mode.txState.open) {
			return Promise.reject(
				fail("MTS4008", { detail: ["transaction handle used after the transaction ended"] }),
			);
		}
		return Promise.resolve().then(fn);
	};
}

async function withTransaction<T>(runtime: Runtime, fn: () => Promise<T> | T): Promise<T> {
	runtime.driver.exec("BEGIN IMMEDIATE");
	try {
		const result = await fn();
		runtime.driver.exec("COMMIT");
		return result;
	} catch (error) {
		try {
			runtime.driver.exec("ROLLBACK");
		} catch {
			// The original error is the useful one.
		}
		throw error;
	}
}

function tableOf(model: SchemaModel, name: string): TableModel {
	const table = model.tables.get(name);
	if (table === undefined) {
		throw fail("MTS4005", { detail: [`table ${name}`, "expected a table in the schema", "received unknown table"] });
	}
	return table;
}

function relationValueIsInvalid(value: unknown, tableName: string, relName: string): never {
	if (typeof value === "object" && value !== null) {
		throw fail("MTS4002", {
			detail: [`table ${tableName}`, `relation ${relName}`, "v0.1 loads one relation level per query"],
		});
	}
	throw fail("MTS4005", {
		detail: [`table ${tableName}`, `relation ${relName}`, "expected true"],
	});
}

function buildTableApi(
	runtime: Runtime,
	table: TableModel,
	mode: OpMode,
	run: Run,
): Record<string, unknown> {
	const model = runtime.model;

	function selectRows(plan: SelectPlan): Record<string, unknown>[] {
		const compiled = compileSqlite(plan, model);
		return runtime.driver
			.all(compiled.sql, compiled.params)
			.map((raw) => parseRow(table, raw));
	}

	function attachForward(rows: Record<string, unknown>[], fk: ForeignKeyModel): void {
		const target = tableOf(model, fk.table);
		const fkColumn = table.columns.find((column) => column.name === fk.column);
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
		const encodedValues = values.map((value) => encodeValue(table, fkColumn, value));
		const compiled = compileSqlite(
			{
				kind: "select",
				table: target.name,
				columns: target.columns.map((column) => column.name),
				where: { op: "in", column: "id", values: encodedValues, negate: false },
				orderBy: [{ column: "id", direction: "asc" }],
			},
			model,
		);
		const targets = runtime.driver
			.all(compiled.sql, compiled.params)
			.map((raw) => parseRow(target, raw));
		const byId = new Map<unknown, Record<string, unknown>>();
		for (const child of targets) byId.set(child.id, child);
		for (const row of rows) {
			const key = row[fk.column];
			row[fk.relation] =
				key === null || key === undefined ? null : (byId.get(key) ?? null);
		}
	}

	function attachInverse(
		rows: Record<string, unknown>[],
		other: TableModel,
		fk: ForeignKeyModel,
	): void {
		const fkColumn = other.columns.find((column) => column.name === fk.column);
		if (fkColumn === undefined) return;
		const parentIds = rows
			.map((row) => row.id)
			.filter((value) => value !== null && value !== undefined);
		if (parentIds.length === 0) {
			for (const row of rows) row[fk.inverse] = [];
			return;
		}
		const encodedIds = parentIds.map((value) => encodeValue(other, fkColumn, value));
		const condition: Condition = {
			op: "in",
			column: fk.column,
			values: encodedIds,
			negate: false,
		};
		const compiled = compileSqlite(
			{
				kind: "select",
				table: other.name,
				columns: other.columns.map((column) => column.name),
				where: condition,
				orderBy: [{ column: "id", direction: "asc" }],
			},
			model,
		);
		const children = runtime.driver
			.all(compiled.sql, compiled.params)
			.map((raw) => parseRow(other, raw));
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

	function attachRelations(
		rows: Record<string, unknown>[],
		withSpec: unknown,
	): void {
		if (withSpec === undefined) return;
		if (typeof withSpec !== "object" || withSpec === null || Array.isArray(withSpec)) {
			throw fail("MTS4005", {
				detail: [`table ${table.name}`, "expected with to be an object", "received invalid with"],
			});
		}
		for (const [relName, value] of Object.entries(withSpec as Record<string, unknown>)) {
			if (value === undefined || value === false) continue;
			if (value !== true) relationValueIsInvalid(value, table.name, relName);
			const forward = table.foreignKeys.find((candidate) => candidate.relation === relName);
			if (forward !== undefined) {
				attachForward(rows, forward);
				continue;
			}
			const inverseMatch = [...model.tables.values()]
				.flatMap((other) =>
					other.foreignKeys
						.filter((fk) => fk.table === table.name && fk.inverse === relName)
						.map((fk) => ({ other, fk })),
				)[0];
			if (inverseMatch === undefined) {
				throw fail("MTS4005", {
					detail: [`table ${table.name}`, `relation ${relName}`, "expected a relation name"],
				});
			}
			attachInverse(rows, inverseMatch.other, inverseMatch.fk);
		}
	}

	function selectPlanArgs(args: Record<string, unknown>, allowPaging: boolean): SelectPlan {
		const where =
			args.where === undefined ? undefined : buildCondition(table, args.where);
		const orderBy = buildOrderBy(table, args.orderBy ?? []);
		const limit = args.limit as number | undefined;
		const offset = args.offset as number | undefined;
		if (allowPaging) validatePaging(limit, offset, orderBy.length, table.name);
		return {
			kind: "select",
			table: table.name,
			columns: table.columns.map((column) => column.name),
			...(where !== undefined ? { where } : {}),
			orderBy,
			...(limit !== undefined ? { limit } : {}),
			...(offset !== undefined ? { offset } : {}),
		};
	}

	function insertRows(rows: Record<string, unknown>[]): Record<string, unknown>[] {
		if (rows.length === 0) return [];
		const perChunk = Math.max(1, Math.floor(MAX_INSERT_PARAMS / table.columns.length));
		const output: Record<string, unknown>[] = [];
		for (let start = 0; start < rows.length; start += perChunk) {
			const chunk = rows.slice(start, start + perChunk);
			const plan: InsertManyPlan = { kind: "insertMany", table: table.name, rows: chunk };
			const compiled = compileSqlite(plan, model);
			const returned = runtime.driver
				.all(compiled.sql, compiled.params)
				.map((raw) => parseRow(table, raw));
			output.push(...returned);
		}
		return output;
	}

	return {
		async findMany(args: Record<string, unknown> = {}): Promise<unknown[]> {
			return run(mode, () => {
				const plan = selectPlanArgs(args, true);
				const rows = selectRows(plan);
				attachRelations(rows, args.with);
				return rows;
			});
		},
		async findOne(args: Record<string, unknown>): Promise<unknown> {
			return run(mode, () => {
				if (args === null || typeof args !== "object") {
					throw fail("MTS4001", { detail: [`table ${table.name}`, "findOne needs a where object"] });
				}
				const where = buildCondition(table, args.where);
				const orderBy =
					args.orderBy === undefined
						? [{ column: "id", direction: "asc" as const }]
						: buildOrderBy(table, args.orderBy);
				const plan: SelectPlan = {
					kind: "select",
					table: table.name,
					columns: table.columns.map((column) => column.name),
					where,
					orderBy,
					limit: 1,
				};
				const rows = selectRows(plan);
				attachRelations(rows, args.with);
				return rows[0] ?? null;
			});
		},
		async insert(values: Record<string, unknown>): Promise<unknown> {
			return run(mode, () => {
				if (values === null || typeof values !== "object" || Array.isArray(values)) {
					throw fail("MTS4005", { detail: [`table ${table.name}`, "expected an object of values", "received invalid values"] });
				}
				const prepared = prepareInsertRow(table, values);
				const compiled = compileSqlite({ kind: "insert", table: table.name, values: prepared }, model);
				const raw = runtime.driver.all(compiled.sql, compiled.params)[0];
				if (raw === undefined) {
					throw fail("MTS4009", { detail: [`table ${table.name}`, "insert returned no row"] });
				}
				return parseRow(table, raw);
			});
		},
		async insertMany(values: unknown): Promise<unknown[]> {
			return run(mode, async () => {
				if (!Array.isArray(values)) {
					throw fail("MTS4005", { detail: [`table ${table.name}`, "expected an array of rows", "received invalid values"] });
				}
				const prepared = values.map((value) =>
					prepareInsertRow(table, value as Record<string, unknown>),
				);
				if (prepared.length === 0) return [];
				if (mode.direct) return insertRows(prepared);
				return withTransaction(runtime, () => insertRows(prepared));
			});
		},
		async update(args: Record<string, unknown>): Promise<unknown[]> {
			return run(mode, () => {
				if (args === null || typeof args !== "object") {
					throw fail("MTS4006", { detail: [`table ${table.name}`, "no columns to set"] });
				}
				const set = prepareUpdateData(table, (args.data ?? {}) as Record<string, unknown>);
				const where = buildCondition(table, args.where);
				const compiled = compileSqlite(
					{ kind: "update", table: table.name, set, where },
					model,
				);
				return runtime.driver
					.all(compiled.sql, compiled.params)
					.map((raw) => parseRow(table, raw));
			});
		},
		async delete(args: Record<string, unknown>): Promise<unknown[]> {
			return run(mode, () => {
				if (args === null || typeof args !== "object") {
					throw fail("MTS4001", { detail: [`table ${table.name}`, "delete needs a where object"] });
				}
				const where = buildCondition(table, args.where);
				const compiled = compileSqlite({ kind: "delete", table: table.name, where }, model);
				return runtime.driver
					.all(compiled.sql, compiled.params)
					.map((raw) => parseRow(table, raw));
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
		run(mode, () => {
			if (kind === "all") return runtime.driver.all(sql, params);
			if (kind === "get") return runtime.driver.get(sql, params);
			const result = runtime.driver.run(sql, params);
			return { changes: result.changes };
		});
	return makeRawSql(exec);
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
	return client as unknown as QueryClient<S>;
}

export function createClientWithDriver<S extends Schema<any>>(
	options: ClientOptions<S>,
	driver: Driver,
): Client<S> {
	const model = options.schema?.model;
	if (model === undefined || !(model.tables instanceof Map)) {
		driver.close();
		throw fail("MTS5004", { detail: ["schema option must come from defineSchema(...)"] });
	}
	const runtime: Runtime = {
		model,
		driver,
		queue: new OpQueue(),
		owner: {},
		closed: false,
	};
	const run = makeRun(runtime);
	const queuedMode: OpMode = { direct: false };
	const client = makeQueryClient<S>(runtime, queuedMode, run) as Client<S> & Record<string, unknown>;

	client.transaction = async <R>(fn: (tx: QueryClient<S>) => Promise<R>): Promise<R> => {
		if (txStorage.getStore()?.owner === runtime.owner) {
			throw fail("MTS4003", { detail: ["a transaction callback started another transaction"] });
		}
		if (runtime.closed) {
			throw fail("MTS4009", { detail: ["database is closed"] });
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
			runtime.driver.close();
		});
	};

	return client;
}

export function createClient<S extends Schema<any>>(options: ClientOptions<S>): Client<S> {
	const driver = openSqliteDriver(options.database);
	return createClientWithDriver(options, driver);
}

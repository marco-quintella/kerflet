import type { Driver } from "../driver.ts";
import { quoteIdent } from "../query/compile.ts";
import { deriveRelationName } from "../schema/parse.ts";
import {
	declaredTypeOf,
	type ColumnModel,
	type ColumnModelKind,
	type ForeignKeyModel,
	type IndexModel,
	type OnDelete,
	type SchemaModel,
	type TableModel,
} from "../schema/model.ts";

function mapOnDelete(raw: unknown): OnDelete {
	const value = String(raw).toUpperCase();
	if (value === "CASCADE") return "cascade";
	if (value === "SET NULL") return "set null";
	return "restrict";
}

function kindFromPostgresType(dataType: string, udtName: string): ColumnModelKind {
	const type = dataType.toLowerCase();
	const udt = udtName.toLowerCase();
	if (type === "text") return "text";
	if (type === "character varying" || udt === "varchar") return "enum";
	if (type === "uuid" || udt === "uuid") return "uuid";
	if (type === "jsonb" || type === "json" || udt === "jsonb" || udt === "json") return "json";
	if (type === "boolean" || udt === "bool") return "boolean";
	if (type.startsWith("timestamp")) return "timestamp";
	if (["bigint", "integer", "smallint"].includes(type) || ["int8", "int4", "int2"].includes(udt)) {
		return "integer";
	}
	if (type === "double precision" || type === "real" || type === "numeric") return "real";
	return "unknown";
}

async function listTables(driver: Driver): Promise<string[]> {
	const rows = await driver.all(
		"SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE' AND table_name <> '_kerflet_migrations' ORDER BY table_name",
		[],
	);
	return rows.map((row) => String(row.table_name)).sort();
}

async function introspectTable(driver: Driver, tableName: string): Promise<TableModel> {
	const info = await driver.all(
		"SELECT column_name, data_type, udt_name, is_nullable, column_default FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = $1 ORDER BY ordinal_position",
		[tableName],
	);
	const columns: ColumnModel[] = [];
	const byName = new Map<string, ColumnModel>();
	for (const row of info) {
		const name = String(row.column_name);
		const kind = kindFromPostgresType(String(row.data_type ?? ""), String(row.udt_name ?? ""));
		const isId = name === "id";
		const nullable = isId ? false : String(row.is_nullable).toUpperCase() === "YES";
		const declaredType =
			kind === "unknown" ? String(row.data_type ?? "").toUpperCase() : declaredTypeOf(kind, isId);
		const column: ColumnModel = {
			name,
			kind,
			nullable,
			hasDefault: row.column_default !== null && row.column_default !== undefined,
			unique: false,
			isId,
			declaredType,
		};
		columns.push(column);
		byName.set(name, column);
	}

	const indexRows = await driver.all(
		`SELECT ic.relname AS index_name, i.indisunique AS is_unique, a.attname AS column_name, k.ord
		 FROM pg_class t
		 JOIN pg_namespace n ON n.oid = t.relnamespace
		 JOIN pg_index i ON i.indrelid = t.oid
		 JOIN pg_class ic ON ic.oid = i.indexrelid
		 JOIN LATERAL unnest(i.indkey) WITH ORDINALITY AS k(attnum, ord) ON true
		 JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = k.attnum
		 WHERE n.nspname = current_schema() AND t.relname = $1 AND NOT i.indisprimary
		 ORDER BY ic.relname, k.ord`,
		[tableName],
	);
	const indexMap = new Map<string, { columns: string[]; unique: boolean }>();
	for (const row of indexRows) {
		const name = String(row.index_name);
		const entry = indexMap.get(name) ?? { columns: [], unique: Boolean(row.is_unique) };
		entry.columns.push(String(row.column_name));
		indexMap.set(name, entry);
	}
	const indexes: IndexModel[] = [];
	for (const [name, entry] of indexMap) {
		indexes.push({ name, columns: entry.columns, unique: entry.unique });
		if (entry.unique && entry.columns.length === 1) {
			const column = byName.get(entry.columns[0] as string);
			if (column !== undefined) {
				columns[columns.indexOf(column)] = { ...column, unique: true };
			}
		}
	}
	indexes.sort((a, b) => a.name.localeCompare(b.name));

	const fkRows = await driver.all(
		`SELECT kcu.column_name, ccu.table_name AS foreign_table, rc.delete_rule
		 FROM information_schema.table_constraints tc
		 JOIN information_schema.key_column_usage kcu
		   ON kcu.constraint_name = tc.constraint_name AND kcu.constraint_schema = tc.constraint_schema
		 JOIN information_schema.constraint_column_usage ccu
		   ON ccu.constraint_name = tc.constraint_name AND ccu.constraint_schema = tc.constraint_schema
		 JOIN information_schema.referential_constraints rc
		   ON rc.constraint_name = tc.constraint_name AND rc.constraint_schema = tc.constraint_schema
		 WHERE tc.table_schema = current_schema() AND tc.table_name = $1 AND tc.constraint_type = 'FOREIGN KEY'
		 ORDER BY kcu.column_name`,
		[tableName],
	);
	const foreignKeys: ForeignKeyModel[] = fkRows.map((row) => {
		const column = String(row.column_name);
		return {
			column,
			table: String(row.foreign_table),
			onDelete: mapOnDelete(row.delete_rule),
			relation: deriveRelationName(column),
			inverse: tableName,
		};
	});
	foreignKeys.sort((a, b) => a.column.localeCompare(b.column));

	return {
		name: tableName,
		columns,
		primaryKey: "id",
		indexes,
		foreignKeys,
	};
}

export async function introspectPostgresModel(driver: Driver): Promise<SchemaModel> {
	const tables = new Map<string, TableModel>();
	for (const name of await listTables(driver)) {
		tables.set(name, await introspectTable(driver, name));
	}
	return { tables };
}

export { quoteIdent };

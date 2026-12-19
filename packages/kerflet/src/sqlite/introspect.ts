import { quoteIdent } from "../query/compile.ts";
import { deriveRelationName } from "../schema/parse.ts";
import {
	kindFromDeclaredType,
	type ColumnModel,
	type ForeignKeyModel,
	type IndexModel,
	type OnDelete,
	type SchemaModel,
	type TableModel,
	declaredTypeOf,
} from "../schema/model.ts";
import type { Driver } from "../driver.ts";

function mapOnDelete(raw: unknown): OnDelete {
	const value = String(raw).toUpperCase();
	if (value === "CASCADE") return "cascade";
	if (value === "SET NULL") return "set null";
	return "restrict";
}

async function listTables(driver: Driver): Promise<string[]> {
	const rows = await driver.all(
		"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '_kerflet_migrations'",
		[],
	);
	return rows.map((row) => String(row.name)).sort();
}

async function introspectTable(driver: Driver, tableName: string): Promise<TableModel> {
	const info = await driver.all(`PRAGMA table_info(${quoteIdent(tableName)})`, []);
	const columns: ColumnModel[] = [];
	const byName = new Map<string, ColumnModel>();
	for (const row of info) {
		const name = String(row.name);
		const declaredType = String(row.type ?? "").toUpperCase();
		const kind = kindFromDeclaredType(declaredType);
		const isPk = Number(row.pk) > 0;
		const nullable = isPk ? false : Number(row.notnull) === 0;
		const column: ColumnModel = {
			name,
			kind,
			nullable,
			hasDefault: row.dflt_value !== null && row.dflt_value !== undefined,
			unique: false,
			isId: isPk,
			declaredType,
		};
		columns.push(column);
		byName.set(name, column);
	}

	const indexRows = await driver.all(`PRAGMA index_list(${quoteIdent(tableName)})`, []);
	const indexes: IndexModel[] = [];
	for (const row of indexRows) {
		const origin = String(row.origin ?? "");
		const name = String(row.name);
		if (origin === "pk" || name.startsWith("sqlite_autoindex")) continue;
		const unique = Number(row.unique) === 1;
		const infoRows = await driver.all(`PRAGMA index_info(${quoteIdent(name)})`, []);
		const ordered = [...infoRows].sort((a, b) => Number(a.seqno) - Number(b.seqno));
		const cols = ordered.map((entry) => String(entry.name));
		indexes.push({ name, columns: cols, unique });
		if (unique && cols.length === 1) {
			const column = byName.get(cols[0] as string);
			if (column !== undefined) {
				columns[columns.indexOf(column)] = { ...column, unique: true };
			}
		}
	}
	indexes.sort((a, b) => a.name.localeCompare(b.name));

	const fkRows = await driver.all(`PRAGMA foreign_key_list(${quoteIdent(tableName)})`, []);
	const foreignKeys: ForeignKeyModel[] = fkRows.map((row) => {
		const column = String(row.from);
		return {
			column,
			table: String(row.table),
			onDelete: mapOnDelete(row.on_delete),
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

export async function introspectModel(driver: Driver): Promise<SchemaModel> {
	const tables = new Map<string, TableModel>();
	for (const name of await listTables(driver)) {
		tables.set(name, await introspectTable(driver, name));
	}
	return { tables };
}

export { declaredTypeOf };

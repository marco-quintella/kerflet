import type { ColumnModel, ForeignKeyModel, IndexModel, SchemaModel, TableModel } from "../schema/model.ts";

export interface DriftLine {
	readonly label: string;
	readonly subject: string;
	readonly detail: string;
}

export type DiffOp =
	| { readonly kind: "createTable"; readonly table: TableModel }
	| { readonly kind: "addColumn"; readonly table: string; readonly column: ColumnModel }
	| { readonly kind: "createIndex"; readonly table: string; readonly index: IndexModel }
	| { readonly kind: "dropIndex"; readonly table: string; readonly index: IndexModel };

export interface UnsupportedOp {
	readonly kind:
		| "dropTable"
		| "dropColumn"
		| "typeChange"
		| "nullabilityChange"
		| "foreignKeyChange"
		| "indexChange";
	readonly table: string;
	readonly column?: string;
	readonly description: string;
}

export interface DiffResult {
	readonly supported: readonly DiffOp[];
	readonly unsupported: readonly UnsupportedOp[];
	readonly drift: readonly DriftLine[];
	readonly empty: boolean;
}

export function formatDriftLine(line: DriftLine): string {
	return `${line.label.padEnd(16)}${line.subject.padEnd(18)}(${line.detail})`;
}

function columnSummary(column: ColumnModel): string {
	return `${column.kind}, ${column.nullable ? "nullable" : "not null"}`;
}

function fkKey(fk: ForeignKeyModel): string {
	return `${fk.column}->${fk.table} (${fk.onDelete})`;
}

function indexEqual(a: IndexModel, b: IndexModel): boolean {
	return (
		a.unique === b.unique &&
		a.columns.length === b.columns.length &&
		a.columns.every((column, index) => column === b.columns[index])
	);
}

export function diffModels(current: SchemaModel, target: SchemaModel): DiffResult {
	const supported: DiffOp[] = [];
	const unsupported: UnsupportedOp[] = [];
	const drift: DriftLine[] = [];

	const targetNames = [...target.tables.keys()].sort();
	const currentNames = [...current.tables.keys()].sort();

	for (const tableName of targetNames) {
		const targetTable = target.tables.get(tableName) as TableModel;
		const currentTable = current.tables.get(tableName);
		if (currentTable === undefined) {
			supported.push({ kind: "createTable", table: targetTable });
			drift.push({
				label: "missing table",
				subject: tableName,
				detail: `${targetTable.columns.length} columns`,
			});
			continue;
		}

		const currentColumns = new Map(currentTable.columns.map((column) => [column.name, column]));
		const targetColumns = new Map(targetTable.columns.map((column) => [column.name, column]));
		const columnNames = [...new Set([...currentColumns.keys(), ...targetColumns.keys()])].sort();

		for (const columnName of columnNames) {
			const currentColumn = currentColumns.get(columnName);
			const targetColumn = targetColumns.get(columnName);
			if (currentColumn === undefined && targetColumn !== undefined) {
				supported.push({ kind: "addColumn", table: tableName, column: targetColumn });
				drift.push({
					label: "missing column",
					subject: `${tableName}.${columnName}`,
					detail: columnSummary(targetColumn),
				});
				continue;
			}
			if (currentColumn !== undefined && targetColumn === undefined) {
				unsupported.push({
					kind: "dropColumn",
					table: tableName,
					column: columnName,
					description: `drop column ${tableName}.${columnName}`,
				});
				drift.push({
					label: "extra column",
					subject: `${tableName}.${columnName}`,
					detail: columnSummary(currentColumn),
				});
				continue;
			}
			if (currentColumn === undefined || targetColumn === undefined) continue;
			const currentType = currentColumn.declaredType || currentColumn.kind;
			const targetType = targetColumn.declaredType || targetColumn.kind;
			if (currentColumn.kind !== targetColumn.kind || currentType !== targetType) {
				const detail =
					currentColumn.kind !== targetColumn.kind
						? `${currentColumn.kind} -> ${targetColumn.kind}`
						: `${currentType} -> ${targetType}`;
				unsupported.push({
					kind: "typeChange",
					table: tableName,
					column: columnName,
					description: `change type of ${tableName}.${columnName} (${detail})`,
				});
				drift.push({ label: "type change", subject: `${tableName}.${columnName}`, detail });
				continue;
			}
			if (currentColumn.nullable !== targetColumn.nullable) {
				const detail = targetColumn.nullable ? "not null -> nullable" : "nullable -> not null";
				unsupported.push({
					kind: "nullabilityChange",
					table: tableName,
					column: columnName,
					description: `change nullability of ${tableName}.${columnName} (${detail})`,
				});
				drift.push({ label: "nullability", subject: `${tableName}.${columnName}`, detail });
			}
		}

		const currentFks = new Set(currentTable.foreignKeys.map(fkKey));
		const targetFks = new Map(targetTable.foreignKeys.map((fk) => [fkKey(fk), fk]));
		if (currentFks.size !== targetFks.size || [...targetFks.keys()].some((key) => !currentFks.has(key))) {
			const added = [...targetFks.keys()].filter((key) => !currentFks.has(key));
			const removed = [...currentFks].filter((key) => !targetFks.has(key));
			const detail = [
				...added.map((key) => `added ${key}`),
				...removed.map((key) => `removed ${key}`),
			].join(", ");
			unsupported.push({
				kind: "foreignKeyChange",
				table: tableName,
				description: `change foreign keys of ${tableName} (${detail})`,
			});
			drift.push({ label: "foreign key", subject: tableName, detail });
		}

		const currentIndexes = new Map(currentTable.indexes.map((index) => [index.name, index]));
		const targetIndexes = new Map(targetTable.indexes.map((index) => [index.name, index]));
		const indexNames = [...new Set([...currentIndexes.keys(), ...targetIndexes.keys()])].sort();
		for (const indexName of indexNames) {
			const currentIndex = currentIndexes.get(indexName);
			const targetIndex = targetIndexes.get(indexName);
			if (currentIndex === undefined && targetIndex !== undefined) {
				supported.push({ kind: "createIndex", table: tableName, index: targetIndex });
				drift.push({
					label: "missing index",
					subject: indexName,
					detail: targetIndex.columns.join(", "),
				});
				continue;
			}
			if (currentIndex !== undefined && targetIndex === undefined) {
				supported.push({ kind: "dropIndex", table: tableName, index: currentIndex });
				drift.push({
					label: "extra index",
					subject: indexName,
					detail: currentIndex.columns.join(", "),
				});
				continue;
			}
			if (currentIndex === undefined || targetIndex === undefined) continue;
			if (!indexEqual(currentIndex, targetIndex)) {
				const detail = `${currentIndex.unique ? "unique " : ""}(${currentIndex.columns.join(", ")}) -> ${targetIndex.unique ? "unique " : ""}(${targetIndex.columns.join(", ")})`;
				unsupported.push({
					kind: "indexChange",
					table: tableName,
					description: `change index ${indexName} (${detail})`,
				});
				drift.push({ label: "index change", subject: indexName, detail });
			}
		}
	}

	for (const tableName of currentNames) {
		if (target.tables.has(tableName)) continue;
		const currentTable = current.tables.get(tableName) as TableModel;
		unsupported.push({
			kind: "dropTable",
			table: tableName,
			description: `drop table ${tableName}`,
		});
		drift.push({
			label: "extra table",
			subject: tableName,
			detail: `${currentTable.columns.length} columns`,
		});
	}

	const supportedSorted = sortOps(supported);
	return {
		supported: supportedSorted,
		unsupported,
		drift,
		empty: supported.length === 0 && unsupported.length === 0,
	};
}

function opSortKey(op: DiffOp): string {
	switch (op.kind) {
		case "createTable":
			return `0:${op.table.name}`;
		case "dropIndex":
			return `1:${op.table}:${op.index.name}`;
		case "addColumn":
			return `2:${op.table}:${op.column.name}`;
		case "createIndex":
			return `3:${op.table}:${op.index.name}`;
	}
}

function sortOps(ops: DiffOp[]): DiffOp[] {
	return [...ops].sort((a, b) => opSortKey(a).localeCompare(opSortKey(b)));
}

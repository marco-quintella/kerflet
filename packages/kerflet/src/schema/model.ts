export type ColumnKind =
	| "text"
	| "integer"
	| "real"
	| "boolean"
	| "timestamp"
	| "uuid"
	| "json"
	| "enum";

/** Introspection can meet tables written outside Kerflet, whose declared types do not map to a kind. */
export type ColumnModelKind = ColumnKind | "unknown";

export type OnDelete = "cascade" | "restrict" | "set null";

export interface ForeignKeyModel {
	readonly column: string;
	readonly table: string;
	readonly onDelete: OnDelete;
	readonly relation: string;
	readonly inverse: string;
}

export interface IndexModel {
	readonly name: string;
	readonly columns: readonly string[];
	readonly unique: boolean;
}

export interface ColumnModel {
	readonly name: string;
	readonly kind: ColumnModelKind;
	readonly nullable: boolean;
	readonly hasDefault: boolean;
	readonly defaultValue?: unknown;
	readonly enumValues?: readonly string[];
	readonly unique: boolean;
	readonly parser?: (raw: unknown) => unknown;
	readonly isId: boolean;
	readonly declaredType: string;
}

export interface TableModel {
	readonly name: string;
	readonly columns: readonly ColumnModel[];
	readonly primaryKey: "id";
	readonly indexes: readonly IndexModel[];
	readonly foreignKeys: readonly ForeignKeyModel[];
}

export interface SchemaModel {
	readonly tables: ReadonlyMap<string, TableModel>;
}

export const KIND_DECLARED_TYPE: Record<ColumnKind, string> = {
	text: "KERFLET_TEXT",
	integer: "KERFLET_INT",
	real: "KERFLET_REAL",
	boolean: "KERFLET_INT_BOOL",
	timestamp: "KERFLET_INT_TIME",
	uuid: "KERFLET_TEXT_UUID",
	json: "KERFLET_TEXT_JSON",
	enum: "KERFLET_TEXT_ENUM",
};

export function declaredTypeOf(kind: ColumnKind, isId: boolean): string {
	if (isId && kind === "integer") return "INTEGER";
	return KIND_DECLARED_TYPE[kind];
}

export function kindFromDeclaredType(declared: string): ColumnModelKind {
	const upper = declared.toUpperCase();
	if (upper === "INTEGER") return "integer";
	for (const [kind, name] of Object.entries(KIND_DECLARED_TYPE) as [ColumnKind, string][]) {
		if (name === upper) return kind;
	}
	return "unknown";
}

export function getTable(model: SchemaModel, name: string): TableModel | undefined {
	return model.tables.get(name);
}

export function schemaTables(model: SchemaModel): TableModel[] {
	return [...model.tables.values()];
}

export function getColumn(table: TableModel, name: string): ColumnModel | undefined {
	return table.columns.find((column) => column.name === name);
}

export function emptySchemaModel(): SchemaModel {
	return { tables: new Map<string, TableModel>() };
}

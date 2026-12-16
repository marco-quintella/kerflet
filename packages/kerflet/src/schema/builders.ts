import { fail } from "../errors.ts";
import type { ColumnKind, OnDelete } from "./model.ts";

export interface ColumnSpec {
	name: string;
	kind: ColumnKind;
	nullable: boolean;
	hasDefault: boolean;
	defaultValue?: unknown;
	defaultNow: boolean;
	enumValues?: string[];
	unique: boolean;
	jsonParser?: (raw: unknown) => unknown;
	isId: boolean;
	idKind?: "integer" | "uuid";
	references?: {
		table: string;
		onDelete: OnDelete;
		relation?: string;
		inverse?: string;
	};
}

export interface ColumnBuilder<
	K extends ColumnKind = ColumnKind,
	V = unknown,
	Nullable extends boolean = false,
	IsId extends boolean = false,
	HasDefault extends boolean = false,
	FkTable extends string | null = null,
	FkRelation extends string | null = null,
	FkInverse extends string | null = null,
> {
	readonly __kind: K;
	readonly __value: V;
	readonly __nullable: Nullable;
	readonly __isId: IsId;
	readonly __hasDefault: HasDefault;
	readonly __fkTable: FkTable;
	readonly __fkRelation: FkRelation;
	readonly __fkInverse: FkInverse;
	readonly spec: ColumnSpec;
	nullable(): ColumnBuilder<K, V, true, IsId, HasDefault, FkTable, FkRelation, FkInverse>;
	default(value: V): ColumnBuilder<K, V, Nullable, IsId, true, FkTable, FkRelation, FkInverse>;
	defaultNow(): K extends "timestamp"
		? ColumnBuilder<K, V, Nullable, IsId, true, FkTable, FkRelation, FkInverse>
		: never;
	unique(): ColumnBuilder<K, V, Nullable, IsId, HasDefault, FkTable, FkRelation, FkInverse>;
	references<
		T extends string,
		const Options extends
			| { onDelete?: OnDelete; relation?: string; inverse?: string }
			| undefined = undefined,
	>(
		table: T,
		options?: Options,
	): ColumnBuilder<
		K,
		V,
		Nullable,
		IsId,
		HasDefault,
		T,
		Options extends { relation: infer Rel extends string } ? Rel : null,
		Options extends { inverse: infer Inv extends string } ? Inv : null
	>;
}

export type AnyColumnBuilder = ColumnBuilder<any, any, any, any, any, any, any, any>;

export interface IndexSpec {
	readonly name: string;
	readonly columns: readonly string[];
}

export interface TableDefinition<
	Name extends string = string,
	Cols extends Record<string, AnyColumnBuilder> = Record<string, AnyColumnBuilder>,
> {
	readonly __tableName: Name;
	readonly __columns: Cols;
	readonly name: Name;
	readonly columns: Cols;
	readonly indexes: readonly IndexSpec[];
}

export type AnyTableDefinition = TableDefinition<string, Record<string, AnyColumnBuilder>>;

interface BuilderImpl {
	spec: ColumnSpec;
	nullable(): BuilderImpl;
	default(value: unknown): BuilderImpl;
	defaultNow(): BuilderImpl;
	unique(): BuilderImpl;
	references(
		table: string,
		options?: { onDelete?: OnDelete; relation?: string; inverse?: string },
	): BuilderImpl;
}

function createBuilder(spec: ColumnSpec): BuilderImpl {
	const self: BuilderImpl = {
		spec,
		nullable() {
			spec.nullable = true;
			return self;
		},
		default(value: unknown) {
			spec.hasDefault = true;
			spec.defaultValue = value;
			spec.defaultNow = false;
			return self;
		},
		defaultNow() {
			if (spec.kind !== "timestamp") {
				throw fail("KRF1004", {
					detail: [`column kind ${spec.kind} cannot use defaultNow()`, "expected timestamp"],
				});
			}
			spec.hasDefault = true;
			spec.defaultNow = true;
			delete spec.defaultValue;
			return self;
		},
		unique() {
			spec.unique = true;
			return self;
		},
		references(table, options = {}) {
			spec.references = {
				table,
				onDelete: options.onDelete ?? "restrict",
				relation: options.relation,
				inverse: options.inverse,
			};
			return self;
		},
	};
	return self;
}

function baseSpec(kind: ColumnKind): ColumnSpec {
	return {
		name: "",
		kind,
		nullable: false,
		hasDefault: false,
		defaultNow: false,
		unique: false,
		isId: false,
	};
}

export function text(): ColumnBuilder<"text", string> {
	return createBuilder(baseSpec("text")) as unknown as ColumnBuilder<"text", string>;
}

export function integer(): ColumnBuilder<"integer", number> {
	return createBuilder(baseSpec("integer")) as unknown as ColumnBuilder<"integer", number>;
}

export function real(): ColumnBuilder<"real", number> {
	return createBuilder(baseSpec("real")) as unknown as ColumnBuilder<"real", number>;
}

export function boolean(): ColumnBuilder<"boolean", boolean> {
	return createBuilder(baseSpec("boolean")) as unknown as ColumnBuilder<"boolean", boolean>;
}

export function timestamp(): ColumnBuilder<"timestamp", Date> {
	return createBuilder(baseSpec("timestamp")) as unknown as ColumnBuilder<"timestamp", Date>;
}

export function json<T>(parser: (raw: unknown) => T): ColumnBuilder<"json", T> {
	const spec = baseSpec("json");
	spec.jsonParser = typeof parser === "function" ? (parser as (raw: unknown) => unknown) : undefined;
	return createBuilder(spec) as unknown as ColumnBuilder<"json", T>;
}

export function enumOf<const V extends readonly string[]>(
	...values: V
): ColumnBuilder<"enum", V[number]> {
	const spec = baseSpec("enum");
	spec.enumValues = [...values];
	return createBuilder(spec) as unknown as ColumnBuilder<"enum", V[number]>;
}

export const id = {
	integer(): ColumnBuilder<"integer", number, false, true> {
		const spec = baseSpec("integer");
		spec.isId = true;
		spec.idKind = "integer";
		return createBuilder(spec) as unknown as ColumnBuilder<"integer", number, false, true>;
	},
	uuid(): ColumnBuilder<"uuid", string, false, true> {
		const spec = baseSpec("uuid");
		spec.isId = true;
		spec.idKind = "uuid";
		return createBuilder(spec) as unknown as ColumnBuilder<"uuid", string, false, true>;
	},
};

export function index<N extends string, const C extends readonly string[]>(
	name: N,
	columns: C,
): IndexSpec {
	return { name, columns };
}

export function table<const Name extends string, const Cols extends Record<string, AnyColumnBuilder>>(
	name: Name,
	columns: Cols,
	indexes?: readonly IndexSpec[],
): TableDefinition<Name, Cols> {
	return {
		__tableName: name,
		__columns: columns,
		name,
		columns,
		indexes: indexes ?? [],
	};
}

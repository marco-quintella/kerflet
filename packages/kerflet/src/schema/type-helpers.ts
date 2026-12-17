import type { AnyTableDefinition, ColumnBuilder, TableDefinition } from "./builders.ts";
import type { Schema } from "./define.ts";

export type TableName<TD> = TD extends TableDefinition<infer N, any> ? N : never;
export type ColumnsOf<TD> = TD extends TableDefinition<any, infer C> ? C : never;
export type TablesOfSchema<S> = S extends Schema<infer TO> ? TO : never;

export type IdBrand<Table extends string> = { readonly __kerfletId: Table };
export type BrandedId<Table extends string, T extends number | string> = T & IdBrand<Table>;
export type BrandedIdInput<Table extends string, T extends number | string> =
	| BrandedId<Table, T>
	| T;

export type ColKind<B> =
	B extends ColumnBuilder<infer K, any, any, any, any, any, any, any> ? K : never;
export type ColValue<B> =
	B extends ColumnBuilder<any, infer V, any, any, any, any, any, any> ? V : never;
export type ColNullable<B> =
	B extends ColumnBuilder<any, any, infer N, any, any, any, any, any> ? N : never;
export type ColIsId<B> =
	B extends ColumnBuilder<any, any, any, infer I, any, any, any, any> ? I : never;
export type ColHasDefault<B> =
	B extends ColumnBuilder<any, any, any, any, infer D, any, any, any> ? D : never;

type SelectColumn<B, Table extends string> = ColIsId<B> extends true
	? BrandedId<Table, Extract<ColValue<B>, number | string>>
	: ColNullable<B> extends true
		? ColValue<B> | null
		: ColValue<B>;

type InsertColumn<B, Table extends string> = ColIsId<B> extends true
	? BrandedIdInput<Table, Extract<ColValue<B>, number | string>>
	: ColNullable<B> extends true
		? ColValue<B> | null
		: ColValue<B>;

type ValueInput<B, Table extends string> = ColIsId<B> extends true
	? BrandedIdInput<Table, Extract<ColValue<B>, number | string>>
	: ColValue<B>;

type ColRequired<B> = ColIsId<B> extends true
	? false
	: ColNullable<B> extends true
		? false
		: ColHasDefault<B> extends true
			? false
			: true;

export type InferSelect<TD> = TD extends TableDefinition<infer N, infer C>
	? { [K in keyof C]: SelectColumn<C[K], N> }
	: never;

export type InferInsert<TD> = TD extends TableDefinition<infer N, infer C>
	? { [K in keyof C as ColRequired<C[K]> extends true ? K : never]: InsertColumn<C[K], N> } & {
			[K in keyof C as ColRequired<C[K]> extends true ? never : K]?: InsertColumn<C[K], N>;
		}
	: never;

export type TableId<TD> = TD extends TableDefinition<infer N, infer C>
	? "id" extends keyof C
		? C["id"] extends ColumnBuilder<infer _K, infer V, any, any, any, any, any, any>
			? BrandedId<N, Extract<V, number | string>>
			: never
		: never
	: never;

type AtLeastOne<T> = { [K in keyof T]-?: Required<Pick<T, K>> & Partial<Omit<T, K>> }[keyof T];

type FilterFor<B, Table extends string> = ColKind<B> extends "json"
	? never
	: ColKind<B> extends "text"
		? | ValueInput<B, Table>
			| { readonly in: readonly ValueInput<B, Table>[] }
			| { readonly notIn: readonly ValueInput<B, Table>[] }
			| { readonly like: string }
		: ColKind<B> extends "uuid" | "enum"
			? | ValueInput<B, Table>
				| { readonly in: readonly ValueInput<B, Table>[] }
				| { readonly notIn: readonly ValueInput<B, Table>[] }
			: ColKind<B> extends "integer" | "real" | "timestamp"
				? | ValueInput<B, Table>
					| { readonly in: readonly ValueInput<B, Table>[] }
					| { readonly notIn: readonly ValueInput<B, Table>[] }
					| { readonly gt: ValueInput<B, Table> }
					| { readonly gte: ValueInput<B, Table> }
					| { readonly lt: ValueInput<B, Table> }
					| { readonly lte: ValueInput<B, Table> }
				: | ValueInput<B, Table>
					| { readonly in: readonly ValueInput<B, Table>[] }
					| { readonly notIn: readonly ValueInput<B, Table>[] };

type NullableFilter<F, B> = ColNullable<B> extends true ? F | null : F;

type FilterKeys<C> = { [K in keyof C]: ColKind<C[K]> extends "json" ? never : K }[keyof C];

type ColumnFilters<C, Table extends string> = {
	[K in FilterKeys<C>]?: NullableFilter<FilterFor<C[K], Table>, C[K]>;
};

export type Where<TD> = TD extends TableDefinition<infer N, infer C>
	? AtLeastOne<ColumnFilters<C, N> & { or?: readonly [Where<TD>, ...Where<TD>[]] }>
	: never;

type OrderableKeys<C> = { [K in keyof C]: ColKind<C[K]> extends "json" ? never : K }[keyof C];

export type OrderTerm<TD> = TD extends TableDefinition<any, infer C>
	? { [K in OrderableKeys<C>]: { [P in K]: "asc" | "desc" } }[OrderableKeys<C>]
	: never;

export type OrderBy<TD> = readonly OrderTerm<TD>[];

type WritableKeys<C> = { [K in keyof C]: ColIsId<C[K]> extends true ? never : K }[keyof C];

export type UpdateData<TD> = TD extends TableDefinition<infer N, infer C>
	? AtLeastOne<{ [K in WritableKeys<C>]?: InsertColumn<C[K], N> }>
	: never;

export type DeriveRel<Key extends string, Override> = [Override] extends [string]
	? Extract<Override, string>
	: Key extends "Id" | "_id"
		? Key
		: Key extends `${infer Base}Id`
			? Base
			: Key extends `${infer Base}_id`
				? Base
				: Key;

type UnionToIntersection<U> = (U extends unknown ? (arg: U) => void : never) extends (
	arg: infer I,
) => void
	? I
	: never;

type Simplify<T> = { [K in keyof T]: T[K] } & {};

type FkColumnsOf<C> = {
	[K in keyof C]: C[K] extends {
		readonly __nullable: infer Nul;
		readonly __fkTable: infer T;
		readonly __fkRelation: infer R;
	}
		? T extends string
			? { name: DeriveRel<K & string, R>; target: T; nullable: Nul }
			: never
		: never;
}[keyof C];

type DistributeForward<U, TBL> = U extends {
	name: infer NM extends string;
	target: infer TG extends string;
	nullable: infer Nul;
}
	? {
			[K in NM]: TBL[TG & keyof TBL] extends AnyTableDefinition
				? Nul extends true
					? InferSelect<TBL[TG & keyof TBL]> | null
					: InferSelect<TBL[TG & keyof TBL]>
				: never;
		}
	: never;

export type ForwardMap<TD, TBL> = [FkColumnsOf<ColumnsOf<TD>>] extends [never]
	? {}
	: Simplify<UnionToIntersection<DistributeForward<FkColumnsOf<ColumnsOf<TD>>, TBL>>>;

type InverseForOne<SelfName extends string, OtherName extends string, OtherTD> = {
	[K in keyof ColumnsOf<OtherTD>]: ColumnsOf<OtherTD>[K] extends {
		readonly __fkTable: infer T;
		readonly __fkInverse: infer Inv;
	}
		? T extends SelfName
			? Inv extends string
				? { [P in Inv]: InferSelect<OtherTD>[] }
				: { [P in OtherName]: InferSelect<OtherTD>[] }
			: never
		: never;
}[keyof ColumnsOf<OtherTD>];

type InverseUnion<TD, TBL> = {
	[Other in keyof TBL]: Other extends string
		? InverseForOne<TableName<TD>, Other, TBL[Other]>
		: never;
}[keyof TBL];

export type InverseMap<TD, TBL> = [InverseUnion<TD, TBL>] extends [never]
	? {}
	: Simplify<UnionToIntersection<InverseUnion<TD, TBL>>>;

export type WithMap<TD, TBL> = Simplify<ForwardMap<TD, TBL> & InverseMap<TD, TBL>>;

export type WithParam<TD, TBL> = { [K in keyof WithMap<TD, TBL>]?: true };

export type WithArg<TD, TBL, W> = W & Record<Exclude<keyof W, keyof WithMap<TD, TBL>>, never>;

export type WithResult<TD, TBL, W> = InferSelect<TD> & {
	[K in keyof W as W[K] extends true
		? K extends keyof WithMap<TD, TBL>
			? K
			: never
		: never]: K extends keyof WithMap<TD, TBL> ? WithMap<TD, TBL>[K] : never;
};

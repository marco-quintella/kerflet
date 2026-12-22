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

type NumericKeys<C> = {
	[K in keyof C]: ColKind<C[K]> extends "integer" | "real" ? K : never;
}[keyof C];

export type NumericColumn<TD> = TD extends TableDefinition<any, infer C>
	? { [K in NumericKeys<C>]: K }[NumericKeys<C>]
	: never;

type OrderableKeys<C> = { [K in keyof C]: ColKind<C[K]> extends "json" ? never : K }[keyof C];

export type OrderTerm<TD> = TD extends TableDefinition<any, infer C>
	? { [K in OrderableKeys<C>]: { [P in K]: "asc" | "desc" } }[OrderableKeys<C>]
	: never;

export type OrderBy<TD> = readonly OrderTerm<TD>[];

export type GroupKey<TD> = TD extends TableDefinition<any, infer C> ? OrderableKeys<C> : never;

export type AggregateSpec<TD> =
	| { readonly count: true; readonly sum?: never; readonly avg?: never }
	| { readonly count?: never; readonly sum: NumericColumn<TD>; readonly avg?: never }
	| { readonly count?: never; readonly sum?: never; readonly avg: NumericColumn<TD> };

export type AggregateValue<V> = V extends { readonly count: true }
	? number
	: V extends { readonly sum: string } | { readonly avg: string }
		? number | null
		: never;

type ValidAggregate<TD, V> = V extends { readonly count: unknown }
	? keyof V extends "count"
		? V extends { readonly count: true }
			? V
			: never
		: never
	: V extends { readonly sum: unknown }
		? keyof V extends "sum"
			? V extends { readonly sum: NumericColumn<TD> }
				? V
				: never
			: never
		: V extends { readonly avg: unknown }
			? keyof V extends "avg"
				? V extends { readonly avg: NumericColumn<TD> }
					? V
					: never
				: never
			: never;

export type ValidateGroupByAggregates<TD, By extends readonly string[], Agg> = [keyof Agg] extends [never]
	? never
	: { readonly [K in keyof Agg]: K extends By[number] ? never : ValidAggregate<TD, Agg[K]> };

export type GroupByResult<TD, By extends readonly string[], Agg> = Pick<
	InferSelect<TD>,
	Extract<By[number], keyof InferSelect<TD>>
> & {
	-readonly [K in keyof Agg]: AggregateValue<Agg[K]>;
};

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

type DistributeForwardRelation<U, TBL> = U extends {
	name: infer NM extends string;
	target: infer TG extends string;
	nullable: infer Nul;
}
	? {
			[K in NM]: TBL[TG & keyof TBL] extends AnyTableDefinition
				? { target: TBL[TG & keyof TBL]; nullable: Nul extends true ? true : false; many: false }
				: never;
		}
	: never;

export type ForwardRelations<TD, TBL> = [FkColumnsOf<ColumnsOf<TD>>] extends [never]
	? {}
	: Simplify<UnionToIntersection<DistributeForwardRelation<FkColumnsOf<ColumnsOf<TD>>, TBL>>>;

type InverseForOneRelation<SelfName extends string, OtherName extends string, OtherTD> = {
	[K in keyof ColumnsOf<OtherTD>]: ColumnsOf<OtherTD>[K] extends {
		readonly __fkTable: infer T;
		readonly __fkInverse: infer Inv;
	}
		? T extends SelfName
			? Inv extends string
				? { [P in Inv]: { target: OtherTD; nullable: false; many: true } }
				: { [P in OtherName]: { target: OtherTD; nullable: false; many: true } }
			: never
		: never;
}[keyof ColumnsOf<OtherTD>];

type InverseRelationsUnion<TD, TBL> = {
	[Other in keyof TBL]: Other extends string
		? InverseForOneRelation<TableName<TD>, Other, TBL[Other]>
		: never;
}[keyof TBL];

export type InverseRelations<TD, TBL> = [InverseRelationsUnion<TD, TBL>] extends [never]
	? {}
	: Simplify<UnionToIntersection<InverseRelationsUnion<TD, TBL>>>;

export type RelationInfo<TD, TBL> = Simplify<ForwardRelations<TD, TBL> & InverseRelations<TD, TBL>>;

type RelationResult<T> = T extends {
	readonly target: infer Target extends AnyTableDefinition;
	readonly nullable: infer Nullable;
	readonly many: infer Many;
}
	? Many extends true
		? InferSelect<Target>[]
		: Nullable extends true
			? InferSelect<Target> | null
			: InferSelect<Target>
	: never;

type NestedRelationResult<T, N, TBL> = T extends {
	readonly target: infer Target extends AnyTableDefinition;
	readonly nullable: infer Nullable;
	readonly many: infer Many;
}
	? Many extends true
		? WithResult<Target, TBL, N>[]
		: Nullable extends true
			? WithResult<Target, TBL, N> | null
			: WithResult<Target, TBL, N>
	: never;

type SelectedRelationValue<T, V, TBL> = V extends true
	? RelationResult<T>
	: V extends { readonly with: infer N }
		? NestedRelationResult<T, N, TBL>
		: never;

type RelationChoice<T, TBL, Depth extends 1 | 2> = T extends {
	readonly target: infer Target extends AnyTableDefinition;
}
	? Depth extends 1
		? true | { readonly with: WithParam<Target, TBL, 2> }
		: true
	: never;

export type ForwardMap<TD, TBL> = {
	[K in keyof ForwardRelations<TD, TBL>]: RelationResult<ForwardRelations<TD, TBL>[K]>;
};

export type InverseMap<TD, TBL> = {
	[K in keyof InverseRelations<TD, TBL>]: RelationResult<InverseRelations<TD, TBL>[K]>;
};

export type WithMap<TD, TBL> = {
	[K in keyof RelationInfo<TD, TBL>]: RelationResult<RelationInfo<TD, TBL>[K]>;
};

export type WithParam<TD, TBL, Depth extends 1 | 2 = 1> = {
	[K in keyof RelationInfo<TD, TBL>]?: RelationChoice<RelationInfo<TD, TBL>[K], TBL, Depth>;
};

export type WithArg<TD, TBL, W> = W & Record<Exclude<keyof W, keyof RelationInfo<TD, TBL>>, never>;

export type WithResult<TD, TBL, W> = InferSelect<TD> & {
	[K in keyof W as K extends keyof RelationInfo<TD, TBL> ? K : never]: K extends keyof RelationInfo<TD, TBL>
		? SelectedRelationValue<RelationInfo<TD, TBL>[K], W[K], TBL>
		: never;
};

export type SelectArg<TD> = {
	readonly [K in keyof ColumnsOf<TD>]?: true;
};

export type SelectCheck<TD, S> = [keyof S] extends [never]
	? never
	: Exclude<keyof S, keyof ColumnsOf<TD>> extends never
		? { readonly [K in keyof S]: [S[K]] extends [true] ? true : never }
		: never;

export type SelectedResult<TD, S> = Pick<
	InferSelect<TD>,
	Extract<keyof S, keyof InferSelect<TD>>
>;

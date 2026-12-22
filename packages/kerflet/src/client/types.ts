import type { Schema } from "../schema/define.ts";
import type {
	AggregateSpec,
	GroupByResult,
	GroupKey,
	InferInsert,
	InferSelect,
	NumericColumn,
	OrderBy,
	SelectArg,
	SelectCheck,
	SelectedResult,
	TablesOfSchema,
	UpdateData,
	ValidateGroupByAggregates,
	Where,
	WithArg,
	WithParam,
	WithResult,
} from "../schema/type-helpers.ts";

export type Paging<TD> =
	| { readonly orderBy?: OrderBy<TD>; readonly limit?: undefined; readonly offset?: undefined }
	| { readonly orderBy: OrderBy<TD>; readonly limit: number; readonly offset?: number };

export type FindManyBase<TD> = { readonly where?: Where<TD> } & Paging<TD>;

export type FindOneBase<TD> = { readonly where: Where<TD>; readonly orderBy?: OrderBy<TD> };

export interface RawQuery {
	all(): Promise<unknown[]>;
	get(): Promise<unknown>;
	run(): Promise<{ changes: number }>;
}

export type AggregateArgs<TD> = {
	readonly column: NumericColumn<TD>;
	readonly where?: Where<TD>;
};

export type GroupByArgs<
	TD,
	By extends readonly [GroupKey<TD>, ...GroupKey<TD>[]],
	Agg extends Record<string, AggregateSpec<TD>>,
> = {
	readonly by: By;
	readonly aggregates: Agg & ValidateGroupByAggregates<TD, By, Agg>;
	readonly where?: Where<TD>;
};

export interface TableApi<TD, TBL> {
	findMany<S extends SelectArg<TD>>(
		args: FindManyBase<TD> & { readonly select: S & SelectCheck<TD, S>; readonly with?: undefined },
	): Promise<SelectedResult<TD, S>[]>;
	findMany<W extends WithParam<TD, TBL> = {}>(
		args?: FindManyBase<TD> & { readonly with?: WithArg<TD, TBL, W>; readonly select?: undefined },
	): Promise<Array<WithResult<TD, TBL, W>>>;
	findOne<S extends SelectArg<TD>>(
		args: FindOneBase<TD> & { readonly select: S & SelectCheck<TD, S>; readonly with?: undefined },
	): Promise<SelectedResult<TD, S> | null>;
	findOne<W extends WithParam<TD, TBL> = {}>(
		args: FindOneBase<TD> & { readonly with?: WithArg<TD, TBL, W>; readonly select?: undefined },
	): Promise<WithResult<TD, TBL, W> | null>;
	insert(values: InferInsert<TD>): Promise<InferSelect<TD>>;
	insertMany(values: readonly InferInsert<TD>[]): Promise<InferSelect<TD>[]>;
	update(args: { readonly where: Where<TD>; readonly data: UpdateData<TD> }): Promise<InferSelect<TD>[]>;
	delete(args: { readonly where: Where<TD> }): Promise<InferSelect<TD>[]>;
	count(args?: { readonly where?: Where<TD> }): Promise<number>;
	sum(args: AggregateArgs<TD>): Promise<number | null>;
	avg(args: AggregateArgs<TD>): Promise<number | null>;
	groupBy<
		const By extends readonly [GroupKey<TD>, ...GroupKey<TD>[]],
		const Agg extends Record<string, AggregateSpec<TD>>,
	>(args: GroupByArgs<TD, By, Agg>): Promise<GroupByResult<TD, By, Agg>[]>;
}

export type QueryClient<S extends Schema<any>> = {
	[Name in keyof TablesOfSchema<S>]: TableApi<TablesOfSchema<S>[Name], TablesOfSchema<S>>;
} & {
	sql(strings: TemplateStringsArray, ...values: unknown[]): RawQuery;
	transaction<R>(fn: (tx: QueryClient<S>) => Promise<R>): Promise<R>;
};

export type Client<S extends Schema<any>> = QueryClient<S> & {
	close(): Promise<void>;
};

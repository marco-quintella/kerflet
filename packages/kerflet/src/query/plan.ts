export type OrderTerm = { readonly column: string; readonly direction: "asc" | "desc" };

export type Condition =
	| {
			readonly op: "cmp";
			readonly column: string;
			readonly operator: "=" | "!=" | "<" | "<=" | ">" | ">=" | "like";
			readonly value: unknown;
	  }
	| { readonly op: "in"; readonly column: string; readonly values: readonly unknown[]; readonly negate: boolean }
	| { readonly op: "null"; readonly column: string; readonly equals: boolean }
	| { readonly op: "and"; readonly terms: readonly Condition[] }
	| { readonly op: "or"; readonly terms: readonly Condition[] };

export type SelectPlan = {
	readonly kind: "select";
	readonly table: string;
	readonly columns: readonly string[];
	readonly where?: Condition;
	readonly orderBy: readonly OrderTerm[];
	readonly limit?: number;
	readonly offset?: number;
};

export type InsertPlan = {
	readonly kind: "insert";
	readonly table: string;
	readonly values: Readonly<Record<string, unknown>>;
};

export type InsertManyPlan = {
	readonly kind: "insertMany";
	readonly table: string;
	readonly rows: readonly Readonly<Record<string, unknown>>[];
};

export type UpdatePlan = {
	readonly kind: "update";
	readonly table: string;
	readonly set: Readonly<Record<string, unknown>>;
	readonly where: Condition;
};

export type DeletePlan = {
	readonly kind: "delete";
	readonly table: string;
	readonly where: Condition;
};

export type CountPlan = {
	readonly kind: "count";
	readonly table: string;
	readonly where?: Condition;
};

export type AggregatePlan = {
	readonly kind: "sum" | "avg";
	readonly table: string;
	readonly column: string;
	readonly where?: Condition;
};

export type GroupByAggregate =
	| { readonly name: string; readonly kind: "count" }
	| { readonly name: string; readonly kind: "sum" | "avg"; readonly column: string };

export type GroupByHavingComparison = {
	readonly operator: "=" | ">" | ">=" | "<" | "<=";
	readonly value: number;
};

export type GroupByHaving = {
	readonly aggregate: string;
	readonly comparisons: readonly GroupByHavingComparison[];
};

export type GroupByPlan = {
	readonly kind: "groupBy";
	readonly table: string;
	readonly by: readonly string[];
	readonly aggregates: readonly GroupByAggregate[];
	readonly where?: Condition;
	readonly having?: readonly GroupByHaving[];
	readonly orderBy?: readonly OrderTerm[];
	readonly limit?: number;
	readonly offset?: number;
};

export type QueryPlan =
	| SelectPlan
	| InsertPlan
	| InsertManyPlan
	| UpdatePlan
	| DeletePlan
	| CountPlan
	| AggregatePlan
	| GroupByPlan;

export interface CompiledSql {
	readonly sql: string;
	readonly params: readonly unknown[];
}

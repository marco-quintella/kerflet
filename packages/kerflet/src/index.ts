export { createClient, type ClientOptions } from "./client/client.ts";
export { KerfletError, ERROR_MESSAGES, docsUrl } from "./errors.ts";
export type {
	AggregateSpec,
	AggregateValue,
	BrandedId,
	BrandedIdInput,
	GroupByResult,
	GroupKey,
	InferInsert,
	InferSelect,
	NumericColumn,
	TableId,
} from "./schema/type-helpers.ts";
export type {
	AggregateArgs,
	Client,
	GroupByArgs,
	QueryClient,
	RawQuery,
	TableApi,
} from "./client/types.ts";

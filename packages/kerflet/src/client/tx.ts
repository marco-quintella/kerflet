import { AsyncLocalStorage } from "node:async_hooks";

export interface TxContext {
	readonly owner: object;
}

export const txStorage = new AsyncLocalStorage<TxContext>();

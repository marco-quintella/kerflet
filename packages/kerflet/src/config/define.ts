import type { Dialect } from "../driver.ts";

export interface KerfletConfig {
	readonly schema?: string;
	readonly database?: string;
	readonly migrations?: string;
	readonly dialect?: Dialect;
}

export function defineConfig(config: KerfletConfig): KerfletConfig {
	return config;
}

export interface KerfletConfig {
	readonly schema?: string;
	readonly database?: string;
	readonly migrations?: string;
}

export function defineConfig(config: KerfletConfig): KerfletConfig {
	return config;
}

export interface MortiseConfig {
	readonly schema?: string;
	readonly database?: string;
	readonly migrations?: string;
}

export function defineConfig(config: MortiseConfig): MortiseConfig {
	return config;
}

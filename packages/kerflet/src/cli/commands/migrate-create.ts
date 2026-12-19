import { findingFromError, isKerfletError } from "../../errors.ts";
import { createMigration } from "../../migrate/create.ts";
import { loadConfig } from "../config.ts";
import { toInfo, type CommandOutput } from "../output.ts";

export async function execute(configFlag: string | undefined, name: string): Promise<CommandOutput> {
	const command = "migrate create";
	const cfg = await loadConfig(configFlag);
	if (cfg.resolved === undefined) {
		return {
			envelope: {
				ok: false,
				command,
				findings: cfg.findings.map(findingFromError),
				info: { file: "", operations: 0 },
			},
			okLine: "",
		};
	}
	try {
		const result = await createMigration({
			schemaPath: cfg.resolved.schemaPath,
			migrationsDir: cfg.resolved.migrationsDir,
			name,
			dialect: cfg.resolved.dialect,
			database: cfg.resolved.databasePath,
		});
		const ok = result.findings.length === 0;
		return {
			envelope: {
				ok,
				command,
				findings: result.findings.map(findingFromError),
				info: toInfo(result.info),
			},
			okLine: ok ? `wrote ${result.info.file}` : "",
		};
	} catch (error) {
		if (isKerfletError(error)) {
			return {
				envelope: {
					ok: false,
					command,
					findings: [findingFromError(error)],
					info: { file: "", operations: 0 },
				},
				okLine: "",
			};
		}
		throw error;
	}
}

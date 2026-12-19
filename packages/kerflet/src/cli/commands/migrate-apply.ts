import { findingFromError } from "../../errors.ts";
import { applyMigrations } from "../../migrate/apply.ts";
import { loadConfig } from "../config.ts";
import { toInfo, type CommandOutput } from "../output.ts";

export async function execute(configFlag: string | undefined): Promise<CommandOutput> {
	const command = "migrate apply";
	const cfg = await loadConfig(configFlag);
	if (cfg.resolved === undefined) {
		return {
			envelope: {
				ok: false,
				command,
				findings: cfg.findings.map(findingFromError),
				info: { applied: [], totalApplied: 0 },
			},
			okLine: "",
		};
	}
	const result = await applyMigrations({
		database: cfg.resolved.databasePath,
		migrations: cfg.resolved.migrationsDir,
		dialect: cfg.resolved.dialect,
	});
	const ok = result.findings.length === 0;
	return {
		envelope: {
			ok,
			command,
			findings: result.findings.map(findingFromError),
			info: toInfo(result.info),
		},
		okLine: ok
			? `applied ${result.info.applied.length} migration${result.info.applied.length === 1 ? "" : "s"}, ${result.info.totalApplied} total`
			: "",
	};
}

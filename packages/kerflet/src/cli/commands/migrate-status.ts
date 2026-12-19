import { findingFromError } from "../../errors.ts";
import { migrationStatus } from "../../migrate/status.ts";
import { loadConfig } from "../config.ts";
import { toInfo, type CommandOutput } from "../output.ts";

export async function execute(configFlag: string | undefined): Promise<CommandOutput> {
	const command = "migrate status";
	const cfg = await loadConfig(configFlag);
	if (cfg.resolved === undefined) {
		return {
			envelope: {
				ok: false,
				command,
				findings: cfg.findings.map(findingFromError),
				info: { applied: [], pending: [], unknown: [] },
			},
			okLine: "",
		};
	}
	const result = await migrationStatus({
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
		lines: [
			`applied  ${result.info.applied.join(", ") || "(none)"}`,
			`pending  ${result.info.pending.join(", ") || "(none)"}`,
			`unknown  ${result.info.unknown.join(", ") || "(none)"}`,
		],
		okLine: `applied ${result.info.applied.length}, pending ${result.info.pending.length}`,
	};
}

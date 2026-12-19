import { runCheck } from "../../check/run-check.ts";
import { findingFromError } from "../../errors.ts";
import { loadConfig } from "../config.ts";
import { toInfo, type CommandOutput } from "../output.ts";

export async function execute(configFlag: string | undefined, offline: boolean): Promise<CommandOutput> {
	const command = "check";
	const cfg = await loadConfig(configFlag);
	if (cfg.resolved === undefined) {
		return {
			envelope: { ok: false, command, findings: cfg.findings.map(findingFromError), info: {} },
			okLine: "",
		};
	}
	const result = await runCheck({
		schemaPath: cfg.resolved.schemaPath,
		databasePath: cfg.resolved.databasePath,
		migrationsDir: cfg.resolved.migrationsDir,
		offline,
		dialect: cfg.resolved.dialect,
	});
	return {
		envelope: { ok: result.ok, command, findings: result.findings, info: toInfo(result.info) },
		okLine: `schema valid, migrations replay clean, ${result.info.pending} pending`,
	};
}

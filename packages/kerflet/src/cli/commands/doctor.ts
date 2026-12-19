import { existsSync } from "node:fs";
import { findingFromError, isKerfletError, type KerfletError } from "../../errors.ts";
import { redactConnectionString } from "../../postgres/driver.ts";
import { loadSchemaModule } from "../../schema/load.ts";
import { loadConfig } from "../config.ts";
import { nodeIsSupported, nodeUnsupportedFinding } from "../node-version.ts";
import { toInfo, type CommandOutput } from "../output.ts";

export { nodeIsSupported, nodeUnsupportedFinding } from "../node-version.ts";

export async function execute(configFlag: string | undefined): Promise<CommandOutput> {
	const command = "doctor";
	const node = process.version;
	const nodeOk = nodeIsSupported(node);
	const nodeFinding = nodeUnsupportedFinding(node);
	const nodeFindings = nodeFinding === null ? [] : [nodeFinding];
	const cfg = await loadConfig(configFlag);
	if (cfg.resolved === undefined) {
		return {
			envelope: {
				ok: false,
				command,
				findings: [...nodeFindings, ...cfg.findings].map(findingFromError),
				info: toInfo({
					node,
					nodeOk,
					configPath: "",
					schemaPath: "",
					databasePath: "",
					databaseExists: false,
				}),
			},
			okLine: "",
		};
	}
	const findings: KerfletError[] = [...nodeFindings];
	try {
		await loadSchemaModule(cfg.resolved.schemaPath);
	} catch (error) {
		if (isKerfletError(error)) findings.push(error);
		else throw error;
	}
	const databaseExists =
		cfg.resolved.dialect === "sqlite" &&
		cfg.resolved.databasePath !== ":memory:" &&
		existsSync(cfg.resolved.databasePath);
	const info = {
		node,
		nodeOk,
		configPath: cfg.resolved.configPath,
		schemaPath: cfg.resolved.schemaPath,
		databasePath:
			cfg.resolved.dialect === "postgres"
				? redactConnectionString(cfg.resolved.databasePath)
				: cfg.resolved.databasePath,
		databaseExists,
		dialect: cfg.resolved.dialect,
	};
	const ok = findings.length === 0;
	return {
		envelope: { ok, command, findings: findings.map(findingFromError), info: toInfo(info) },
		lines: [
			`node     ${node}${nodeOk ? "" : "  (needs Node 22.18+ on the 22 line, or Node 24+)"}`,
			`config   ${info.configPath}`,
			`schema   ${info.schemaPath}`,
			`database ${info.databasePath}${databaseExists ? "  (exists)" : "  (missing)"}`,
		],
		okLine: "doctor done",
	};
}

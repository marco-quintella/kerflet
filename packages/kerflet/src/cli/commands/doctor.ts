import { existsSync } from "node:fs";
import { fail, findingFromError, isKerfletError, type KerfletError } from "../../errors.ts";
import { loadSchemaModule } from "../../schema/load.ts";
import { loadConfig } from "../config.ts";
import { toInfo, type CommandOutput } from "../output.ts";

export function nodeIsSupported(version: string): boolean {
	const match = /^v?(\d+)\.(\d+)/.exec(version);
	if (match === null) return false;
	const major = Number(match[1]);
	const minor = Number(match[2]);
	return (major === 22 && minor >= 18) || major >= 24;
}

export function nodeUnsupportedFinding(version: string): KerfletError | null {
	if (nodeIsSupported(version)) return null;
	return fail("KRF5005", {
		detail: [version, "supported: Node 22.18+ on the 22 line, or Node 24+"],
	});
}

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
		cfg.resolved.databasePath !== ":memory:" && existsSync(cfg.resolved.databasePath);
	const info = {
		node,
		nodeOk,
		configPath: cfg.resolved.configPath,
		schemaPath: cfg.resolved.schemaPath,
		databasePath: cfg.resolved.databasePath,
		databaseExists,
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

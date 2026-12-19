#!/usr/bin/env node
import { findingFromError, isKerfletError } from "../errors.ts";
import { parseArgs, USAGE, UsageError, type ParsedArgs } from "./args.ts";
import { isValidMigrationName } from "../migrate/files.ts";
import { nodeUnsupportedFinding } from "./node-version.ts";
import { printHuman, printJson, type CommandOutput } from "./output.ts";

function validate(parsed: ParsedArgs): void {
	const { command, subcommand, offline, name, dialect } = parsed;
	if (command !== "init" && dialect !== undefined) throw new UsageError("--dialect is only valid on init");
	if (command === "init") {
		if (subcommand !== undefined || name !== undefined || offline) throw new UsageError("unexpected argument for init");
		if (dialect !== undefined && dialect !== "sqlite" && dialect !== "postgres") {
			throw new UsageError("--dialect must be sqlite or postgres");
		}
		return;
	}
	if (command === "migrate") {
		if (subcommand !== "create" && subcommand !== "apply" && subcommand !== "status") {
			throw new UsageError(`unknown migrate subcommand ${subcommand ?? ""}`);
		}
		if (subcommand === "create") {
			if (name === undefined) throw new UsageError("migrate create needs --name <slug>");
			if (!isValidMigrationName(name)) {
				throw new UsageError("migrate create --name must match [a-z0-9][a-z0-9_-]* in 1 to 64 characters");
			}
			if (offline) throw new UsageError("--offline is only valid on check");
			return;
		}
		if (name !== undefined) throw new UsageError("--name is only valid on migrate create");
		if (offline) throw new UsageError("--offline is only valid on check");
		return;
	}
	if (command === "check") {
		if (name !== undefined) throw new UsageError("--name is only valid on migrate create");
		return;
	}
	if (command === "doctor") {
		if (name !== undefined) throw new UsageError("--name is only valid on migrate create");
		if (offline) throw new UsageError("--offline is only valid on check");
		return;
	}
	throw new UsageError(`unknown command ${command}`);
}

function canonicalCommand(parsed: ParsedArgs): string {
	return parsed.subcommand !== undefined ? `migrate ${parsed.subcommand}` : parsed.command;
}

async function dispatch(parsed: ParsedArgs): Promise<CommandOutput> {
	if (parsed.command === "init") {
		const { execute } = await import("./commands/init.ts");
		return execute(parsed.dialect);
	}
	if (parsed.command === "check") {
		const { execute } = await import("./commands/check.ts");
		return execute(parsed.config, parsed.offline);
	}
	if (parsed.command === "doctor") {
		const { execute } = await import("./commands/doctor.ts");
		return execute(parsed.config);
	}
	if (parsed.subcommand === "create") {
		const { execute } = await import("./commands/migrate-create.ts");
		return execute(parsed.config, parsed.name as string);
	}
	if (parsed.subcommand === "apply") {
		const { execute } = await import("./commands/migrate-apply.ts");
		return execute(parsed.config);
	}
	const { execute } = await import("./commands/migrate-status.ts");
	return execute(parsed.config);
}

async function runCli(argv: string[]): Promise<number> {
	let parsed: ParsedArgs;
	try {
		parsed = parseArgs(argv);
		validate(parsed);
	} catch (error) {
		if (error instanceof UsageError) {
			process.stderr.write(`error: ${error.message}\n\n${USAGE}`);
			return 2;
		}
		throw error;
	}

	let output: CommandOutput;
	try {
		const nodeFinding = nodeUnsupportedFinding(process.version);
		if (nodeFinding !== null && parsed.command !== "doctor") {
			output = {
				envelope: {
					ok: false,
					command: canonicalCommand(parsed),
					findings: [findingFromError(nodeFinding)],
					info: {},
				},
				okLine: "",
			};
		} else {
			output = await dispatch(parsed);
		}
	} catch (error) {
		if (error instanceof UsageError) {
			process.stderr.write(`error: ${error.message}\n\n${USAGE}`);
			return 2;
		}
		if (isKerfletError(error)) {
			output = {
				envelope: {
					ok: false,
					command: canonicalCommand(parsed),
					findings: [findingFromError(error)],
					info: {},
				},
				okLine: "",
			};
		} else {
			process.stderr.write(
				`unexpected error: ${error instanceof Error ? (error.stack ?? error.message) : String(error)}\n`,
			);
			return 70;
		}
	}

	if (parsed.json) printJson(output.envelope);
	else printHuman(output);
	return output.envelope.ok && output.envelope.findings.length === 0 ? 0 : 1;
}

const exitCode = await runCli(process.argv.slice(2));
process.exitCode = exitCode;

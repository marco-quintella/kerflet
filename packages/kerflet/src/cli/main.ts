#!/usr/bin/env node
import { findingFromError, isKerfletError } from "../errors.ts";
import { parseArgs, USAGE, UsageError, type ParsedArgs } from "./args.ts";
import { execute as checkCommand } from "./commands/check.ts";
import { execute as doctorCommand, nodeUnsupportedFinding } from "./commands/doctor.ts";
import { execute as migrateApplyCommand } from "./commands/migrate-apply.ts";
import { execute as migrateCreateCommand } from "./commands/migrate-create.ts";
import { execute as migrateStatusCommand } from "./commands/migrate-status.ts";
import { printHuman, printJson, type CommandOutput } from "./output.ts";
import { isValidMigrationName } from "../migrate/files.ts";

function validate(parsed: ParsedArgs): void {
	const { command, subcommand, offline, name } = parsed;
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
		if (nodeFinding !== null) {
			output = {
				envelope: {
					ok: false,
					command: parsed.command,
					findings: [findingFromError(nodeFinding)],
					info: {},
				},
				okLine: "",
			};
		} else if (parsed.command === "check") {
			output = await checkCommand(parsed.config, parsed.offline);
		} else if (parsed.command === "doctor") {
			output = await doctorCommand(parsed.config);
		} else if (parsed.subcommand === "create") {
			output = await migrateCreateCommand(parsed.config, parsed.name as string);
		} else if (parsed.subcommand === "apply") {
			output = await migrateApplyCommand(parsed.config);
		} else {
			output = await migrateStatusCommand(parsed.config);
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
					command: parsed.command,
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

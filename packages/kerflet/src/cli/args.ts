export class UsageError extends Error {}

export interface ParsedArgs {
	readonly command: string;
	readonly subcommand?: string;
	readonly json: boolean;
	readonly offline: boolean;
	readonly config?: string;
	readonly name?: string;
	readonly dialect?: string;
}

export const USAGE = `kerflet - the agent-friendly TypeScript ORM

Usage:
  kerflet init [--dialect sqlite|postgres] [--json]
  kerflet check [--offline] [--json] [--config <path>]
  kerflet migrate create --name <slug> [--json] [--config <path>]
  kerflet migrate apply [--json] [--config <path>]
  kerflet migrate status [--json] [--config <path>]
  kerflet doctor [--json] [--config <path>]

Exit codes: 0 ok, 1 findings, 2 bad usage, 70 unexpected error
`;

export function parseArgs(argv: string[]): ParsedArgs {
	const positionals: string[] = [];
	let json = false;
	let offline = false;
	let config: string | undefined;
	let name: string | undefined;
	let dialect: string | undefined;

	for (let index = 0; index < argv.length; index += 1) {
		const token = argv[index] as string;
		if (token.startsWith("--")) {
			const flag = token.slice(2);
			if (flag === "json") {
				json = true;
			} else if (flag === "offline") {
				offline = true;
			} else if (flag === "config" || flag === "name" || flag === "dialect") {
				const value = argv[index + 1];
				if (value === undefined || value.startsWith("--")) {
					throw new UsageError(`flag --${flag} needs a value`);
				}
				index += 1;
				if (flag === "config") config = value;
				else if (flag === "name") name = value;
				else dialect = value;
			} else {
				throw new UsageError(`unknown flag --${flag}`);
			}
		} else {
			positionals.push(token);
		}
	}

	const command = positionals[0];
	if (command === undefined) throw new UsageError("missing command");
	const isMigrate = command === "migrate";
	const subcommand = isMigrate ? positionals[1] : undefined;
	if (isMigrate && subcommand === undefined) throw new UsageError("missing migrate subcommand");
	const extra = positionals.slice(isMigrate ? 2 : 1);
	if (extra.length > 0) throw new UsageError(`unexpected argument ${extra[0]}`);
	return {
		command,
		...(subcommand !== undefined ? { subcommand } : {}),
		json,
		offline,
		...(config !== undefined ? { config } : {}),
		...(name !== undefined ? { name } : {}),
		...(dialect !== undefined ? { dialect } : {}),
	};
}

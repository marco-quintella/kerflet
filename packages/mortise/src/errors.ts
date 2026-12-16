export type MortiseErrorCode =
	| "MTS1001"
	| "MTS1002"
	| "MTS1003"
	| "MTS1004"
	| "MTS1005"
	| "MTS1006"
	| "MTS1007"
	| "MTS1008"
	| "MTS3001"
	| "MTS3002"
	| "MTS3003"
	| "MTS3004"
	| "MTS3005"
	| "MTS3006"
	| "MTS3007"
	| "MTS3008"
	| "MTS3009"
	| "MTS4001"
	| "MTS4002"
	| "MTS4003"
	| "MTS4004"
	| "MTS4005"
	| "MTS4006"
	| "MTS4007"
	| "MTS4008"
	| "MTS4009"
	| "MTS5001"
	| "MTS5002"
	| "MTS5003"
	| "MTS5004";

export const ERROR_MESSAGES: Record<MortiseErrorCode, string> = {
	MTS1001: "duplicate column name",
	MTS1002: "foreign key target not found",
	MTS1003: "index column not found",
	MTS1004: "default does not match column type",
	MTS1005: "table needs exactly one id column",
	MTS1006: "json column needs a parser",
	MTS1007: "invalid identifier",
	MTS1008: "foreign key type mismatch",
	MTS3001: "migration numbering has a gap",
	MTS3002: "applied migration was edited",
	MTS3003: "database is ahead of the repo",
	MTS3004: "pending migrations",
	MTS3005: "change needs a hand-written migration",
	MTS3006: "database differs from schema",
	MTS3007: "no schema change",
	MTS3008: "migration precondition failed",
	MTS3009: "migration failed",
	MTS4001: "empty where clause",
	MTS4002: "nested with is not supported",
	MTS4003: "nested transaction",
	MTS4004: "row failed schema parse",
	MTS4005: "value failed validation",
	MTS4006: "empty update data",
	MTS4007: "constraint failed",
	MTS4008: "client used inside a transaction",
	MTS4009: "query failed",
	MTS5001: "config file not found",
	MTS5002: "config is invalid",
	MTS5003: "database not reachable",
	MTS5004: "schema module failed to load",
};

export const DEFAULT_HINTS: Partial<Record<MortiseErrorCode, string>> = {
	MTS1001: "Rename or remove one column.",
	MTS1002: "Pass the name of a table defined in the schema.",
	MTS1003: "Fix the column name or add the column.",
	MTS1004: "Use a value of the column kind, or remove .default().",
	MTS1005: "Add id: id.integer() or id: id.uuid().",
	MTS1006: "Pass a parser: json(parseValue).",
	MTS1007: "Rename it to match [a-z_][a-zA-Z0-9_]*.",
	MTS1008: "Use integer() for integer ids and text() for uuid ids.",
	MTS3001: "Renumber the newer files to close the gap.",
	MTS3002: "Restore the file. Put new changes in a new migration.",
	MTS3003: "Restore the missing file or point at the right database.",
	MTS3004: "mortise migrate apply",
	MTS3005: "Write migrations/NNNN_<slug>.sql yourself, then run mortise check.",
	MTS3006: "mortise migrate create --name <slug>",
	MTS3007: "Edit the schema first.",
	MTS3008: "Add .default(), use .nullable(), or backfill in a second migration.",
	MTS3009: "Fix the SQL in the named file.",
	MTS4001: "Add a condition: where: { id }.",
	MTS4002: "Load the second level with its own query.",
	MTS4003: "Keep one transaction() call and pass tx down.",
	MTS4004: "Fix the data or the schema.",
	MTS4005: "Pass a value of the column kind.",
	MTS4006: "Pass at least one column in data.",
	MTS4007: "Read the constraint named in detail.",
	MTS4008: "Call the query on tx instead of db.",
	MTS4009: "Check the SQL statement and its parameters.",
	MTS5001: "Create mortise.config.ts or pass --config <path>.",
	MTS5002: "Fix the field named in detail.",
	MTS5003: "Check the database path and its directory permissions.",
	MTS5004: "Fix the error named in detail.",
};

export const DOCS_BASE = "https://github.com/marco-quintella/mortise/blob/main/docs/errors.md";

export function docsUrl(code: string): string {
	return `${DOCS_BASE}#${code.toLowerCase()}`;
}

export interface MortiseErrorInit {
	code: MortiseErrorCode;
	detail?: readonly string[];
	hint?: string;
	file?: string;
	line?: number;
	cause?: unknown;
}

export interface SerializedFinding {
	code: string;
	severity: "error";
	message: string;
	detail: string[];
	hint: string;
	docs: string;
	file?: string;
	line?: number;
}

export class MortiseError extends Error {
	readonly code: MortiseErrorCode;
	readonly detail: readonly string[];
	readonly hint: string;
	readonly docs: string;
	readonly file: string | undefined;
	readonly line: number | undefined;

	constructor(init: MortiseErrorInit) {
		super(ERROR_MESSAGES[init.code], init.cause !== undefined ? { cause: init.cause } : undefined);
		this.name = "MortiseError";
		this.code = init.code;
		this.detail = init.detail ?? [];
		this.hint = init.hint ?? DEFAULT_HINTS[init.code] ?? "";
		this.docs = docsUrl(init.code);
		this.file = init.file;
		this.line = init.line;
	}

	toJSON(): SerializedFinding {
		return findingFromError(this);
	}
}

export function fail(
	code: MortiseErrorCode,
	options: Omit<MortiseErrorInit, "code"> = {},
): MortiseError {
	return new MortiseError({ code, ...options });
}

export function isMortiseError(error: unknown): error is MortiseError {
	return error instanceof MortiseError;
}

export function findingFromError(error: MortiseError): SerializedFinding {
	const finding: SerializedFinding = {
		code: error.code,
		severity: "error",
		message: error.message,
		detail: [...error.detail],
		hint: error.hint,
		docs: error.docs,
	};
	if (error.file !== undefined) finding.file = error.file;
	if (error.line !== undefined) finding.line = error.line;
	return finding;
}

export function formatValue(value: unknown): string {
	if (typeof value === "string") return JSON.stringify(value);
	if (typeof value === "bigint") return `${value.toString()}n`;
	if (value instanceof Date) return `Date(${value.getTime()})`;
	try {
		const text = JSON.stringify(value);
		if (text === undefined) return String(value);
		return text.length > 80 ? `${text.slice(0, 77)}...` : text;
	} catch {
		return String(value);
	}
}

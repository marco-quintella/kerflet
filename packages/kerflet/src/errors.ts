export type KerfletErrorCode =
	| "KRF1001"
	| "KRF1002"
	| "KRF1003"
	| "KRF1004"
	| "KRF1005"
	| "KRF1006"
	| "KRF1007"
	| "KRF1008"
	| "KRF1009"
	| "KRF1010"
	| "KRF3001"
	| "KRF3002"
	| "KRF3003"
	| "KRF3004"
	| "KRF3005"
	| "KRF3006"
	| "KRF3007"
	| "KRF3008"
	| "KRF3009"
	| "KRF3010"
	| "KRF4001"
	| "KRF4002"
	| "KRF4003"
	| "KRF4004"
	| "KRF4005"
	| "KRF4006"
	| "KRF4007"
	| "KRF4008"
	| "KRF4009"
	| "KRF5001"
	| "KRF5002"
	| "KRF5003"
	| "KRF5004"
	| "KRF5005";

export const ERROR_MESSAGES: Record<KerfletErrorCode, string> = {
	KRF1001: "duplicate name",
	KRF1002: "foreign key target not found",
	KRF1003: "index column not found",
	KRF1004: "default does not match column type",
	KRF1005: "table needs exactly one id column",
	KRF1006: "json column needs a parser",
	KRF1007: "invalid identifier",
	KRF1008: "foreign key type mismatch",
	KRF1009: "schema key does not match table name",
	KRF1010: "duplicate index name",
	KRF3001: "migration numbering has a gap",
	KRF3002: "applied migration was edited",
	KRF3003: "database is ahead of the repo",
	KRF3004: "pending migrations",
	KRF3005: "change needs a hand-written migration",
	KRF3006: "database differs from schema",
	KRF3007: "no schema change",
	KRF3008: "migration precondition failed",
	KRF3009: "migration failed",
	KRF3010: "migration file could not be written",
	KRF4001: "empty where clause",
	KRF4002: "relation nesting is too deep",
	KRF4003: "nested transaction",
	KRF4004: "row failed schema parse",
	KRF4005: "value failed validation",
	KRF4006: "empty update data",
	KRF4007: "constraint failed",
	KRF4008: "client used inside a transaction",
	KRF4009: "query failed",
	KRF5001: "config file not found",
	KRF5002: "config is invalid",
	KRF5003: "database not reachable",
	KRF5004: "schema module failed to load",
	KRF5005: "unsupported Node.js version",
};

export const DEFAULT_HINTS: Partial<Record<KerfletErrorCode, string>> = {
	KRF1001: "Rename or remove the duplicate column or table.",
	KRF1002: "Pass the name of a table defined in the schema.",
	KRF1003: "Fix the column name or add the column.",
	KRF1004: "Use a value of the column kind, or remove .default().",
	KRF1005: "Add id: id.integer() or id: id.uuid().",
	KRF1006: "Pass a parser: json(parseValue).",
	KRF1007: "Rename it to match [a-z_][a-zA-Z0-9_]*.",
	KRF1008: "Use integer() for integer ids and text() for uuid ids.",
	KRF1009: "Use the table name as the defineSchema key.",
	KRF1010: "Rename the index or table so SQLite names are unique case-insensitively.",
	KRF3001: "Renumber the newer files to close the gap, or fix the file name.",
	KRF3002: "Restore the file. Put new changes in a new migration.",
	KRF3003: "Restore the missing file or point at the right database.",
	KRF3004: "kerflet migrate apply",
	KRF3005: "Write migrations/NNNN_<slug>.sql yourself, then run kerflet check.",
	KRF3006: "kerflet migrate create --name <slug>",
	KRF3007: "Edit the schema first.",
	KRF3008: "Add .default(), use .nullable(), or backfill in a second migration.",
	KRF3009: "Fix the SQL in the named file.",
	KRF3010: "Check write permissions and the migrations directory path.",
	KRF4001: "Add a condition: where: { id }.",
	KRF4002: "with loads up to two relation levels per query; load deeper relations with their own query.",
	KRF4003: "Inside a transaction callback, use tx.transaction() for a savepoint instead of db.transaction().",
	KRF4004: "Fix the data or the schema.",
	KRF4005: "Pass a value of the column kind.",
	KRF4006: "Pass at least one column in data.",
	KRF4007: "Read the constraint named in detail.",
	KRF4008: "Call the query on tx instead of db.",
	KRF4009: "Check the SQL statement and its parameters.",
	KRF5001: "Create kerflet.config.ts or pass --config <path>.",
	KRF5002: "Fix the field named in detail.",
	KRF5003: "Check the database path and its directory permissions.",
	KRF5004: "Fix the error named in detail.",
	KRF5005: "Use Node 22.18+ on the 22 line, or Node 24+, and rerun.",
};

export const DOCS_BASE = "https://github.com/marco-quintella/kerflet/blob/main/docs/errors.md";

export function docsUrl(code: string): string {
	return `${DOCS_BASE}#${code.toLowerCase()}`;
}

export interface KerfletErrorInit {
	code: KerfletErrorCode;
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

export class KerfletError extends Error {
	readonly code: KerfletErrorCode;
	readonly detail: readonly string[];
	readonly hint: string;
	readonly docs: string;
	readonly file: string | undefined;
	readonly line: number | undefined;

	constructor(init: KerfletErrorInit) {
		super(ERROR_MESSAGES[init.code], init.cause !== undefined ? { cause: init.cause } : undefined);
		this.name = "KerfletError";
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
	code: KerfletErrorCode,
	options: Omit<KerfletErrorInit, "code"> = {},
): KerfletError {
	return new KerfletError({ code, ...options });
}

export function isKerfletError(error: unknown): error is KerfletError {
	return error instanceof KerfletError;
}

export function findingFromError(error: KerfletError): SerializedFinding {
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

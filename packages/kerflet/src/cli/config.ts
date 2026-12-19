import { existsSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import type { Dialect } from "../driver.ts";
import { fail, isKerfletError, type KerfletError } from "../errors.ts";
import { nextImportStamp } from "../schema/import-stamp.ts";

export interface ResolvedConfig {
	readonly configPath: string;
	readonly schemaPath: string;
	readonly databasePath: string;
	readonly migrationsDir: string;
	readonly dialect: Dialect;
}

export interface ConfigLoadResult {
	readonly resolved?: ResolvedConfig;
	readonly findings: KerfletError[];
}

const KNOWN_FIELDS = ["schema", "database", "migrations", "dialect"] as const;

function canonicalPath(target: string): string {
	const missing: string[] = [];
	let current = target;
	while (!existsSync(current)) {
		const parent = dirname(current);
		if (parent === current) break;
		missing.unshift(basename(current));
		current = parent;
	}
	const base = existsSync(current) ? realpathSync.native(current) : current;
	return resolve(base, ...missing);
}

function isInside(root: string, candidate: string): boolean {
	const rel = relative(root, candidate);
	return rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
}

function escapesRoot(label: string, raw: string, root: string): KerfletError {
	return fail("KRF5002", {
		detail: [`${label} must stay inside the project root`, `root ${root}`, `received ${raw}`],
		hint: "Keep --config and the schema, database, and migrations fields inside the directory you run kerflet from.",
	});
}

function isPostgresUrl(value: string): boolean {
	return value.startsWith("postgres://") || value.startsWith("postgresql://");
}

export async function loadConfig(configFlag?: string): Promise<ConfigLoadResult> {
	const root = canonicalPath(resolve(process.cwd()));
	const configPath = resolve(root, configFlag ?? "kerflet.config.ts");
	if (!isInside(root, canonicalPath(configPath))) {
		return { findings: [escapesRoot("--config", configFlag ?? "", root)] };
	}
	if (!existsSync(configPath)) {
		return { findings: [fail("KRF5001", { detail: [configPath] })] };
	}
	let module: Record<string, unknown>;
	try {
		module = (await import(`${pathToFileURL(configPath).href}?v=${nextImportStamp()}`)) as Record<
			string,
			unknown
		>;
	} catch (error) {
		if (isKerfletError(error)) return { findings: [error] };
		return {
			findings: [
				fail("KRF5002", {
					detail: [configPath, error instanceof Error ? error.message : String(error)],
				}),
			],
		};
	}
	const raw = module.default;
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
		return {
			findings: [fail("KRF5002", { detail: ["default export must be defineConfig({ ... })"] })],
		};
	}
	for (const key of Object.keys(raw)) {
		if (!(KNOWN_FIELDS as readonly string[]).includes(key)) {
			return {
				findings: [
					fail("KRF5002", {
						detail: [`unknown field ${key}`, `known fields ${KNOWN_FIELDS.join(", ")}`],
					}),
				],
			};
		}
	}
	const fields: Partial<Record<Exclude<(typeof KNOWN_FIELDS)[number], "dialect">, string>> = {};
	for (const key of ["schema", "database", "migrations"] as const) {
		const value = (raw as Record<string, unknown>)[key];
		if (value === undefined) continue;
		if (typeof value !== "string" || value.trim() === "") {
			return {
				findings: [
					fail("KRF5002", {
						detail: [`field ${key} must be a non-empty string`, `received ${typeof value}`],
					}),
				],
			};
		}
		fields[key] = value;
	}
	const rawDialect = (raw as Record<string, unknown>).dialect;
	if (rawDialect !== undefined && rawDialect !== "sqlite" && rawDialect !== "postgres") {
		return {
			findings: [
				fail("KRF5002", {
					detail: ["field dialect must be sqlite or postgres", `received ${JSON.stringify(rawDialect)}`],
				}),
			],
		};
	}
	const dialect: Dialect = rawDialect === "postgres" ? "postgres" : "sqlite";
	const dir = dirname(configPath);
	const schemaPath = resolve(dir, fields.schema ?? "./src/db/schema.ts");
	const defaultDatabase = dialect === "postgres" ? "" : "./data/app.db";
	const databaseRaw = fields.database ?? defaultDatabase;
	if (dialect === "postgres" && databaseRaw === "") {
		return {
			findings: [
				fail("KRF5002", {
					detail: ["field database must be a postgres:// or postgresql:// URL when dialect is postgres"],
				}),
			],
		};
	}
	if (dialect === "postgres" && !isPostgresUrl(databaseRaw)) {
		return {
			findings: [
				fail("KRF5002", {
					detail: ["field database must be a postgres:// or postgresql:// URL", `received ${databaseRaw}`],
				}),
			],
		};
	}
	const databasePath =
		dialect === "postgres"
			? databaseRaw
			: databaseRaw === ":memory:"
				? ":memory:"
				: resolve(dir, databaseRaw);
	const migrationsDir = resolve(dir, fields.migrations ?? "./migrations");
	const rawValues: [string, string, string | undefined][] = [
		["schema", schemaPath, fields.schema ?? "./src/db/schema.ts"],
		["database", databasePath, fields.database],
		["migrations", migrationsDir, fields.migrations ?? "./migrations"],
	];
	for (const [label, candidate, rawValue] of rawValues) {
		if (dialect === "sqlite" && label === "database") {
			if (candidate !== ":memory:" && !isInside(root, canonicalPath(candidate))) {
				return { findings: [escapesRoot(`field ${label}`, rawValue ?? "", root)] };
			}
			continue;
		}
		if (label === "database") continue;
		if (!isInside(root, canonicalPath(candidate))) {
			return { findings: [escapesRoot(`field ${label}`, rawValue ?? "", root)] };
		}
	}
	return {
		resolved: {
			configPath,
			schemaPath,
			databasePath,
			migrationsDir,
			dialect,
		},
		findings: [],
	};
}

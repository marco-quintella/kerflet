import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { diffModels } from "../packages/kerflet/src/migrate/diff.ts";
import { emitMigrationSql } from "../packages/kerflet/src/migrate/emit.ts";
import { emptySchemaModel, type SchemaModel } from "../packages/kerflet/src/schema/model.ts";
import { openSqliteDriver, type Driver } from "../packages/kerflet/src/sqlite/driver.ts";
import type { Schema } from "../packages/kerflet/src/schema/define.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = resolve(HERE, "..");
export const EXAMPLE_DIR = join(REPO_ROOT, "examples", "todo-sqlite");
export const CLI_PATH = join(REPO_ROOT, "packages", "kerflet", "dist", "cli", "main.js");
const TEMP_ROOT = join(EXAMPLE_DIR, "data");

export const DEFAULT_SCHEMA = `import { boolean, defineSchema, enumOf, id, index, integer, json, table, text, timestamp } from "@mq-dev/kerflet/schema";

interface PostMeta {
	tags: string[];
}

const parsePostMeta = (raw: unknown): PostMeta => {
	if (typeof raw !== "object" || raw === null || !Array.isArray((raw as { tags?: unknown }).tags)) {
		throw new Error("post meta must be { tags: string[] }");
	}
	return raw as PostMeta;
};

export const users = table("users", {
	id: id.integer(),
	email: text().unique(),
	name: text(),
	bio: text().nullable(),
	role: enumOf("admin", "member").default("member"),
	createdAt: timestamp().defaultNow(),
});

export const posts = table(
	"posts",
	{
		id: id.uuid(),
		authorId: integer().references("users", { onDelete: "cascade" }),
		title: text(),
		views: integer().default(0),
		published: boolean().default(false),
		meta: json(parsePostMeta).nullable(),
		createdAt: timestamp().defaultNow(),
	},
	[index("posts_author_created_idx", ["authorId", "createdAt"])],
);

export default defineSchema({ users, posts });
`;

export const DEFAULT_CONFIG = `import { defineConfig } from "@mq-dev/kerflet/config";

export default defineConfig({
	schema: "./src/db/schema.ts",
	database: "./data/app.db",
	migrations: "./migrations",
});
`;

export interface CliResult {
	readonly status: number;
	readonly stdout: string;
	readonly stderr: string;
}

export interface TempProject {
	readonly dir: string;
	readonly schemaPath: string;
	readonly configPath: string;
	readonly migrationsDir: string;
	readonly databasePath: string;
	writeSchema(source: string): void;
	writeConfig(source?: string): void;
	writeMigration(fileName: string, sql: string): void;
	cli(args: readonly string[], extraEnv?: Record<string, string>): CliResult;
	cleanup(): void;
}

export function makeTempProject(
	options: { schema?: string; config?: string; migrations?: Record<string, string> } = {},
): TempProject {
	mkdirSync(TEMP_ROOT, { recursive: true });
	const dir = mkdtempSync(join(TEMP_ROOT, "tmp-"));
	const schemaPath = join(dir, "src", "db", "schema.ts");
	const configPath = join(dir, "kerflet.config.ts");
	const migrationsDir = join(dir, "migrations");
	const databasePath = join(dir, "data", "app.db");
	mkdirSync(dirname(schemaPath), { recursive: true });
	writeFileSync(schemaPath, options.schema ?? DEFAULT_SCHEMA, "utf8");
	writeFileSync(configPath, options.config ?? DEFAULT_CONFIG, "utf8");
	mkdirSync(migrationsDir, { recursive: true });
	for (const [name, sql] of Object.entries(options.migrations ?? {})) {
		writeFileSync(join(migrationsDir, name), sql, "utf8");
	}
	return {
		dir,
		schemaPath,
		configPath,
		migrationsDir,
		databasePath,
		writeSchema(source: string): void {
			writeFileSync(schemaPath, source, "utf8");
		},
		writeConfig(source: string = DEFAULT_CONFIG): void {
			writeFileSync(configPath, source, "utf8");
		},
		writeMigration(fileName: string, sql: string): void {
			mkdirSync(migrationsDir, { recursive: true });
			writeFileSync(join(migrationsDir, fileName), sql, "utf8");
		},
		cli(args: readonly string[], extraEnv: Record<string, string> = {}): CliResult {
			const result = spawnSync(process.execPath, [CLI_PATH, ...args], {
				cwd: dir,
				encoding: "utf8",
				env: { ...process.env, NO_COLOR: "1", ...extraEnv },
			});
			if (result.error !== undefined) throw result.error;
			return {
				status: result.status ?? -1,
				stdout: result.stdout ?? "",
				stderr: result.stderr ?? "",
			};
		},
		cleanup(): void {
			rmSync(dir, { recursive: true, force: true });
		},
	};
}

export interface JsonEnvelope {
	ok: boolean;
	command: string;
	findings: Array<{
		code: string;
		severity: string;
		message: string;
		detail: string[];
		hint: string;
		docs: string;
		file?: string;
		line?: number;
	}>;
	info: Record<string, unknown>;
}

export function parseEnvelope(stdout: string): JsonEnvelope {
	return JSON.parse(stdout) as JsonEnvelope;
}

export function findCode(envelope: JsonEnvelope, code: string): JsonEnvelope["findings"][number] {
	const finding = envelope.findings.find((item) => item.code === code);
	if (finding === undefined) {
		throw new Error(`code ${code} not found in findings: ${JSON.stringify(envelope.findings)}`);
	}
	return finding;
}

export function createDatabaseFromSchema(databasePath: string, model: SchemaModel): void {
	const diff = diffModels(emptySchemaModel(), model);
	const sql = emitMigrationSql(diff, model);
	const driver = openSqliteDriver(databasePath);
	try {
		driver.exec(sql);
	} finally {
		driver.close();
	}
}

export interface CountingDriver {
	readonly driver: Driver;
	readonly log: string[];
	readonly queries: string[];
}

export function countingDriver(inner: Driver): CountingDriver {
	const log: string[] = [];
	const queries: string[] = [];
	const driver: Driver = {
		dialect: inner.dialect,
		exec(sql) {
			log.push(`exec:${sql}`);
			inner.exec(sql);
		},
		all(sql, params) {
			log.push(`all:${sql}`);
			queries.push(sql);
			return inner.all(sql, params);
		},
		get(sql, params) {
			log.push(`get:${sql}`);
			queries.push(sql);
			return inner.get(sql, params);
		},
		run(sql, params) {
			log.push(`run:${sql}`);
			queries.push(sql);
			return inner.run(sql, params);
		},
		close() {
			inner.close();
		},
	};
	return { driver, log, queries };
}

export function schemaModelOf(schema: Schema<any>): SchemaModel {
	return schema.model;
}

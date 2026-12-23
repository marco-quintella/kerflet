import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import type { Dialect } from "../../driver.ts";
import { KerfletError, findingFromError, isKerfletError } from "../../errors.ts";
import { runCheck } from "../../check/run-check.ts";
import { createMigration } from "../../migrate/create.ts";
import { toInfo, type CommandOutput } from "../output.ts";

const SCHEMA_SOURCE = `import { boolean, defineSchema, id, table, text, timestamp } from "@mq-dev/kerflet/schema";

const notes = table("notes", {
	id: id.integer(),
	title: text(),
	done: boolean().default(false),
	createdAt: timestamp().defaultNow(),
});

export default defineSchema({ notes });
`;

function configSource(dialect: Dialect): string {
	if (dialect === "postgres") {
		return `import { defineConfig } from "@mq-dev/kerflet/config";

export default defineConfig({
	schema: "./src/db/schema.ts",
	database: process.env.DATABASE_URL ?? "postgres://localhost:5432/kerflet",
	migrations: "./migrations",
	dialect: "postgres",
});
`;
	}
	return `import { defineConfig } from "@mq-dev/kerflet/config";

export default defineConfig({
	schema: "./src/db/schema.ts",
	database: "./data/app.db",
	migrations: "./migrations",
	dialect: "sqlite",
});
`;
}

export async function execute(dialectArg?: string): Promise<CommandOutput> {
	const command = "init";
	const dialect: Dialect = dialectArg === "postgres" ? "postgres" : "sqlite";
	const cwd = process.cwd();
	let entries: string[];
	try {
		entries = readdirSync(cwd);
	} catch (error) {
		return {
			envelope: {
				ok: false,
				command,
				findings: [
					findingFromError(
						isKerfletError(error)
							? error
							: new (await import("../../errors.ts")).KerfletError({
									code: "KRF5003",
									detail: [cwd],
								}),
					),
				],
				info: { files: [], dialect },
			},
			okLine: "",
		};
	}
	if (entries.length > 0) {
		return {
			envelope: {
				ok: false,
				command,
				findings: [
					findingFromError(
						new KerfletError({
							code: "KRF5002",
							detail: ["target directory is not empty", cwd],
							hint: "Run kerflet init in an empty directory.",
						}),
					),
				],
				info: { fresh: false, dialect },
			},
			okLine: "",
		};
	}
	const configPath = join(cwd, "kerflet.config.ts");
	const schemaDir = join(cwd, "src", "db");
	const schemaPath = join(schemaDir, "schema.ts");
	const migrationsDir = join(cwd, "migrations");
	try {
		mkdirSync(schemaDir, { recursive: true });
		writeFileSync(configPath, configSource(dialect), "utf8");
		writeFileSync(schemaPath, SCHEMA_SOURCE, "utf8");
	} catch (error) {
		return {
			envelope: {
				ok: false,
				command,
				findings: [
					findingFromError(
						new KerfletError({
							code: "KRF5003",
							detail: [cwd, error instanceof Error ? error.message : String(error)],
						}),
					),
				],
				info: { fresh: false, dialect },
			},
			okLine: "",
		};
	}
	try {
		const created = await createMigration({
			schemaPath,
			migrationsDir,
			name: "init",
			dialect,
		});
		if (created.findings.length > 0) {
			return {
				envelope: {
					ok: false,
					command,
					findings: created.findings.map(findingFromError),
					info: toInfo({ ...created.info, dialect }),
				},
				okLine: "",
			};
		}
		const check = await runCheck({
			schemaPath,
			databasePath:
				dialect === "postgres"
					? "postgres://localhost:5432/kerflet"
					: join(cwd, "data", "app.db"),
			migrationsDir,
			offline: true,
			dialect,
		});
		if (!check.ok) {
			return {
				envelope: {
					ok: false,
					command,
					findings: check.findings,
					info: toInfo({ ...check.info, dialect }),
				},
				okLine: "",
			};
		}
		const files = ["kerflet.config.ts", "src/db/schema.ts", created.info.file].map((file) =>
			file.split(sep).join("/"),
		);
		return {
			envelope: {
				ok: true,
				command,
				findings: [],
				info: toInfo({ dialect, files, migration: created.info.file }),
			},
			lines: [
				`schema   ${relative(cwd, schemaPath).split(sep).join("/")}`,
				`migration ${created.info.file}`,
				`dialect  ${dialect}`,
			],
			okLine: `created ${files.join(", ")}`,
		};
	} catch (error) {
		if (isKerfletError(error)) {
			return {
				envelope: {
					ok: false,
					command,
					findings: [findingFromError(error)],
					info: { dialect },
				},
				okLine: "",
			};
		}
		throw error;
	}
}

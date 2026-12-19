import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { createMigration } from "../../packages/kerflet/src/migrate/create.ts";
import { diffModels, formatDriftLine } from "../../packages/kerflet/src/migrate/diff.ts";
import { emitMigrationSql } from "../../packages/kerflet/src/migrate/emit.ts";
import { applyMigrations } from "../../packages/kerflet/src/migrate/apply.ts";
import { migrationStatus } from "../../packages/kerflet/src/migrate/status.ts";
import { loadMigrationFiles } from "../../packages/kerflet/src/migrate/files.ts";
import { emptySchemaModel } from "../../packages/kerflet/src/schema/model.ts";
import { openSqliteDriver } from "../../packages/kerflet/src/sqlite/driver.ts";
import { introspectModel } from "../../packages/kerflet/src/sqlite/introspect.ts";
import { createDatabaseFromSchema, DEFAULT_SCHEMA, findCode, makeTempProject, parseEnvelope } from "../helpers.ts";
import { boolean, defineSchema, enumOf, id, index, integer, table, text, timestamp } from "../../packages/kerflet/src/schema/index.ts";

function line(label: string, subject: string, detail: string): string {
	return `${label.padEnd(16)}${subject.padEnd(18)}(${detail})`;
}

const baseSchema = defineSchema({
	users: table("users", {
		id: id.integer(),
		email: text().unique(),
		name: text(),
		role: enumOf("admin", "member").default("member"),
		createdAt: timestamp().defaultNow(),
	}),
});

describe("migration planner", () => {
	it("rejects invalid migration names before writing a file", async () => {
		const project = makeTempProject();
		try {
			for (const name of ["../escape", "add bio", "x/../pwn", "a".repeat(65)]) {
				const result = await createMigration({
					schemaPath: project.schemaPath,
					migrationsDir: project.migrationsDir,
					name,
				});
				const finding = result.findings.find((item) => item.code === "KRF3001");
				expect(finding?.detail.join(" "), name).toContain("invalid migration name");
			}
			expect(existsSync(join(project.dir, "escape.sql"))).toBe(false);
			expect(existsSync(join(project.dir, "pwn.sql"))).toBe(false);
		} finally {
			project.cleanup();
		}
	});

	it("rejects migration file slugs longer than 64 characters", () => {
		const project = makeTempProject();
		try {
			mkdirSync(project.migrationsDir, { recursive: true });
			writeFileSync(
				join(project.migrationsDir, `0001_${"a".repeat(65)}.sql`),
				'CREATE TABLE "t" ("id" integer primary key);\n',
				"utf8",
			);
			const loaded = loadMigrationFiles(project.migrationsDir);
			expect(loaded.files).toEqual([]);
			expect(loaded.findings.map((findingItem) => findingItem.code)).toContain("KRF3001");
			expect(loaded.findings[0]?.detail.join(" ")).toContain("invalid migration file name");
		} finally {
			project.cleanup();
		}
	});

	it("emits deterministic SQL for an initial schema", () => {
		const model = baseSchema.model;
		const diff = diffModels(emptySchemaModel(), model);
		expect(diff.empty).toBe(false);
		expect(diff.unsupported).toEqual([]);
		expect(diff.supported.map((op) => op.kind)).toEqual(["createTable"]);
		const first = emitMigrationSql(diff, model);
		const second = emitMigrationSql(diff, model);
		expect(first).toBe(second);
		expect(first).toBe(
			[
				'CREATE TABLE "users" (',
				'  "id" INTEGER PRIMARY KEY,',
				'  "email" KERFLET_TEXT NOT NULL,',
				'  "name" KERFLET_TEXT NOT NULL,',
				'  "role" KERFLET_TEXT_ENUM NOT NULL DEFAULT \'member\',',
				'  "createdAt" KERFLET_INT_TIME NOT NULL',
				");",
				"",
				'CREATE UNIQUE INDEX "users_email_key" ON "users" ("email");',
				"",
			].join("\n"),
		);
		expect(first).not.toContain("2026");
	});

	it("round trips schema through SQL and introspection", async () => {
		const project = makeTempProject();
		try {
			const model = emptySchemaModel();
			const schema = defineSchema({
				users: table("users", {
					id: id.integer(),
					email: text().unique(),
					bio: text().nullable(),
					role: enumOf("admin", "member").default("member"),
					createdAt: timestamp().defaultNow(),
				}),
				posts: table(
					"posts",
					{
						id: id.uuid(),
						authorId: integer().references("users", { onDelete: "cascade" }),
						title: text(),
						published: boolean().default(false),
						createdAt: timestamp().defaultNow(),
					},
					[index("posts_author_idx", ["authorId"])],
				),
			});
			void model;
			createDatabaseFromSchema(project.databasePath, schema.model);
			const driver = openSqliteDriver(project.databasePath);
			try {
				const introspected = await introspectModel(driver);
				const diff = diffModels(introspected, schema.model);
				expect(diff.drift.map(formatDriftLine)).toEqual([]);
				expect(diff.empty).toBe(true);
			} finally {
				driver.close();
			}
		} finally {
			project.cleanup();
		}
	});

	it("diffs added columns and indexes as supported ops, drops and type changes as unsupported", () => {
		const v1 = baseSchema.model;
		const v2 = defineSchema({
			users: table(
				"users",
				{
					id: id.integer(),
					email: text().unique(),
					name: text(),
					bio: text().nullable(),
					role: enumOf("admin", "member").default("member"),
					createdAt: timestamp().defaultNow(),
				},
				[index("users_name_idx", ["name"])],
			),
		}).model;
		const forward = diffModels(v1, v2);
		expect(forward.supported.map((op) => op.kind).sort()).toEqual(["addColumn", "createIndex"]);
		expect(forward.unsupported).toEqual([]);
		const sql = emitMigrationSql(forward, v2);
		expect(sql).toContain('ALTER TABLE "users" ADD COLUMN "bio" KERFLET_TEXT;');
		expect(sql).toContain('CREATE INDEX "users_name_idx" ON "users" ("name");');

		const backward = diffModels(v2, v1);
		expect(backward.supported.map((op) => op.kind)).toEqual(["dropIndex"]);
		expect(backward.unsupported.map((op) => op.kind).sort()).toEqual(["dropColumn"]);
		expect(backward.drift.map(formatDriftLine)).toEqual([
			line("extra column", "users.bio", "text, nullable"),
			line("extra index", "users_name_idx", "name"),
		]);
	});

	it("reports type and nullability changes", () => {
		const current = baseSchema.model;
		const target = defineSchema({
			users: table("users", {
				id: id.integer(),
				email: text().unique(),
				name: integer(),
				role: enumOf("admin", "member").default("member").nullable(),
				createdAt: timestamp().defaultNow(),
			}),
		}).model;
		const diff = diffModels(current, target);
		expect(diff.unsupported.map((op) => op.kind).sort()).toEqual(["nullabilityChange", "typeChange"]);
		const lines = diff.drift.map(formatDriftLine);
		expect(lines).toHaveLength(2);
		expect(lines[0]).toBe(line("type change", "users.name", "text -> integer"));
		expect(lines[1]).toBe(line("nullability", "users.role", "not null -> nullable"));
		expect(diff.supported).toEqual([]);
	});

	it("detects an unknown declared type as drift", async () => {
		const project = makeTempProject();
		try {
			const driver = openSqliteDriver(project.databasePath);
			driver.exec('CREATE TABLE "legacy" ("id" INTEGER PRIMARY KEY, "name" TEXT NOT NULL)');
			try {
				const introspected = await introspectModel(driver);
				const legacy = introspected.tables.get("legacy")!;
				expect(legacy.columns[1]?.kind).toBe("unknown");
				expect(legacy.columns[1]?.declaredType).toBe("TEXT");
			} finally {
				driver.close();
			}
		} finally {
			project.cleanup();
		}
	});
});

describe("migration create, apply and status", () => {
	it("creates one migration from a schema change and refuses when nothing changed", async () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			const first = await createMigration({ schemaPath: project.schemaPath, migrationsDir: project.migrationsDir, name: "init" });
			expect(first.findings).toEqual([]);
			expect(first.info.file.endsWith("0001_init.sql")).toBe(true);
			expect(first.info.operations).toBe(2);

			const second = await createMigration({ schemaPath: project.schemaPath, migrationsDir: project.migrationsDir, name: "again" });
			expect(second.findings[0]?.code).toBe("KRF3007");
		} finally {
			project.cleanup();
		}
	});

	it("refuses destructive, altering and rename changes with KRF3005 and write nothing", async () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			expect(project.cli(["migrate", "create", "--name", "init", "--json"]).status).toBe(0);
			// drop a column
			project.writeSchema(DEFAULT_SCHEMA.replace("	name: text(),\n", ""));
			const drop = project.cli(["migrate", "create", "--name", "drop-name", "--json"]);
			expect(drop.status).toBe(1);
			const dropEnvelope = parseEnvelope(drop.stdout);
			expect(findCode(dropEnvelope, "KRF3005").detail.join(" ")).toContain("drop column users.name");
			// rename looks like drop plus add
			project.writeSchema(DEFAULT_SCHEMA.replace("name: text(),", "displayName: text(),"));
			const rename = project.cli(["migrate", "create", "--name", "rename-name", "--json"]);
			expect(rename.status).toBe(1);
			const renameEnvelope = parseEnvelope(rename.stdout);
			const renameCodes = renameEnvelope.findings.map((finding) => finding.code);
			expect(renameCodes).toContain("KRF3005");
			expect(renameCodes).toContain("KRF3008");
			expect(loadMigrationFiles(project.migrationsDir).files).toHaveLength(1);
		} finally {
			project.cleanup();
		}
	});

	it("refuses a NOT NULL column without a static default with KRF3008 (F32 planner)", async () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			expect(project.cli(["migrate", "create", "--name", "init", "--json"]).status).toBe(0);
			project.writeSchema(
				DEFAULT_SCHEMA.replace("bio: text().nullable(),", "bio: text().nullable(),\n	nickname: text(),"),
			);
			const result = project.cli(["migrate", "create", "--name", "add-nickname", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF3008");
			expect(finding.detail.join(" ")).toContain("table users");
			expect(finding.detail.join(" ")).toContain("column nickname");
			expect(loadMigrationFiles(project.migrationsDir).files).toHaveLength(1);
		} finally {
			project.cleanup();
		}
	});

	it("applies pending files in one transaction and tracks the ledger", async () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			await createMigration({ schemaPath: project.schemaPath, migrationsDir: project.migrationsDir, name: "init" });
			const applied = await applyMigrations({ database: project.databasePath, migrations: project.migrationsDir });
			expect(applied.findings).toEqual([]);
			expect(applied.info).toEqual({ applied: ["0001_init"], totalApplied: 1 });

			const again = await applyMigrations({ database: project.databasePath, migrations: project.migrationsDir });
			expect(again.findings).toEqual([]);
			expect(again.info).toEqual({ applied: [], totalApplied: 1 });

			const status = await migrationStatus({ database: project.databasePath, migrations: project.migrationsDir });
			expect(status.info).toEqual({ applied: ["0001_init"], pending: [], unknown: [] });

			const driver = openSqliteDriver(project.databasePath);
			try {
				const ledger = driver.all("SELECT version, name, checksum, applied_at FROM _kerflet_migrations", []);
				expect(ledger).toHaveLength(1);
				expect(ledger[0]?.version).toBe(1);
				expect(String(ledger[0]?.name)).toBe("init");
				expect(String(ledger[0]?.checksum)).toMatch(/^[0-9a-f]{64}$/);
				expect(String(ledger[0]?.applied_at)).toMatch(/^\d{4}-\d{2}-\d{2}T/);
			} finally {
				driver.close();
			}
		} finally {
			project.cleanup();
		}
	});

	it("reports edited applied files with KRF3002", async () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			await createMigration({ schemaPath: project.schemaPath, migrationsDir: project.migrationsDir, name: "init" });
			await applyMigrations({ database: project.databasePath, migrations: project.migrationsDir });
			const file = loadMigrationFiles(project.migrationsDir).files[0]!;
			project.writeMigration(file.fileName, `${file.sql}\n-- edited\n`);
			const status = await migrationStatus({ database: project.databasePath, migrations: project.migrationsDir });
			expect(status.findings.map((finding) => finding.code)).toContain("KRF3002");
			const apply = await applyMigrations({ database: project.databasePath, migrations: project.migrationsDir });
			expect(apply.findings.map((finding) => finding.code)).toContain("KRF3002");
		} finally {
			project.cleanup();
		}
	});

	it("reports numbering gaps and duplicate numbers with KRF3001", () => {
		const project = makeTempProject();
		try {
			project.writeMigration("0001_a.sql", "SELECT 1;");
			project.writeMigration("0003_b.sql", "SELECT 1;");
			expect(loadMigrationFiles(project.migrationsDir).findings[0]?.code).toBe("KRF3001");
			project.writeMigration("0003_c.sql", "SELECT 1;");
			expect(loadMigrationFiles(project.migrationsDir).findings.some((f) => f.detail.join(" ").includes("duplicate"))).toBe(true);
			project.writeMigration("0002_x.sql", "SELECT 1;");
			expect(loadMigrationFiles(project.migrationsDir).findings.some((f) => f.code === "KRF3001")).toBe(true);
		} finally {
			project.cleanup();
		}
	});

	it("reports a database ahead of the repo with KRF3003", async () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			await createMigration({ schemaPath: project.schemaPath, migrationsDir: project.migrationsDir, name: "init" });
			await applyMigrations({ database: project.databasePath, migrations: project.migrationsDir });
			const driver = openSqliteDriver(project.databasePath);
			driver.run("INSERT INTO _kerflet_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)", [9, "ghost", "abc", "2026-01-01T00:00:00.000Z"]);
			driver.close();
			const status = await migrationStatus({ database: project.databasePath, migrations: project.migrationsDir });
			expect(status.findings.map((finding) => finding.code)).toContain("KRF3003");
			expect(status.info.unknown).toEqual(["0009_ghost"]);
		} finally {
			project.cleanup();
		}
	});

	it("rolls back every pending file when one fails with KRF3009 (F31)", async () => {
		const project = makeTempProject();
		try {
			project.writeMigration("0001_ok.sql", 'CREATE TABLE "t" ("id" INTEGER PRIMARY KEY, "name" KERFLET_TEXT NOT NULL);');
			project.writeMigration("0002_bad.sql", 'CREATE TABLE "u" ("id" INTEGER PRIMARY KEY);\nINSERT INTO "missing_table" ("x") VALUES (1);');
			const result = await applyMigrations({ database: project.databasePath, migrations: project.migrationsDir });
			expect(result.findings[0]?.code).toBe("KRF3009");
			expect(result.findings[0]?.detail[0]).toBe("file 0002_bad.sql");
			const driver = openSqliteDriver(project.databasePath);
			try {
				const tables = driver.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '_kerflet_migrations'", []);
				expect(tables).toEqual([]);
				expect(driver.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name = '_kerflet_migrations'", [])).toHaveLength(1);
				expect(driver.all("SELECT * FROM _kerflet_migrations", [])).toEqual([]);
			} finally {
				driver.close();
			}
		} finally {
			project.cleanup();
		}
	});

	it("runs the KRF3008 precondition against tables with rows before SQL (F32 apply)", async () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			await createMigration({ schemaPath: project.schemaPath, migrationsDir: project.migrationsDir, name: "init" });
			await applyMigrations({ database: project.databasePath, migrations: project.migrationsDir });
			const driver = openSqliteDriver(project.databasePath);
			driver.run("INSERT INTO users (email, name, role, createdAt) VALUES (?, ?, ?, ?)", ["a@example.com", "Ada", "member", 1]);
			driver.close();
			project.writeMigration("0002_add-nickname.sql", 'ALTER TABLE "users" ADD COLUMN "nickname" KERFLET_TEXT NOT NULL;');
			const result = await applyMigrations({ database: project.databasePath, migrations: project.migrationsDir });
			expect(result.findings[0]?.code).toBe("KRF3008");
			expect(result.findings[0]?.detail.join(" ")).toContain("rows 1");
			const status = await migrationStatus({ database: project.databasePath, migrations: project.migrationsDir });
			expect(status.info.pending).toEqual(["0002_add-nickname"]);
		} finally {
			project.cleanup();
		}
	});
});

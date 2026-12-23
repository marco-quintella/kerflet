import { describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { runCheck } from "../../packages/kerflet/src/check/run-check.ts";
import { openSqliteDriver } from "../../packages/kerflet/src/sqlite/driver.ts";
import { CLI_PATH, DEFAULT_SCHEMA, findCode, makeTempProject, parseEnvelope } from "../helpers.ts";

function projectWithMigrations(): ReturnType<typeof makeTempProject> {
	const project = makeTempProject({ schema: DEFAULT_SCHEMA });
	const create = project.cli(["migrate", "create", "--name", "init", "--json"]);
	if (create.status !== 0) throw new Error(`create failed: ${create.stdout} ${create.stderr}`);
	const apply = project.cli(["migrate", "apply", "--json"]);
	if (apply.status !== 0) throw new Error(`apply failed: ${apply.stdout} ${apply.stderr}`);
	return project;
}

describe("kerflet check", () => {
	it("returns ok and full info on a clean project", async () => {
		const project = projectWithMigrations();
		try {
			const result = await runCheck({
				schemaPath: project.schemaPath,
				databasePath: project.databasePath,
				migrationsDir: project.migrationsDir,
			});
			expect(result).toEqual({
				ok: true,
				findings: [],
				info: {
					schemaTables: 2,
					migrationFiles: 1,
					replayed: true,
					databaseChecked: true,
					pending: 0,
				},
			});
			const cli = project.cli(["check", "--json"]);
			expect(cli.status).toBe(0);
			const envelope = parseEnvelope(cli.stdout);
			expect(Object.keys(envelope)).toEqual(["ok", "command", "findings", "info"]);
			expect(envelope.command).toBe("check");
			expect(envelope.ok).toBe(true);
		} finally {
			project.cleanup();
		}
	});

	it("reports a schema edit without a migration with KRF3006 and a runnable hint (F25)", () => {
		const project = projectWithMigrations();
		try {
			project.writeSchema(
				DEFAULT_SCHEMA.replace("bio: text().nullable(),", "bio: text().nullable(),\n\tnickname: text().nullable(),"),
			);
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF3006");
			expect(finding.detail).toEqual(["missing column  users.nickname    (text, nullable)"]);
			expect(finding.hint).toBe("kerflet migrate create --name add-users-nickname");
			expect(finding.docs).toContain("#krf3006");

			// run the hint command, apply, and confirm the next check passes
			const hintArgs = finding.hint.replace(/^kerflet\s+/, "").split(/\s+/);
			expect(project.cli([...hintArgs, "--json"]).status).toBe(0);
			expect(project.cli(["migrate", "apply", "--json"]).status).toBe(0);
			const fixed = project.cli(["check", "--json"]);
			expect(fixed.status).toBe(0);
			expect(parseEnvelope(fixed.stdout).ok).toBe(true);
		} finally {
			project.cleanup();
		}
	});

	it("reports pending migrations with KRF3004 (F33) and lets --offline skip them", () => {
		const project = projectWithMigrations();
		try {
			project.writeSchema(
				DEFAULT_SCHEMA.replace("bio: text().nullable(),", "bio: text().nullable(),\n\tnickname: text().nullable(),"),
			);
			expect(project.cli(["migrate", "create", "--name", "add-nickname", "--json"]).status).toBe(0);
			const check = project.cli(["check", "--json"]);
			expect(check.status).toBe(1);
			const envelope = parseEnvelope(check.stdout);
			const pending = findCode(envelope, "KRF3004");
			expect(pending.detail).toEqual(["pending 0002_add-nickname"]);
			expect(pending.hint).toBe("kerflet migrate apply");

			const offline = project.cli(["check", "--offline", "--json"]);
			expect(offline.status).toBe(0);
			const offlineEnvelope = parseEnvelope(offline.stdout);
			expect(offlineEnvelope.info.databaseChecked).toBe(false);
			expect(offlineEnvelope.info.pending).toBe(0);
			expect(offlineEnvelope.info.replayed).toBe(true);
		} finally {
			project.cleanup();
		}
	});

	it("reports an edited applied migration with KRF3002 (F26)", () => {
		const project = projectWithMigrations();
		try {
			const before = project.cli(["check", "--json"]);
			expect(before.status).toBe(0);
			const original = project.cli(["migrate", "status", "--json"]);
			expect(original.status).toBe(0);
			const filePath = `${project.migrationsDir}/0001_init.sql`;
			const sql = readFileSync(filePath, "utf8");
			project.writeMigration("0001_init.sql", `${sql}\n-- edited\n`);
			const check = project.cli(["check", "--json"]);
			expect(check.status).toBe(1);
			const finding = findCode(parseEnvelope(check.stdout), "KRF3002");
			expect(finding.file).toBe("0001_init.sql");
			expect(finding.hint).toContain("Restore the file");
		} finally {
			project.cleanup();
		}
	});

	it("reports numbering gaps with KRF3001 (F27)", () => {
		const project = projectWithMigrations();
		try {
			project.writeMigration("0003_gap.sql", 'CREATE TABLE "extra" ("id" INTEGER PRIMARY KEY);');
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF3001");
			expect(finding.detail.join(" ")).toContain("expected 0002, found 0003");
		} finally {
			project.cleanup();
		}
	});

	it("reports a database ahead of the repo with KRF3003 (F28)", () => {
		const project = projectWithMigrations();
		try {
			const driver = openSqliteDriver(project.databasePath);
			driver.run("INSERT INTO _kerflet_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)", [
				7,
				"ghost",
				"deadbeef",
				"2026-01-01T00:00:00.000Z",
			]);
			driver.close();
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF3003");
			expect(finding.detail.join(" ")).toContain("ghost");
		} finally {
			project.cleanup();
		}
	});

	it("reports a hand-edited database with KRF3006 (F34)", () => {
		const project = projectWithMigrations();
		try {
			const driver = openSqliteDriver(project.databasePath);
			driver.exec('ALTER TABLE "users" ADD COLUMN "legacy" KERFLET_INT;');
			driver.close();
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			const envelope = parseEnvelope(result.stdout);
			const finding = findCode(envelope, "KRF3006");
			expect(finding.file).toBe(project.databasePath);
			expect(finding.detail.join("\n")).toContain("extra column    users.legacy");
			expect(envelope.findings.some((item) => item.code === "KRF3006" && item.detail.join(" ").includes("missing"))).toBe(false);
		} finally {
			project.cleanup();
		}
	});

	it("maps schema errors to KRF1xxx findings and bad schema files to KRF5004", () => {
		const project = makeTempProject({ schema: 'import { defineSchema, table, text } from "@mq-dev/kerflet/schema";\nexport default defineSchema({ users: table("users", { email: text() }) });\n' });
		try {
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF1005");
			expect(finding.hint).toBe("Add id: id.integer() or id: id.uuid().");

			project.writeSchema("export default {");
			const broken = project.cli(["check", "--json"]);
			expect(broken.status).toBe(1);
			expect(findCode(parseEnvelope(broken.stdout), "KRF5004").message).toBe(
				"schema module failed to load",
			);
		} finally {
			project.cleanup();
		}
	});

	it("reports config errors with KRF5001 and KRF5002", () => {
		const project = makeTempProject();
		try {
			const missingResult = spawnSync(process.execPath, [CLI_PATH, "check", "--json", "--config", "missing.config.ts"], {
				cwd: project.dir,
				encoding: "utf8",
			});
			const missing = { status: missingResult.status ?? -1, stdout: missingResult.stdout ?? "" };
			expect(missing.status).toBe(1);
			expect(findCode(parseEnvelope(missing.stdout), "KRF5001").hint).toContain("kerflet.config.ts");

			project.writeConfig('import { defineConfig } from "@mq-dev/kerflet/config";\nexport default defineConfig({ bogus: 1 } as never);\n');
			const unknownField = project.cli(["check", "--json"]);
			expect(unknownField.status).toBe(1);
			expect(findCode(parseEnvelope(unknownField.stdout), "KRF5002").detail.join(" ")).toContain("bogus");

			project.writeConfig('import { defineConfig } from "@mq-dev/kerflet/config";\nexport default defineConfig({ schema: 42 } as never);\n');
			const badType = project.cli(["check", "--json"]);
			expect(badType.status).toBe(1);
			expect(findCode(parseEnvelope(badType.stdout), "KRF5002").detail.join(" ")).toContain("schema");
		} finally {
			project.cleanup();
		}
	});
});

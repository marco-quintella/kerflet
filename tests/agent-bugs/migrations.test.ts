import { describe, expect, it } from "vitest";
import { openSqliteDriver } from "../../packages/kerflet/src/sqlite/driver.ts";
import { DEFAULT_SCHEMA, findCode, makeTempProject, parseEnvelope } from "../helpers.ts";

function readyProject(): ReturnType<typeof makeTempProject> {
	const project = makeTempProject({ schema: DEFAULT_SCHEMA });
	expect(project.cli(["migrate", "create", "--name", "init", "--json"]).status).toBe(0);
	expect(project.cli(["migrate", "apply", "--json"]).status).toBe(0);
	return project;
}

function codes(stdout: string): string[] {
	return parseEnvelope(stdout).findings.map((finding) => finding.code);
}

describe("agent bug guards (migrations)", () => {
	it("F25 a schema edit without a migration is reported by check", () => {
		const project = readyProject();
		try {
			project.writeSchema(DEFAULT_SCHEMA.replace("name: text(),", "name: text(),\n\tnickname: text().nullable(),"));
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF3006");
			expect(finding.detail.join(" ")).toContain("missing column  users.nickname");
			expect(finding.hint).toBe("kerflet migrate create --name add-users-nickname");
		} finally {
			project.cleanup();
		}
	});

	it("F26 an applied migration edited later is reported with KRF3002", () => {
		const project = readyProject();
		try {
			project.writeMigration("0001_init.sql", 'CREATE TABLE "x" ("id" INTEGER PRIMARY KEY);');
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			expect(codes(result.stdout)).toContain("KRF3002");
		} finally {
			project.cleanup();
		}
	});

	it("F27 migration numbering gaps and duplicates are reported with KRF3001", () => {
		const project = readyProject();
		try {
			project.writeMigration("0003_gap.sql", 'CREATE TABLE "x" ("id" INTEGER PRIMARY KEY);');
			expect(codes(project.cli(["check", "--json"]).stdout)).toContain("KRF3001");
			project.writeMigration("0001_dup.sql", "SELECT 1;");
			expect(codes(project.cli(["check", "--json"]).stdout)).toContain("KRF3001");
		} finally {
			project.cleanup();
		}
	});

	it("F28 a database with an applied migration the repo lacks is reported with KRF3003", () => {
		const project = readyProject();
		try {
			const driver = openSqliteDriver(project.databasePath);
			driver.run("INSERT INTO _kerflet_migrations (version, name, checksum, applied_at) VALUES (?, ?, ?, ?)", [
				9,
				"ghost",
				"abc",
				"2026-01-01T00:00:00.000Z",
			]);
			driver.close();
			const result = project.cli(["check", "--json"]);
			expect(codes(result.stdout)).toContain("KRF3003");
			const status = project.cli(["migrate", "status", "--json"]);
			expect(parseEnvelope(status.stdout).info.unknown).toEqual(["0009_ghost"]);
		} finally {
			project.cleanup();
		}
	});

	it("F29 a drop in the schema is refused with KRF3005 and writes nothing", () => {
		const project = readyProject();
		try {
			project.writeSchema(DEFAULT_SCHEMA.replace("\tname: text(),\n", ""));
			const result = project.cli(["migrate", "create", "--name", "drop-name", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF3005");
			expect(finding.detail.join(" ")).toContain("drop column users.name");
			expect(finding.hint).toContain("migrations/");
			expect(project.cli(["migrate", "status", "--json"]).status).toBe(0);
		} finally {
			project.cleanup();
		}
	});

	it("F30 a rename is refused as drop plus add with KRF3005 and writes nothing", () => {
		const project = readyProject();
		try {
			project.writeSchema(DEFAULT_SCHEMA.replace("name: text(),", "displayName: text(),"));
			const result = project.cli(["migrate", "create", "--name", "rename-name", "--json"]);
			expect(result.status).toBe(1);
			const found = codes(result.stdout);
			expect(found).toContain("KRF3005");
			expect(found).toContain("KRF3008");
		} finally {
			project.cleanup();
		}
	});

	it("F31 a failing migration rolls back every pending file with KRF3009", () => {
		const project = makeTempProject();
		try {
			project.writeMigration("0001_ok.sql", 'CREATE TABLE "a" ("id" INTEGER PRIMARY KEY);');
			project.writeMigration("0002_bad.sql", 'CREATE TABLE "b" ("id" INTEGER PRIMARY KEY);\nINSERT INTO "missing" ("x") VALUES (1);');
			const result = project.cli(["migrate", "apply", "--json"]);
			expect(result.status).toBe(1);
			expect(findCode(parseEnvelope(result.stdout), "KRF3009").detail[0]).toBe("file 0002_bad.sql");
			const driver = openSqliteDriver(project.databasePath);
			try {
				const tables = driver.all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name <> '_kerflet_migrations'", []);
				expect(tables).toEqual([]);
				expect(driver.all("SELECT * FROM _kerflet_migrations", [])).toEqual([]);
			} finally {
				driver.close();
			}
		} finally {
			project.cleanup();
		}
	});

	it("F32 a NOT NULL column without a default is refused at plan and at apply", () => {
		const project = readyProject();
		try {
			project.writeSchema(DEFAULT_SCHEMA.replace("name: text(),", "name: text(),\n\tnickname: text(),"));
			const plan = project.cli(["migrate", "create", "--name", "add-nickname", "--json"]);
			expect(plan.status).toBe(1);
			expect(findCode(parseEnvelope(plan.stdout), "KRF3008").detail.join(" ")).toContain("column nickname");

			project.writeMigration("0002_hand.sql", 'ALTER TABLE "users" ADD COLUMN "nickname" KERFLET_TEXT NOT NULL;');
			const driver = openSqliteDriver(project.databasePath);
			driver.run("INSERT INTO users (email, name, role, createdAt) VALUES (?, ?, ?, ?)", ["a@example.com", "Ada", "member", 1]);
			driver.close();
			const apply = project.cli(["migrate", "apply", "--json"]);
			expect(apply.status).toBe(1);
			expect(findCode(parseEnvelope(apply.stdout), "KRF3008").detail.join(" ")).toContain("rows 1");
		} finally {
			project.cleanup();
		}
	});

	it("F33 pending migrations are reported with KRF3004 and a fix hint", () => {
		const project = readyProject();
		try {
			project.writeSchema(DEFAULT_SCHEMA.replace("name: text(),", "name: text(),\n\tnickname: text().nullable(),"));
			expect(project.cli(["migrate", "create", "--name", "add-nickname", "--json"]).status).toBe(0);
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF3004");
			expect(finding.hint).toBe("kerflet migrate apply");
			expect(finding.detail).toEqual(["pending 0002_add-nickname"]);
		} finally {
			project.cleanup();
		}
	});

	it("F34 a database edited by hand is reported by the live check", () => {
		const project = readyProject();
		try {
			const driver = openSqliteDriver(project.databasePath);
			driver.exec('ALTER TABLE "users" ADD COLUMN "legacy" KERFLET_INT;');
			driver.close();
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF3006");
			expect(finding.file).toBe(project.databasePath);
			expect(finding.detail.join(" ")).toContain("extra column    users.legacy");
		} finally {
			project.cleanup();
		}
	});
});

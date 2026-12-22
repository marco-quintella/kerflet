import { existsSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { nodeIsSupported, nodeUnsupportedFinding } from "../../packages/kerflet/src/cli/commands/doctor.ts";
import { DEFAULT_SCHEMA, findCode, makeTempProject, parseEnvelope } from "../helpers.ts";

function readyProject(): ReturnType<typeof makeTempProject> {
	const project = makeTempProject({ schema: DEFAULT_SCHEMA });
	expect(project.cli(["migrate", "create", "--name", "init", "--json"]).status).toBe(0);
	expect(project.cli(["migrate", "apply", "--json"]).status).toBe(0);
	return project;
}

describe("cli contract", () => {
	it("exits 2 on bad usage and prints usage on stderr", () => {
		const project = makeTempProject();
		try {
			const cases: string[][] = [
				["nope"],
				["check", "--bogus"],
				["migrate"],
				["migrate", "create"],
				["migrate", "create", "--name", "x", "--offline"],
				["migrate", "apply", "--name", "x"],
				["migrate", "nope"],
				["check", "--name", "x"],
				["doctor", "--offline"],
				["check", "--config"],
			];
			for (const args of cases) {
				const result = project.cli(args);
				expect(result.status, args.join(" ")).toBe(2);
				expect(result.stderr, args.join(" ")).toContain("Usage:");
				expect(result.stdout, args.join(" ")).toBe("");
			}
		} finally {
			project.cleanup();
		}
	});

	it("prints the JSON envelope with a fixed key order", () => {
		const project = readyProject();
		try {
			const result = project.cli(["check", "--json"]);
			expect(result.status).toBe(0);
			const raw = JSON.parse(result.stdout) as Record<string, unknown>;
			expect(Object.keys(raw)).toEqual(["ok", "command", "findings", "info"]);
			expect(Object.keys(raw.info as Record<string, unknown>)).toEqual([
				"schemaTables",
				"migrationFiles",
				"replayed",
				"databaseChecked",
				"pending",
			]);
			expect(raw).toEqual({
				ok: true,
				command: "check",
				findings: [],
				info: { schemaTables: 2, migrationFiles: 1, replayed: true, databaseChecked: true, pending: 0 },
			});

			const apply = project.cli(["migrate", "apply", "--json"]);
			expect(parseEnvelope(apply.stdout)).toEqual({
				ok: true,
				command: "migrate apply",
				findings: [],
				info: { applied: [], totalApplied: 1 },
			});

			const status = project.cli(["migrate", "status", "--json"]);
			expect(parseEnvelope(status.stdout).info).toEqual({
				applied: ["0001_init"],
				pending: [],
				unknown: [],
			});
		} finally {
			project.cleanup();
		}
	});

	it("prints human output with error, fix, docs and ok lines", () => {
		const project = readyProject();
		try {
			const ok = project.cli(["check"]);
			expect(ok.status).toBe(0);
			expect(ok.stdout).toBe("ok  schema valid, migrations replay clean, 0 pending\n");

			project.writeSchema(
				DEFAULT_SCHEMA.replace("bio: text().nullable(),", "bio: text().nullable(),\n\tnickname: text().nullable(),"),
			);
			const bad = project.cli(["check"]);
			expect(bad.status).toBe(1);
			expect(bad.stdout).toMatch(/^error {2}KRF3006 {2}database differs from schema\n/);
			expect(bad.stdout).toContain("  missing column  users.nickname");
			expect(bad.stdout).toContain("  fix: kerflet migrate create --name add-users-nickname\n");
			expect(bad.stdout).toContain("  docs: https://github.com/marco-quintella/kerflet/blob/main/docs/errors.md#krf3006\n");
			expect(bad.stdout).not.toContain("ok  ");
		} finally {
			project.cleanup();
		}
	});

	it("prints doctor info with node, paths and database state", () => {
		const project = readyProject();
		try {
			const result = project.cli(["doctor", "--json"]);
			expect(result.status).toBe(0);
			const envelope = parseEnvelope(result.stdout);
			expect(envelope.command).toBe("doctor");
			expect(envelope.info.node).toBe(process.version);
			expect(envelope.info.nodeOk).toBe(true);
			expect(envelope.info.databaseExists).toBe(true);
			expect(String(envelope.info.configPath).endsWith("kerflet.config.ts")).toBe(true);
			expect(String(envelope.info.schemaPath).endsWith("schema.ts")).toBe(true);

			const human = project.cli(["doctor"]);
			expect(human.status).toBe(0);
			expect(human.stdout).toContain(`node     ${process.version}`);
			expect(human.stdout).toContain("database");
			expect(human.stdout).toContain("(exists)");
		} finally {
			project.cleanup();
		}
	});

	it("prints migrate create and apply human output", () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			const create = project.cli(["migrate", "create", "--name", "init"]);
			expect(create.status).toBe(0);
			expect(create.stdout).toMatch(/^ok {2}wrote .*0001_init\.sql\n$/);
			const apply = project.cli(["migrate", "apply"]);
			expect(apply.status).toBe(0);
			expect(apply.stdout).toBe("ok  applied 1 migration, 1 total\n");
			const status = project.cli(["migrate", "status"]);
			expect(status.status).toBe(0);
			expect(status.stdout).toContain("applied  0001_init");
			expect(status.stdout).toContain("pending  (none)");
		} finally {
			project.cleanup();
		}
	});

	it("exits 1 with a finding when the database cannot be opened (KRF5003)", () => {
		const project = readyProject();
		try {
			project.writeConfig(`import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({\n	schema: "./src/db/schema.ts",\n	database: "src",\n	migrations: "./migrations",\n});\n`);
			const result = project.cli(["migrate", "apply", "--json"]);
			expect(result.status).toBe(1);
			expect(findCode(parseEnvelope(result.stdout), "KRF5003").message).toBe("database not reachable");
		} finally {
			project.cleanup();
		}
	});

	it("rejects a config or config field that escapes the project root (KRF5002)", () => {
		const project = makeTempProject();
		try {
			for (const field of ["schema", "database", "migrations"] as const) {
				project.writeConfig(
					`import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({ ${field}: "../outside" });\n`,
				);
				const result = project.cli(["check", "--json"]);
				expect(result.status, field).toBe(1);
				const finding = findCode(parseEnvelope(result.stdout), "KRF5002");
				expect(finding.detail.join(" "), field).toContain(`field ${field} must stay inside the project root`);
				expect(finding.hint).toContain("Keep --config");
			}

			project.writeConfig();
			const escapesFlag = project.cli(["check", "--json", "--config", "../outside.config.ts"]);
			expect(escapesFlag.status).toBe(1);
			const flagFinding = findCode(parseEnvelope(escapesFlag.stdout), "KRF5002");
			expect(flagFinding.detail.join(" ")).toContain("--config must stay inside the project root");

			mkdirSync(join(project.dir, "config"));
			writeFileSync(
				join(project.dir, "config", "alt.config.ts"),
				'import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({\n	schema: "../src/db/schema.ts",\n	database: "../data/app.db",\n	migrations: "../migrations",\n});\n',
				"utf8",
			);
			const nested = project.cli(["doctor", "--json", "--config", "config/alt.config.ts"]);
			expect(nested.status).toBe(0);
			expect(parseEnvelope(nested.stdout).ok).toBe(true);
		} finally {
			project.cleanup();
		}
	});

	it("rejects escaping paths for every command before touching the filesystem", () => {
		const project = makeTempProject();
		const escaped = mkdtempSync(join(project.dir, "..", "escape-"));
		rmSync(escaped, { recursive: true, force: true });
		const escapedRelative = relative(project.dir, escaped).replaceAll("\\", "/");
		try {
			const commands: string[][] = [
				["check"],
				["doctor"],
				["migrate", "create", "--name", "x"],
				["migrate", "apply"],
				["migrate", "status"],
			];
			writeFileSync(
				join(project.dir, "..", "outside.config.ts"),
				'import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({});\n',
				"utf8",
			);
			project.writeConfig(
				`import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({ migrations: "${escapedRelative}/outside-migrations" });\n`,
			);
			for (const args of commands) {
				const label = args.join(" ");
				const byFlag = project.cli([...args, "--json", "--config", "../outside.config.ts"]);
				expect(byFlag.status, label).toBe(1);
				expect(findCode(parseEnvelope(byFlag.stdout), "KRF5002").detail.join(" "), label).toContain(
					"--config must stay inside the project root",
				);

				const byField = project.cli([...args, "--json"]);
				expect(byField.status, label).toBe(1);
				const finding = findCode(parseEnvelope(byField.stdout), "KRF5002");
				expect(finding.detail.join(" "), label).toContain("field migrations must stay inside the project root");
				expect(existsSync(escaped), label).toBe(false);
			}
		} finally {
			rmSync(escaped, { recursive: true, force: true });
			rmSync(join(project.dir, "..", "outside.config.ts"), { force: true });
			project.cleanup();
		}
	});

	it("every command exits 1 with an KRF finding and a hint on a broken config", () => {
		const project = readyProject();
		try {
			project.writeConfig(
				'import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({ schema: 42 } as never);\n',
			);
			const commands: string[][] = [
				["check"],
				["migrate", "create", "--name", "x"],
				["migrate", "apply"],
				["migrate", "status"],
				["doctor"],
			];
			for (const args of commands) {
				const result = project.cli([...args, "--json"]);
				expect(result.status, args.join(" ")).toBe(1);
				const finding = findCode(parseEnvelope(result.stdout), "KRF5002");
				expect(finding.hint, args.join(" ")).toBe("Fix the field named in detail.");
			}
		} finally {
			project.cleanup();
		}
	});

	it("rejects migration names that are not slugs or try to escape migrationsDir", () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		const escapedName = "escape-" + Date.now();
		try {
			for (const name of ["x/../../evil-writing", "../pwn", "add bio", "UPPER", "", "a".repeat(65)]) {
				const result = project.cli(["migrate", "create", "--name", name, "--json"]);
				expect(result.status, name).toBe(2);
				expect(result.stdout, name).toBe("");
				expect(result.stderr, name).toContain("migrate create --name must match [a-z0-9][a-z0-9_-]*");
			}
			expect(existsSync(join(project.dir, "..", `${escapedName}.sql`))).toBe(false);
			expect(existsSync(join(project.dir, "..", "pwn.sql"))).toBe(false);
			expect(project.cli(["migrate", "create", "--name", "init", "--json"]).status).toBe(0);
		} finally {
			project.cleanup();
		}
	});

	it("rejects a symlinked migrations directory that resolves outside the project root", () => {
		const project = makeTempProject();
		const outside = mkdtempSync(join(project.dir, "..", "linked-outside-"));
		try {
			symlinkSync(outside, join(project.dir, "linked-migrations"), process.platform === "win32" ? "junction" : "dir");
			project.writeConfig(
				'import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({ migrations: "./linked-migrations" });\n',
			);
			const result = project.cli(["migrate", "create", "--name", "init", "--json"]);
			expect(result.status).toBe(1);
			const finding = findCode(parseEnvelope(result.stdout), "KRF5002");
			expect(finding.detail.join(" ")).toContain("field migrations must stay inside the project root");
			expect(existsSync(join(outside, "0001_init.sql"))).toBe(false);
		} finally {
			rmSync(outside, { recursive: true, force: true });
			project.cleanup();
		}
	});

	it("accepts in-root file names that start with two dots", () => {
		const project = makeTempProject();
		try {
			writeFileSync(join(project.dir, "..schema.ts"), DEFAULT_SCHEMA, "utf8");
			project.writeConfig(
				'import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({ schema: "./..schema.ts" });\n',
			);
			const result = project.cli(["doctor", "--json"]);
			expect(result.status).toBe(0);
			expect(parseEnvelope(result.stdout).ok).toBe(true);
		} finally {
			project.cleanup();
		}
	});

	it("reports a filesystem write failure during migrate create as KRF3010", () => {
		const project = makeTempProject({ schema: DEFAULT_SCHEMA });
		try {
			writeFileSync(join(project.dir, "blocked"), "not a directory", "utf8");
			project.writeConfig(
				'import { defineConfig } from "@mq-dev/kerflet/config";\n\nexport default defineConfig({ migrations: "./blocked/migrations" });\n',
			);
			const result = project.cli(["migrate", "create", "--name", "init", "--json"]);
			expect(result.status).toBe(1);
			const envelope = parseEnvelope(result.stdout);
			expect(envelope.command).toBe("migrate create");
			expect(envelope.ok).toBe(false);
			const finding = findCode(envelope, "KRF3010");
			expect(finding.hint).toContain("Check write permissions");
			expect(finding.detail.join(" ")).toContain("0001_init.sql");
		} finally {
			project.cleanup();
		}
	});

	it("nodeIsSupported matches the documented Node range", () => {
		const cases: Array<[string, boolean]> = [
			["v22.17.9", false],
			["v22.18.0", true],
			["v22.99.0", true],
			["v23.0.0", false],
			["v23.11.1", false],
			["v24.0.0", true],
			["v26.7.0", true],
			["not-a-version", false],
		];
		for (const [version, expected] of cases) {
			expect(nodeIsSupported(version), version).toBe(expected);
			const finding = nodeUnsupportedFinding(version);
			if (expected) expect(finding, version).toBeNull();
			else {
				expect(finding?.code, version).toBe("KRF5005");
				expect(finding?.detail.join(" "), version).toContain(version);
				expect(finding?.hint, version).toContain("Node 22.18+");
			}
		}
	});
});

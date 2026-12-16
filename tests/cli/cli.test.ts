import { describe, expect, it } from "vitest";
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
			expect(bad.stdout).toMatch(/^error {2}MTS3006 {2}database differs from schema\n/);
			expect(bad.stdout).toContain("  missing column  users.nickname");
			expect(bad.stdout).toContain("  fix: mortise migrate create --name add-users-nickname\n");
			expect(bad.stdout).toContain("  docs: https://github.com/marco-quintella/mortise/blob/main/docs/errors.md#mts3006\n");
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
			expect(String(envelope.info.configPath).endsWith("mortise.config.ts")).toBe(true);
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
			expect(apply.stdout).toBe("ok  applied 1 migrations, 1 total\n");
			const status = project.cli(["migrate", "status"]);
			expect(status.status).toBe(0);
			expect(status.stdout).toContain("applied  0001_init");
			expect(status.stdout).toContain("pending  (none)");
		} finally {
			project.cleanup();
		}
	});

	it("exits 1 with a finding when the database cannot be opened (MTS5003)", () => {
		const project = readyProject();
		try {
			project.writeConfig(`import { defineConfig } from "mortise-orm/config";\n\nexport default defineConfig({\n	schema: "./src/db/schema.ts",\n	database: "src",\n	migrations: "./migrations",\n});\n`);
			const result = project.cli(["migrate", "apply", "--json"]);
			expect(result.status).toBe(1);
			expect(findCode(parseEnvelope(result.stdout), "MTS5003").message).toBe("database not reachable");
		} finally {
			project.cleanup();
		}
	});

	it("every command exits 1 with an MTS finding and a hint on a broken config", () => {
		const project = readyProject();
		try {
			project.writeConfig(
				'import { defineConfig } from "mortise-orm/config";\n\nexport default defineConfig({ schema: 42 } as never);\n',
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
				const finding = findCode(parseEnvelope(result.stdout), "MTS5002");
				expect(finding.hint, args.join(" ")).toBe("Fix the field named in detail.");
			}
		} finally {
			project.cleanup();
		}
	});
});

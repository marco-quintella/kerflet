import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_HINTS, ERROR_MESSAGES } from "../packages/kerflet/src/errors.ts";
import * as clientEntry from "../packages/kerflet/src/index.ts";
import * as schemaEntry from "../packages/kerflet/src/schema/index.ts";
import * as configEntry from "../packages/kerflet/src/config/define.ts";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const CLI = join(ROOT, "packages", "kerflet", "dist", "cli", "main.js");
const SCHEMA_SOURCE = `import { defineSchema, id, index, integer, table, text, timestamp } from "@mq-dev/kerflet/schema";

export const users = table("users", {
\tid: id.integer(),
\temail: text().unique(),
\tname: text(),
\tcreatedAt: timestamp().defaultNow(),
}, [index("users_name_idx", ["name"])]);

export default defineSchema({ users });
`;
const CONFIG_SOURCE = `import { defineConfig } from "@mq-dev/kerflet/config";

export default defineConfig({
\tschema: "./src/db/schema.ts",
\tdatabase: "./data/app.db",
\tmigrations: "./migrations",
});
`;

const failures: string[] = [];

function check(name: string, ok: boolean, detail: string): void {
	if (ok) {
		console.log(`ok    ${name}`);
	} else {
		failures.push(`${name}: ${detail}`);
		console.log(`FAIL  ${name}: ${detail}`);
	}
}

function read(path: string): string {
	return readFileSync(join(ROOT, path), "utf8");
}

function listTestFiles(dir: string): string[] {
	const out: string[] = [];
	const walk = (current: string): void => {
		for (const entry of readdirSync(join(ROOT, current), { withFileTypes: true })) {
			const rel = `${current}/${entry.name}`;
			if (entry.isDirectory()) walk(rel);
			else if (entry.name.endsWith(".test.ts")) out.push(rel);
		}
	};
	walk(dir);
	return out;
}

function guardA2(): void {
	const doc = read("docs/failure-modes.md");
	const rows = [...doc.matchAll(/^\|\s*(F\d\d)\s*\|[^\n]*\|\s*(v0\.1|v0\.2|never)\s*\|/gm)];
	const v01 = rows.filter((row) => row[2] === "v0.1").map((row) => row[1] as string);
	const testText = listTestFiles("tests").map((file) => read(file)).join("\n");
	const missing = v01.filter((id) => !new RegExp(`(it|test)\\(\\s*["'\`]${id}\\b`).test(testText));
	check("A2 failure modes", v01.length === 38 && missing.length === 0, `v0.1 rows=${v01.length}, missing tests=${missing.join(",") || "none"}`);
}

function guardA3(): void {
	const result = spawnSync(process.execPath, [join(ROOT, "scripts", "verify-type-fixtures.ts")], {
		cwd: ROOT,
		encoding: "utf8",
	});
	check("A3 type fixtures", result.status === 0, (result.stdout + result.stderr).trim().split(/\r?\n/).at(-1) ?? "no output");
}

function guardA4(): void {
	const doc = read("docs/errors.md");
	const codes = [...doc.matchAll(/<a id="(krf\d{4})"><\/a>(KRF\d{4})/g)].map((match) => match[2] as string);
	const testText = listTestFiles("tests").map((file) => read(file)).join("\n");
	const missing = codes.filter((code) => !testText.includes(`"${code}"`));
	const hintsOk = (Object.keys(ERROR_MESSAGES) as Array<keyof typeof ERROR_MESSAGES>).every(
		(code) => (DEFAULT_HINTS[code] ?? "").length > 0,
	);
	const cliTests = read("tests/cli/cli.test.ts");
	const cliOk =
		cliTests.includes("exits 2 on bad usage") &&
		cliTests.includes("every command exits 1 with an KRF finding") &&
		cliTests.includes("KRF5002");
	check(
		"A4 error codes tested with hints and CLI exit codes",
		codes.length === Object.keys(ERROR_MESSAGES).length && missing.length === 0 && hintsOk && cliOk,
		`catalog=${codes.length}, missing=${missing.join(",") || "none"}, hints=${hintsOk}, cli=${cliOk}`,
	);
}

function guardA5(): void {
	const workRoot = join(ROOT, "examples", "todo-sqlite", "data");
	mkdirSync(workRoot, { recursive: true });
	const dirA = mkdtempSync(join(workRoot, ".verify-a-"));
	const dirB = mkdtempSync(join(workRoot, ".verify-b-"));
	try {
		const prepare = (dir: string): void => {
			mkdirSync(join(dir, "src", "db"), { recursive: true });
			mkdirSync(join(dir, "migrations"), { recursive: true });
			writeFileSync(join(dir, "src", "db", "schema.ts"), SCHEMA_SOURCE, "utf8");
			writeFileSync(join(dir, "kerflet.config.ts"), CONFIG_SOURCE, "utf8");
		};
		prepare(dirA);
		prepare(dirB);
		const run = (dir: string, args: string[]) =>
			spawnSync(process.execPath, [CLI, ...args], { cwd: dir, encoding: "utf8" });
		const firstA = run(dirA, ["migrate", "create", "--name", "init", "--json"]);
		const firstB = run(dirB, ["migrate", "create", "--name", "init", "--json"]);
		let identical = false;
		const fileA = join(dirA, "migrations", "0001_init.sql");
		const fileB = join(dirB, "migrations", "0001_init.sql");
		if (existsSync(fileA) && existsSync(fileB)) {
			identical = firstA.status === 0 && firstB.status === 0 && readFileSync(fileA).equals(readFileSync(fileB));
		}
		const secondA = run(dirA, ["migrate", "create", "--name", "again", "--json"]);
		let krf3007 = false;
		try {
			const envelope = JSON.parse(secondA.stdout) as { findings: Array<{ code: string }> };
			krf3007 = envelope.findings.some((finding) => finding.code === "KRF3007");
		} catch {
			krf3007 = false;
		}
		check(
			"A5 migrate create determinism",
			identical && secondA.status === 1 && krf3007,
			`identical=${identical}, secondStatus=${secondA.status}, krf3007=${krf3007}`,
		);
	} finally {
		rmSync(dirA, { recursive: true, force: true });
		rmSync(dirB, { recursive: true, force: true });
	}
}

function guardA6(): void {
	const pkg = JSON.parse(read("packages/kerflet/package.json")) as { dependencies?: Record<string, string> };
	const deps = pkg.dependencies ?? {};
	check("A6 zero runtime dependencies", Object.keys(deps).length === 0, `dependencies=${JSON.stringify(deps)}`);
}

function guardA7(): void {
	const llms = read("docs/llms.txt");
	const errorsDoc = read("docs/errors.md");
	const names = [
		...Object.keys(clientEntry),
		...Object.keys(schemaEntry),
		...Object.keys(configEntry),
	];
	const mentions = (text: string, name: string): boolean =>
		new RegExp(`(^|[^A-Za-z0-9_])${name}([^A-Za-z0-9_]|$)`, "m").test(text);
	const missingExports = names.filter((name) => !mentions(llms, name));
	const docCodes = new Set([...errorsDoc.matchAll(/<a id="krf\d{4}"><\/a>(KRF\d{4})/g)].map((match) => match[1] as string));
	const missingCodes = Object.keys(ERROR_MESSAGES).filter((code) => !docCodes.has(code));
	const extraCodes = [...docCodes].filter((code) => !(code in ERROR_MESSAGES));
	check(
		"A7 docs sync",
		missingExports.length === 0 && missingCodes.length === 0 && extraCodes.length === 0,
		`missing exports=${missingExports.join(",") || "none"}, missing codes=${missingCodes.join(",") || "none"}, extra codes=${extraCodes.join(",") || "none"}`,
	);
}

console.log("verify-v0.1: A2, A3, A4, A5, A6, A7");
if (!existsSync(CLI)) {
	console.log("FAIL  build: packages/kerflet/dist/cli/main.js is missing; run pnpm build first");
	process.exit(1);
}
guardA2();
guardA3();
guardA4();
guardA5();
guardA6();
guardA7();
if (failures.length > 0) {
	console.error(`verify-v0.1: ${failures.length} check(s) failed`);
	for (const failure of failures) console.error(`  ${failure}`);
	process.exit(1);
}
console.log("verify-v0.1: all checks passed");

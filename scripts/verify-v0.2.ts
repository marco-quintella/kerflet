import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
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

function listTests(dir: string): string[] {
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


const doc = read("docs/failure-modes.md");
const v02 = [...doc.matchAll(/^\|\s*(F\d\d)\s*\|[^\n]*\|\s*v0\.2\s*\|/gm)].map((match) => match[1] as string);
const testText = listTests("tests").map((file) => read(file)).join("\n");
const missing = v02.filter((id) => !testText.includes(`"${id} `) && !testText.includes(`'${id} `));
check("v0.2 failure modes have tests", v02.length >= 3 && missing.length === 0, `v0.2 rows=${v02.length}, missing=${missing.join(",") || "none"}`);

const pkg = JSON.parse(read("packages/kerflet/package.json")) as {
	version?: string;
	peerDependencies?: Record<string, string>;
	peerDependenciesMeta?: Record<string, { optional?: boolean }>;
};
const versionParts = (pkg.version ?? "").split(".").map((part) => Number(part));
const versionAtLeastV02 =
	versionParts.length === 3 &&
	versionParts.every((part) => Number.isInteger(part) && part >= 0) &&
	(versionParts[0] > 0 || versionParts[1] > 2 || (versionParts[1] === 2 && versionParts[2] >= 0));
check("v0.2 package version or later", versionAtLeastV02, `version=${pkg.version ?? "missing"}`);
check(
	"SQLite runtime has no dependencies and PostgreSQL is installed by the app",
	Object.keys((pkg as { dependencies?: Record<string, string> }).dependencies ?? {}).length === 0 &&
		pkg.peerDependencies?.pg === undefined,
	`peer=${pkg.peerDependencies?.pg ?? "absent"}`,
);

for (const path of [
	"packages/kerflet/src/driver.ts",
	"packages/kerflet/src/postgres/driver.ts",
	"packages/kerflet/src/cli/commands/init.ts",
	"bench/agent-eval/runner.ts",
	"bench/agent-eval/checks.mjs",
	"bench/agent-eval/PROTOCOL.md",
	"bench/agent-eval/selftest/good-agent.mjs",
	"bench/agent-eval/selftest/lazy-agent.mjs",
	"bench/agent-eval/selftest/tamper-agent.mjs",
	"bench/agent-eval/selftest/failing-agent.mjs",
	"bench/agent-eval/report.md",
	"bench/agent-eval/report-haiku.md",
	"bench/agent-eval/report-qwen.md",
]) {
	check(`file exists ${path}`, existsSync(join(ROOT, path)), "missing");
}

const evalTasks = JSON.parse(read("bench/agent-eval/tasks.json")) as Array<{ id: string; allow: string[] }>;
check(
	"agent-eval has ten tasks with explicit allowed edits",
	evalTasks.length === 10 && evalTasks.every((task) => Array.isArray(task.allow) && task.allow.length > 0),
	`tasks=${evalTasks.length}`,
);

const llms = read("docs/llms.txt");
check(
	"agent guide covers dialect, init and nested with",
	llms.includes('dialect: "postgres"') && llms.includes("kerflet init") && llms.includes("up to two relation levels"),
	"missing v0.2 guidance",
);

const ci = read(".github/workflows/ci.yml");
check(
	"CI runs the PostgreSQL parity suite",
	ci.includes("KERFLET_TEST_POSTGRES_URL") && ci.includes("postgres:17-alpine"),
	"no postgres service in ci.yml",
);

if (failures.length > 0) {
	console.error(`verify-v0.2: ${failures.length} check(s) failed`);
	process.exit(1);
}
console.log("verify-v0.2: all checks passed");

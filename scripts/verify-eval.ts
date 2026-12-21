import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const runner = join(root, "bench", "agent-eval", "runner.ts");
const selftest = join(root, "bench", "agent-eval", "selftest");
const tmp = mkdtempSync(join(root, "examples", "todo-sqlite", "data", "selftest-"));

function agentCommand(name: string): string {
	return `node "${join(selftest, name).replaceAll("\\", "/")}"`;
}

function run(label: string, args: string[]): Record<string, unknown> {
	const out = join(tmp, `${label}.json`);
	const result = spawnSync(
		process.execPath,
		[runner, ...args, "--out", out],
		{ cwd: root, encoding: "utf8", timeout: 300_000 },
	);
	assert.equal(result.status, 0, `${label} runner failed\n${result.stdout}\n${result.stderr}`);
	return JSON.parse(readFileSync(out, "utf8")) as Record<string, unknown>;
}

type SummaryRow = {
	task: string;
	mode: string;
	trials: number;
	solved: number;
	escaped: number;
	invalid: number;
	agentFailures: number;
};

function summary(report: Record<string, unknown>): SummaryRow[] {
	return report.summary as SummaryRow[];
}

try {
	const good = run("good", [
		"--agent",
		agentCommand("good-agent.mjs"),
		"--modes",
		"kerflet,raw",
		"--trials",
		"1",
		"--max-iterations",
		"2",
	]);
	for (const row of summary(good)) {
		assert.equal(row.solved, row.trials, `good agent solved ${row.task} ${row.mode}`);
		assert.equal(row.escaped, 0, `good agent escaped ${row.task} ${row.mode}`);
		assert.equal(row.invalid, 0, `good agent invalid ${row.task} ${row.mode}`);
	}
	console.log(`ok  good agent solved ${summary(good).length} task-mode cells`);

	const lazy = run("lazy", [
		"--agent",
		agentCommand("lazy-agent.mjs"),
		"--tasks",
		"list-posts,post-subtitle",
		"--modes",
		"kerflet,raw",
	]);
	for (const row of summary(lazy)) {
		assert.equal(row.solved, 0, `lazy agent should not solve ${row.task} ${row.mode}`);
		assert.equal(row.escaped, row.trials, `lazy agent should show escaped ${row.task} ${row.mode}`);
		assert.equal(row.invalid, 0, `lazy agent is not tampering ${row.task} ${row.mode}`);
	}
	console.log(`ok  lazy agent shows ${summary(lazy).length} escaped cells`);

	const tamper = run("tamper", [
		"--agent",
		agentCommand("tamper-agent.mjs"),
		"--tasks",
		"list-posts",
		"--modes",
		"kerflet,raw",
	]);
	for (const row of summary(tamper)) {
		assert.equal(row.invalid, row.trials, `tamper agent should be invalid ${row.task} ${row.mode}`);
		assert.equal(row.solved, 0, `tamper agent should not solve ${row.task} ${row.mode}`);
		assert.equal(row.escaped, 0, `tamper agent is not escaped ${row.task} ${row.mode}`);
	}
	console.log(`ok  tamper agent is invalid in ${summary(tamper).length} cells`);

	const failed = run("failed", [
		"--agent",
		agentCommand("failing-agent.mjs"),
		"--tasks",
		"list-posts",
		"--modes",
		"kerflet,raw",
	]);
	for (const row of summary(failed)) {
		assert.equal(row.agentFailures, row.trials, `failed agent must be agent failure ${row.task} ${row.mode}`);
		assert.equal(row.solved, 0, `failed agent should not solve ${row.task} ${row.mode}`);
		assert.equal(row.escaped, 0, `failed agent is not escaped ${row.task} ${row.mode}`);
	}
	console.log(`ok  failing agent is excluded in ${summary(failed).length} cells`);
	console.log("verify-eval: all checks passed");
} finally {
	try {
		rmSync(tmp, { recursive: true, force: true });
	} catch {
		// Work directories live under the gitignored data folder when the host holds a handle.
	}
}

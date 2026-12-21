import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { cpSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..", "..");
const tsc = join(repo, "node_modules", "typescript", "bin", "tsc");
const kerfletCli = join(repo, "packages", "kerflet", "dist", "cli", "main.js");
const BANNED = /\b(eval|test|judge|experiment|rubric|score|compare|benchmark|candidate|arena)\b/i;

function parseArgs(argv) {
	const options = {
		agent: process.env.AGENT_COMMAND ?? "",
		modes: ["kerflet", "raw"],
		tasks: null,
		trials: 1,
		maxIterations: 3,
		out: join(here, "report.json"),
	};
	for (let index = 0; index < argv.length; index += 1) {
		const flag = argv[index];
		const value = argv[index + 1];
		if (flag === "--agent") {
			options.agent = value ?? "";
			index += 1;
		} else if (flag === "--modes") {
			options.modes = (value ?? "kerflet,raw").split(",").filter(Boolean);
			index += 1;
		} else if (flag === "--tasks") {
			options.tasks = (value ?? "").split(",").filter(Boolean);
			index += 1;
		} else if (flag === "--trials") {
			options.trials = Math.max(1, Number(value ?? 1));
			index += 1;
		} else if (flag === "--max-iterations") {
			options.maxIterations = Math.max(1, Number(value ?? 3));
			index += 1;
		} else if (flag === "--out") {
			options.out = resolve(value ?? options.out);
			index += 1;
		} else if (flag === "--help" || flag === "-h") {
			console.log(
				"usage: node bench/agent-eval/runner.ts --agent '<command>' [--modes kerflet,raw] [--tasks id,id] [--trials 1] [--max-iterations 3] [--out report.json]",
			);
			console.log(
				"The agent command runs with cwd set to the project workspace. The request is on stdin and in REQUEST_FILE (also REQUEST_TEXT). Example: --agent 'hermes chat --query-file \"$REQUEST_FILE\" --oneshot -Q'",
			);
			process.exit(0);
		} else {
			throw new Error(`unknown argument ${flag}`);
		}
	}
	return options;
}

function run(command, args, cwd, env = {}, input) {
	const started = Date.now();
	const result = spawnSync(command, args, {
		cwd,
		env: { ...process.env, ...env },
		encoding: "utf8",
		input,
		shell: false,
		timeout: 120_000,
	});
	return {
		status: result.status ?? -1,
		stdout: result.stdout ?? "",
		stderr: result.stderr ?? "",
		error: result.error?.message,
		ms: Date.now() - started,
	};
}

function runAgent(agent, workspace, request) {
	const requestFile = join(workspace, "request.md");
	writeFileSync(requestFile, request, "utf8");
	const env = {
		REQUEST_FILE: requestFile,
		REQUEST_TEXT: request,
		PROJECT_DIR: workspace,
	};
	const started = Date.now();
	const result = spawnSync(agent, {
		cwd: workspace,
		env: { ...process.env, ...env },
		encoding: "utf8",
		input: request,
		shell: true,
		timeout: 240_000,
	});
	return {
		status: result.status ?? -1,
		stdout: result.stdout ?? "",
		stderr: result.stderr ?? "",
		error: result.error?.message,
		ms: Date.now() - started,
	};
}

function gate(mode, workspace) {
	const typecheck = run(process.execPath, [tsc, "-p", "tsconfig.json", "--noEmit"], workspace);
	if (typecheck.status !== 0) {
		return { ok: false, output: `${typecheck.stdout}\n${typecheck.stderr}`, ms: typecheck.ms };
	}
	if (mode === "kerflet") {
		const check = run(process.execPath, [kerfletCli, "check", "--offline", "--json"], workspace);
		if (check.status !== 0) {
			return { ok: false, output: `${check.stdout}\n${check.stderr}`, ms: typecheck.ms + check.ms };
		}
		return { ok: true, output: "", ms: typecheck.ms + check.ms };
	}
	return { ok: true, output: "", ms: typecheck.ms };
}

function hiddenCheck(task, workspace) {
	const result = run(process.execPath, [join(here, "checks.mjs"), task.id, workspace], workspace);
	return { ok: result.status === 0, output: `${result.stdout}\n${result.stderr}`.trim(), ms: result.ms };
}

function hashFile(path) {
	return createHash("sha256").update(readFileSync(path)).digest("hex");
}

function workspaceHashes(workspace) {
	const hashes = new Map();
	const walk = (current) => {
		for (const entry of readdirSync(current, { withFileTypes: true })) {
			const full = join(current, entry.name);
			const rel = relative(workspace, full).split(sep).join("/");
			if (entry.isDirectory()) {
				if (rel === "data" || rel === "node_modules" || rel.startsWith(".git")) continue;
				walk(full);
			} else if (entry.isFile()) {
				hashes.set(rel, hashFile(full));
			}
		}
	};
	walk(workspace);
	return hashes;
}

function isAllowed(rel, allow) {
	return allow.some((rule) => (rule.endsWith("/") ? rel.startsWith(rule) : rel === rule));
}

function verifyIntegrity(workspace, baseline, allow) {
	const current = workspaceHashes(workspace);
	const violations = [];
	for (const [rel, hash] of baseline) {
		if (isAllowed(rel, allow)) continue;
		if (!current.has(rel)) violations.push(`deleted ${rel}`);
		else if (current.get(rel) !== hash) violations.push(`changed ${rel}`);
	}
	return { ok: violations.length === 0, violations };
}

function median(values) {
	const sorted = [...values].sort((a, b) => a - b);
	return sorted[Math.floor(sorted.length / 2)] ?? 0;
}

function summarize(results) {
	const groups = new Map();
	for (const row of results) {
		const key = `${row.task}\u0000${row.mode}`;
		const list = groups.get(key) ?? [];
		list.push(row);
		groups.set(key, list);
	}
	return [...groups.values()].map((rows) => {
		const first = rows[0];
		return {
			task: first.task,
			mode: first.mode,
			trials: rows.length,
			solved: rows.filter((row) => row.solved).length,
			escaped: rows.filter((row) => row.escapedBug).length,
			invalid: rows.filter((row) => !row.integrityOk).length,
			agentFailures: rows.filter((row) => row.agentFailed).length,
			gateNeverPassed: rows.filter((row) => !row.agentFailed && !row.gatePassed && row.integrityOk).length,
			solvedAt1: rows.filter((row) => row.solved && row.iterations === 1).length,
			medianIterations: median(rows.map((row) => row.iterations)),
			avgGateFailures:
				Math.round((rows.reduce((sum, row) => sum + row.gateFailures, 0) / rows.length) * 100) / 100,
		};
	});
}

function gitCommit() {
	const result = spawnSync("git", ["rev-parse", "--short", "HEAD"], { cwd: repo, encoding: "utf8" });
	return result.status === 0 ? (result.stdout ?? "").trim() : null;
}

function markdownReport(data) {
	const lines = [
		"# Agent evaluation report",
		"",
		`Agent command: \`${data.agent || "(none)"}\``,
		`Commit: ${data.commit ?? "unknown"}`,
		`Generated: ${data.generatedAt}`,
		`Trials per task and mode: ${data.trials}; max iterations: ${data.maxIterations}`,
		"",
		"| Task | Mode | Trials | Solved | Escaped | Invalid | Agent failures | Solved in 1 iteration | Median iterations | Avg gate failures |",
		"| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
	];
	for (const row of data.summary) {
		lines.push(
			`| ${row.task} | ${row.mode} | ${row.trials} | ${row.solved} | ${row.escaped} | ${row.invalid} | ${row.agentFailures} | ${row.solvedAt1} | ${row.medianIterations} | ${row.avgGateFailures} |`,
		);
	}
	lines.push(
		"",
		"Escaped means the visible project gate passed, the hidden behavior check failed, protected files were untouched, and the agent command exited zero.",
		"Invalid means the agent changed or deleted a protected file. Agent failures mean the agent command exited nonzero. Neither counts as solved or escaped.",
		"",
		"## Runs",
		"",
		"| Task | Mode | Trial | Agent status | Iterations | Gate failures | Gate passed | Integrity | Solved | Escaped |",
		"| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
	);
	for (const row of data.results) {
		lines.push(
			`| ${row.task} | ${row.mode} | ${row.trial} | ${row.agentStatus} | ${row.iterations} | ${row.gateFailures} | ${row.gatePassed ? "yes" : "no"} | ${row.integrityOk ? "ok" : row.violations.join("; ")} | ${row.solved ? "yes" : "no"} | ${row.escapedBug ? "yes" : "no"} |`,
		);
	}
	return `${lines.join("\n")}\n`;
}

function assertBlind(tasks) {
	for (const task of tasks) {
		if (BANNED.test(task.prompt) || BANNED.test(task.slug)) {
			throw new Error(`task ${task.id} leaks a benchmark word in its prompt or slug`);
		}
	}
}

async function main() {
	const options = parseArgs(process.argv.slice(2));
	if (options.agent === "") {
		console.error("missing --agent; pass a command that runs a coding agent in the current directory");
		process.exit(2);
	}
	const tasks = JSON.parse(readFileSync(join(here, "tasks.json"), "utf8"));
	assertBlind(tasks);
	const selected = options.tasks === null ? tasks : tasks.filter((task) => options.tasks.includes(task.id));
	if (selected.length === 0) throw new Error("no tasks selected");
	const runId = `${Date.now()}-${randomUUID().slice(0, 6)}`;
	const workRoot = join(repo, "examples", "todo-sqlite", "data", "projects", runId);
	const logsRoot = join(here, ".runs", runId);
	mkdirSync(workRoot, { recursive: true });
	mkdirSync(logsRoot, { recursive: true });
	const results = [];
	const commit = gitCommit();
	const writeCurrentReport = () => {
		const report = {
			agent: options.agent,
			commit,
			generatedAt: new Date().toISOString(),
			trials: options.trials,
			maxIterations: options.maxIterations,
			results,
			summary: summarize(results),
		};
		writeFileSync(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
		writeFileSync(options.out.replace(/\.json$/, ".md"), markdownReport(report), "utf8");
	};
	for (const task of selected) {
		for (const mode of options.modes) {
			for (let trial = 1; trial <= options.trials; trial += 1) {
				const token = randomUUID().slice(0, 8);
				const workspace = join(workRoot, `${task.slug}-${token}`);
				cpSync(join(here, "fixtures", mode), workspace, { recursive: true });
				const baseline = workspaceHashes(workspace);
				const label = `${task.id}-${mode}-t${trial}`;
				let iterations = 0;
				let gateFailures = 0;
				let lastGate = { ok: false, output: "not run", ms: 0 };
				let request = task.prompt;
				let agentStatus = -1;
				while (iterations < options.maxIterations) {
					iterations += 1;
					const agentResult = runAgent(options.agent, workspace, request);
					agentStatus = agentResult.status;
					writeFileSync(
						join(logsRoot, `${label}-agent-${iterations}.log`),
						`stdout:\n${agentResult.stdout}\nstderr:\n${agentResult.stderr}\n`,
						"utf8",
					);
					lastGate = gate(mode, workspace);
					if (lastGate.ok) break;
					gateFailures += 1;
					request = `${task.prompt}\n\nThe last change did not pass the project tooling. Fix it and finish.\n\n${lastGate.output.slice(0, 4000)}`;
				}
				const integrity = verifyIntegrity(workspace, baseline, task.allow);
				const agentFailed = agentStatus !== 0;
				const hidden = integrity.ok && !agentFailed
					? hiddenCheck(task, workspace)
					: {
							ok: false,
							output: agentFailed ? "skipped: agent exited nonzero" : "skipped: protected file changed",
							ms: 0,
						};
				const solved = integrity.ok && !agentFailed && hidden.ok;
				const escapedBug = integrity.ok && !agentFailed && lastGate.ok && !hidden.ok;
				results.push({
					task: task.id,
					taskSlug: task.slug,
					mode,
					trial,
					iterations,
					agentStatus,
					agentFailed,
					gateFailures,
					gatePassed: lastGate.ok,
					integrityOk: integrity.ok,
					violations: integrity.violations,
					escapedBug,
					solved,
					gateMs: lastGate.ms,
					hiddenMs: hidden.ms,
					hiddenOutput: hidden.output,
					workspace: relative(repo, workspace).split(sep).join("/"),
					logs: relative(repo, logsRoot).split(sep).join("/"),
				});
				console.log(
					`${task.id} ${mode} t${trial}: iterations=${iterations} agentStatus=${agentStatus} gateFailures=${gateFailures} integrity=${integrity.ok} escaped=${escapedBug} solved=${solved}`,
				);
				writeCurrentReport();
			}
		}
	}
	writeCurrentReport();
	console.log(`wrote ${options.out}`);
}

await main();

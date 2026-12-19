import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "..", "..");
const workRoot = join(repo, "examples", "todo-sqlite", "data", `eval-work-${Date.now()}`);
const tsc = join(repo, "node_modules", "typescript", "bin", "tsc");
const kerfletCli = join(repo, "packages", "kerflet", "dist", "cli", "main.js");

function parseArgs(argv) {
	const options = {
		agent: process.env.KERFLET_EVAL_AGENT ?? "",
		modes: ["kerflet", "raw"],
		tasks: null,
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
		} else if (flag === "--max-iterations") {
			options.maxIterations = Math.max(1, Number(value ?? 3));
			index += 1;
		} else if (flag === "--out") {
			options.out = resolve(value ?? options.out);
			index += 1;
		} else if (flag === "--help" || flag === "-h") {
			console.log(
				"usage: node bench/agent-eval/runner.ts --agent '<command>' [--modes kerflet,raw] [--tasks id,id] [--max-iterations 3] [--out report.json]",
			);
			console.log(
				"The agent command runs in the task workspace with cwd set to it. The prompt is on stdin and in KERFLET_EVAL_PROMPT_FILE. Example: --agent 'hermes chat -q \"$(cat \"$KERFLET_EVAL_PROMPT_FILE\")\"'",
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

function runAgent(options, workspace, prompt) {
	const promptFile = join(workspace, "prompt.md");
	writeFileSync(promptFile, prompt, "utf8");
	const env = {
		KERFLET_EVAL_PROMPT_FILE: promptFile,
		KERFLET_EVAL_PROMPT: prompt,
		KERFLET_EVAL_WORKSPACE: workspace,
	};
	const started = Date.now();
	const result = spawnSync(options.agent, {
		cwd: workspace,
		env: { ...process.env, ...env },
		encoding: "utf8",
		input: prompt,
		shell: true,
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

function gate(mode, workspace) {
	const typecheck = run(process.execPath, [tsc, "-p", "tsconfig.json", "--noEmit"], workspace);
	if (typecheck.status !== 0) {
		return { ok: false, output: `${typecheck.stdout}\n${typecheck.stderr}`, ms: typecheck.ms };
	}
	if (mode === "kerflet") {
		const check = run(
			process.execPath,
			[kerfletCli, "check", "--offline", "--json"],
			workspace,
			{},
		);
		if (check.status !== 0) {
			return { ok: false, output: `${check.stdout}\n${check.stderr}`, ms: typecheck.ms + check.ms };
		}
		return { ok: true, output: "", ms: typecheck.ms + check.ms };
	}
	return { ok: true, output: "", ms: typecheck.ms };
}

function hiddenCheck(task, workspace) {
	const result = run(
		process.execPath,
		[join(here, "checks.mjs"), task.id, workspace],
		workspace,
		{},
	);
	return { ok: result.status === 0, output: `${result.stdout}\n${result.stderr}`.trim(), ms: result.ms };
}

function markdownReport(data) {
	const lines = [
		"# Agent eval report",
		"",
		`Agent command: \`${data.agent || "(none)"}\``,
		`Generated: ${data.generatedAt}`,
		"",
		"| Task | Mode | Iterations | Gate failures | Escaped bug | Solved | Hidden check, ms |",
		"| --- | --- | --- | --- | --- | --- | --- |",
	];
	for (const row of data.results) {
		lines.push(
			`| ${row.task} | ${row.mode} | ${row.iterations} | ${row.gateFailures} | ${row.escapedBug ? "yes" : "no"} | ${row.solved ? "yes" : "no"} | ${row.hiddenMs} |`,
		);
	}
	lines.push("", "Escaped bug means the visible gate passed and the hidden check failed.");
	return `${lines.join("\n")}\n`;
}

async function main() {
	const options = parseArgs(process.argv.slice(2));
	if (options.agent === "") {
		console.error("missing --agent; pass a command that runs a coding agent in the current directory");
		console.error("see README.md for an example that uses hermes chat -q");
		process.exit(2);
	}
	const tasks = JSON.parse(readFileSync(join(here, "tasks.json"), "utf8"));
	const selected = options.tasks === null ? tasks : tasks.filter((task) => options.tasks.includes(task.id));
	mkdirSync(workRoot, { recursive: true });
	const results = [];
	for (const task of selected) {
		for (const mode of options.modes) {
			const workspace = join(workRoot, `${task.id}-${mode}`);
			cpSync(join(here, "fixtures", mode), workspace, { recursive: true });
			let iterations = 0;
			let gateFailures = 0;
			let lastGate = { ok: false, output: "not run", ms: 0 };
			let prompt = task.prompt;
			while (iterations < options.maxIterations) {
				iterations += 1;
				const agentResult = runAgent(options, workspace, prompt);
				writeFileSync(
					join(workspace, `agent-${iterations}.log`),
					`stdout:\n${agentResult.stdout}\nstderr:\n${agentResult.stderr}\n`,
					"utf8",
				);
				lastGate = gate(mode, workspace);
				if (lastGate.ok) break;
				gateFailures += 1;
				prompt = `${task.prompt}\n\nYour last attempt failed the project checks. Fix it and finish.\n\n${lastGate.output.slice(0, 4000)}`;
			}
			const hidden = hiddenCheck(task, workspace);
			results.push({
				task: task.id,
				mode,
				iterations,
				gateFailures,
				escapedBug: lastGate.ok && !hidden.ok,
				solved: hidden.ok,
				gateMs: lastGate.ms,
				hiddenMs: hidden.ms,
				hiddenOutput: hidden.output,
				workspace: relative(repo, workspace).split(sep).join("/"),
			});
			console.log(
				`${task.id} ${mode}: iterations=${iterations} gateFailures=${gateFailures} escaped=${lastGate.ok && !hidden.ok} solved=${hidden.ok}`,
			);
		}
	}
	const report = {
		agent: options.agent,
		generatedAt: new Date().toISOString(),
		results,
	};
	writeFileSync(options.out, `${JSON.stringify(report, null, 2)}\n`, "utf8");
	writeFileSync(options.out.replace(/\.json$/, ".md"), markdownReport(report), "utf8");
	console.log(`wrote ${options.out}`);
}

await main();

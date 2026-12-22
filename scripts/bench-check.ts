import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runCheck } from "../packages/kerflet/src/check/run-check.ts";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const WORK_ROOT = join(ROOT, "examples", "todo-sqlite", "data");
mkdirSync(WORK_ROOT, { recursive: true });
const dir = mkdtempSync(join(WORK_ROOT, "bench-check-"));
const CLI = join(ROOT, "packages", "kerflet", "dist", "cli", "main.js");

const SCHEMA = `import { boolean, defineSchema, id, index, integer, table, text, timestamp } from "@mq-dev/kerflet/schema";

export const users = table("users", {
\tid: id.integer(),
\temail: text().unique(),
\tname: text(),
\tcreatedAt: timestamp().defaultNow(),
});

export const todos = table(
\t"todos",
\t{
\t\tid: id.uuid(),
\t\tuserId: integer().references("users", { onDelete: "cascade" }),
\t\ttitle: text(),
\t\tdone: boolean().default(false),
\t\tcreatedAt: timestamp().defaultNow(),
\t},
\t[index("todos_user_done_idx", ["userId", "done"])],
);

export default defineSchema({ users, todos });
`;

const CONFIG = `import { defineConfig } from "@mq-dev/kerflet/config";

export default defineConfig({
\tschema: "./src/db/schema.ts",
\tdatabase: "./data/app.db",
\tmigrations: "./migrations",
});
`;

try {
	mkdirSync(join(dir, "src", "db"), { recursive: true });
	mkdirSync(join(dir, "migrations"), { recursive: true });
	writeFileSync(join(dir, "src", "db", "schema.ts"), SCHEMA, "utf8");
	writeFileSync(join(dir, "kerflet.config.ts"), CONFIG, "utf8");
	const create = spawnSync(process.execPath, [CLI, "migrate", "create", "--name", "init", "--json"], { cwd: dir, encoding: "utf8" });
	if (create.status !== 0) throw new Error(create.stdout + create.stderr);
	const apply = spawnSync(process.execPath, [CLI, "migrate", "apply", "--json"], { cwd: dir, encoding: "utf8" });
	if (apply.status !== 0) throw new Error(apply.stdout + apply.stderr);

	const options = {
		schemaPath: join(dir, "src", "db", "schema.ts"),
		databasePath: join(dir, "data", "app.db"),
		migrationsDir: join(dir, "migrations"),
	};
	const runs: number[] = [];
	let lastOk = false;
	for (let index = 0; index < 20; index += 1) {
		const start = performance.now();
		const result = await runCheck(options);
		runs.push(performance.now() - start);
		lastOk = result.ok;
	}
	runs.sort((a, b) => a - b);
	const middle = runs[Math.floor(runs.length / 2)] as number;
	const result = {
		runs: runs.length,
		medianMs: Number(middle.toFixed(1)),
		minMs: Number((runs[0] as number).toFixed(1)),
		maxMs: Number((runs.at(-1) as number).toFixed(1)),
		budgetMs: 250,
		ok: lastOk,
	};
	console.log(JSON.stringify(result, null, 2));
	if (!lastOk || middle > 250) {
		console.error("bench-check: check exceeded 250 ms or reported findings");
		process.exitCode = 1;
	}
} finally {
	rmSync(dir, { recursive: true, force: true });
}

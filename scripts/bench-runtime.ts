import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "../packages/mortise/src/client/client.ts";
import { randomUUID } from "node:crypto";
import { defineSchema, id, table, text, timestamp } from "../packages/mortise/src/schema/index.ts";
import { openSqliteDriver } from "../packages/mortise/src/sqlite/driver.ts";
import { diffModels } from "../packages/mortise/src/migrate/diff.ts";
import { emitMigrationSql } from "../packages/mortise/src/migrate/emit.ts";
import { emptySchemaModel } from "../packages/mortise/src/schema/model.ts";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
const WORK_ROOT = join(ROOT, "examples", "todo-sqlite", "data");
mkdirSync(WORK_ROOT, { recursive: true });
const dir = mkdtempSync(join(WORK_ROOT, "bench-runtime-"));

try {
	const schema = defineSchema({
		users: table("users", {
			id: id.integer(),
			email: text().unique(),
			name: text(),
			bio: text().nullable(),
			createdAt: timestamp().defaultNow(),
		}),
	});
	const database = join(dir, "app.db");
	const driver = openSqliteDriver(database);
	const diff = diffModels(emptySchemaModel(), schema.model);
	driver.exec(emitMigrationSql(diff, schema.model));
	driver.close();

	const db = createClient({ schema, database });
	const now = Date.now();
	const rows = Array.from({ length: 10_000 }, (_, index) => ({
		email: `bench-${index}-${randomUUID().slice(0, 8)}@example.com`,
		name: `User ${index}`,
	}));
	const startInsert = performance.now();
	await db.users.insertMany(rows);
	const insertMs = performance.now() - startInsert;

	const ids = (await db.users.findMany({ orderBy: [{ id: "asc" }] })).map((row) => row.id);
	const samples: number[] = [];
	for (let index = 0; index < 1000; index += 1) {
		const idValue = ids[index % ids.length] as number;
		const start = performance.now();
		await db.users.findOne({ where: { id: idValue } });
		samples.push(performance.now() - start);
	}
	await db.close();
	samples.sort((a, b) => a - b);
	const p50 = samples[Math.floor(samples.length / 2)] as number;
	const result = {
		insertMany10kMs: Number(insertMs.toFixed(1)),
		findOneP50Ms: Number(p50.toFixed(3)),
		findOneP95Ms: Number((samples[Math.floor(samples.length * 0.95)] as number).toFixed(3)),
		rows: rows.length,
		wallMs: Date.now() - now,
		budget: { insertMany10kMs: 1000, findOneP50Ms: 0.5 },
	};
	console.log(JSON.stringify(result, null, 2));
	if (result.insertMany10kMs > 1000) {
		console.error("bench-runtime: insertMany 10k exceeded 1000 ms");
		process.exitCode = 1;
	}
	if (result.findOneP50Ms > 0.5) {
		console.error("bench-runtime: findOne p50 exceeded 0.5 ms");
		process.exitCode = 1;
	}
} finally {
	rmSync(dir, { recursive: true, force: true });
}

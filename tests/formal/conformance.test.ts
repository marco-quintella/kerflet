import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeBooleanNumber, decodeTimestampValue, encodeBoolean } from "../../packages/kerflet/src/codec/kinds.ts";
import { KerfletError } from "../../packages/kerflet/src/errors.ts";
import { buildCondition, compileSqlite, hasAnyCondition, quoteIdent } from "../../packages/kerflet/src/query/compile.ts";
import type { QueryPlan } from "../../packages/kerflet/src/query/plan.ts";
import { defineSchema, id, table, text } from "../../packages/kerflet/src/schema/index.ts";
import { isValidIdentifier } from "../../packages/kerflet/src/schema/ident.ts";
import { IDENTIFIER_PATTERN, isDateInRange } from "../../packages/kerflet/src/schema/ident.ts";
import { REPO_ROOT } from "../helpers.ts";

interface IdentVector {
	input: string;
	valid: boolean;
}

interface WhereVector {
	input: Record<string, unknown>;
	valid: boolean;
}

interface UpdateVector {
	input: { set: string[]; where: Record<string, unknown> };
	valid: boolean;
}

interface BooleanVector {
	value: boolean;
	encoded: number;
}

interface TimestampVector {
	ms: number;
	valid: boolean;
}

interface Vectors {
	ident: IdentVector[];
	whereGuard: WhereVector[];
	updateGuard: UpdateVector[];
	boolean: BooleanVector[];
	timestamp: TimestampVector[];
}

const vectors = JSON.parse(
	readFileSync(join(REPO_ROOT, "formal", "lean", "vectors.json"), "utf8"),
) as Vectors;

const model = defineSchema({
	items: table("items", {
		id: id.integer(),
		name: text(),
		title: text(),
	}),
}).model;
const items = model.tables.get("items")!;

function errorCode(fn: () => unknown): string {
	try {
		fn();
	} catch (error) {
		if (error instanceof KerfletError) return error.code;
		throw error;
	}
	throw new Error("expected a KerfletError");
}

describe("formal conformance vectors", () => {
	it("identifier vectors match the typescript validator and SQL quoting", () => {
		expect(vectors.ident.length).toBeGreaterThan(0);
		for (const vector of vectors.ident) {
			expect(isValidIdentifier(vector.input), vector.input).toBe(vector.valid);
			expect(IDENTIFIER_PATTERN.test(vector.input), vector.input).toBe(vector.valid);
			if (vector.valid) {
				const quoted = quoteIdent(vector.input);
				expect(quoted, vector.input).toBe(`"${vector.input}"`);
				expect(quoted.split('"').length - 1, vector.input).toBe(2);
			}
		}
	});

	it("where guard vectors match the typescript filter guard and delete compiler", () => {
		expect(vectors.whereGuard.length).toBeGreaterThan(0);
		for (const vector of vectors.whereGuard) {
			const label = JSON.stringify(vector.input);
			expect(hasAnyCondition(vector.input), label).toBe(vector.valid);
			if (vector.valid) {
				const condition = buildCondition(items, vector.input);
				const compiled = compileSqlite({ kind: "delete", table: "items", where: condition }, model);
				expect(compiled.sql, label).toContain(" WHERE ");
				expect(compiled.sql, label).toContain('DELETE FROM "items"');
			} else {
				expect(errorCode(() => buildCondition(items, vector.input)), label).toBe("KRF4001");
			}
		}
		expect(
			errorCode(() =>
				compileSqlite({ kind: "delete", table: "items", where: undefined as never }, model),
			),
		).toBe("KRF4001");
		expect(
			errorCode(() =>
				compileSqlite(
					{
						kind: "update",
						table: "items",
						set: { name: "x" },
						where: undefined as never,
					} satisfies QueryPlan,
					model,
				),
			),
		).toBe("KRF4001");
	});

	it("update guard vectors match the typescript update compiler", () => {
		expect(vectors.updateGuard.length).toBeGreaterThan(0);
		for (const vector of vectors.updateGuard) {
			const label = JSON.stringify(vector.input);
			const set = Object.fromEntries(vector.input.set.map((column) => [column, "x"]));
			const where = buildCondition(items, vector.input.where);
			if (vector.valid) {
				const compiled = compileSqlite({ kind: "update", table: "items", set, where }, model);
				expect(compiled.sql, label).toMatch(/^UPDATE "items" SET /);
				expect(compiled.sql, label).toContain(" WHERE ");
			} else {
				expect(
					errorCode(() => compileSqlite({ kind: "update", table: "items", set, where }, model)),
					label,
				).toBe("KRF4006");
			}
		}
	});

	it("condition compilation quotes columns and binds values through the real compiler", () => {
		const where = buildCondition(items, { title: "x", or: [{ name: { like: "a%" } }, { id: { gt: 1 } }] });
		const compiled = compileSqlite({ kind: "select", table: "items", columns: ["id"], where, orderBy: [] }, model);
		expect(compiled.sql).toContain('"title" = ?');
		expect(compiled.sql).toContain('("name" LIKE ? OR "id" > ?)');
		expect(compiled.params).toEqual(["x", "a%", 1]);
		expect(compiled.sql).not.toContain("x");
	});

	it("boolean codec vectors round trip", () => {
		expect(vectors.boolean.length).toBeGreaterThan(0);
		for (const vector of vectors.boolean) {
			expect(encodeBoolean(vector.value)).toBe(vector.encoded);
			expect(decodeBooleanNumber(vector.encoded)).toBe(vector.value);
		}
	});

	it("timestamp codec vectors accept and reject the same bounds", () => {
		expect(vectors.timestamp.length).toBeGreaterThan(0);
		for (const vector of vectors.timestamp) {
			expect(decodeTimestampValue(vector.ms) !== null, String(vector.ms)).toBe(vector.valid);
			expect(isDateInRange(vector.ms), String(vector.ms)).toBe(vector.valid);
		}
	});
});

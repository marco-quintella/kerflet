import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { decodeBooleanNumber, decodeTimestampValue, encodeBoolean } from "../../packages/kerflet/src/codec/kinds.ts";
import { hasAnyCondition } from "../../packages/kerflet/src/query/compile.ts";
import { isValidIdentifier } from "../../packages/kerflet/src/schema/ident.ts";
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

describe("formal conformance vectors", () => {
	it("identifier vectors match the typescript validator", () => {
		expect(vectors.ident.length).toBeGreaterThan(0);
		for (const vector of vectors.ident) {
			expect(isValidIdentifier(vector.input), vector.input).toBe(vector.valid);
		}
	});

	it("where guard vectors match the typescript guard", () => {
		expect(vectors.whereGuard.length).toBeGreaterThan(0);
		for (const vector of vectors.whereGuard) {
			expect(hasAnyCondition(vector.input), JSON.stringify(vector.input)).toBe(vector.valid);
		}
	});

	it("update guard vectors match the typescript guard", () => {
		expect(vectors.updateGuard.length).toBeGreaterThan(0);
		for (const vector of vectors.updateGuard) {
			const valid = vector.input.set.length > 0 && hasAnyCondition(vector.input.where);
			expect(valid, JSON.stringify(vector.input)).toBe(vector.valid);
		}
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
		}
	});
});

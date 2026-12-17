import { describe, expect, it } from "vitest";
import { DEFAULT_HINTS, ERROR_MESSAGES, KerfletError, docsUrl } from "../packages/kerflet/src/errors.ts";

const CATALOG = [
	"KRF1001",
	"KRF1002",
	"KRF1003",
	"KRF1004",
	"KRF1005",
	"KRF1006",
	"KRF1007",
	"KRF1008",
	"KRF1009",
	"KRF1010",
	"KRF3001",
	"KRF3002",
	"KRF3003",
	"KRF3004",
	"KRF3005",
	"KRF3006",
	"KRF3007",
	"KRF3008",
	"KRF3009",
	"KRF3010",
	"KRF4001",
	"KRF4002",
	"KRF4003",
	"KRF4004",
	"KRF4005",
	"KRF4006",
	"KRF4007",
	"KRF4008",
	"KRF4009",
	"KRF5001",
	"KRF5002",
	"KRF5003",
	"KRF5004",
	"KRF5005",
] as const;

describe("error catalog", () => {
	it("every catalog code has a message, a hint and a docs anchor", () => {
		expect(Object.keys(ERROR_MESSAGES).sort()).toEqual([...CATALOG].sort());
		for (const code of CATALOG) {
			const error = new KerfletError({ code, detail: ["probe"] });
			expect(error.message, code).toBe(ERROR_MESSAGES[code]);
			expect(error.hint, code).toBe(DEFAULT_HINTS[code]);
			expect(error.hint.length, code).toBeGreaterThan(0);
			expect(error.docs, code).toBe(docsUrl(code));
			expect(error.docs, code).toContain(`#${code.toLowerCase()}`);
			expect(error.toJSON().code).toBe(code);
			expect(error.toJSON().hint).toBe(DEFAULT_HINTS[code]);
		}
	});

	it("keeps the overridden hint and a clean string form", () => {
		const error = new KerfletError({ code: "KRF3006", detail: ["missing column  users.bio"], hint: "kerflet migrate create --name add-users-bio" });
		expect(error.hint).toBe("kerflet migrate create --name add-users-bio");
		expect(error.name).toBe("KerfletError");
		expect(String(error)).toBe("KerfletError: database differs from schema");
		expect(error.toJSON().hint).toBe("kerflet migrate create --name add-users-bio");
	});
});

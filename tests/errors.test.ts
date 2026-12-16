import { describe, expect, it } from "vitest";
import { DEFAULT_HINTS, ERROR_MESSAGES, MortiseError, docsUrl } from "../packages/mortise/src/errors.ts";

const CATALOG = [
	"MTS1001",
	"MTS1002",
	"MTS1003",
	"MTS1004",
	"MTS1005",
	"MTS1006",
	"MTS1007",
	"MTS1008",
	"MTS3001",
	"MTS3002",
	"MTS3003",
	"MTS3004",
	"MTS3005",
	"MTS3006",
	"MTS3007",
	"MTS3008",
	"MTS3009",
	"MTS4001",
	"MTS4002",
	"MTS4003",
	"MTS4004",
	"MTS4005",
	"MTS4006",
	"MTS4007",
	"MTS4008",
	"MTS4009",
	"MTS5001",
	"MTS5002",
	"MTS5003",
	"MTS5004",
] as const;

describe("error catalog", () => {
	it("every catalog code has a message, a hint and a docs anchor", () => {
		expect(Object.keys(ERROR_MESSAGES).sort()).toEqual([...CATALOG].sort());
		for (const code of CATALOG) {
			const error = new MortiseError({ code, detail: ["probe"] });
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
		const error = new MortiseError({ code: "MTS3006", detail: ["missing column  users.bio"], hint: "mortise migrate create --name add-users-bio" });
		expect(error.hint).toBe("mortise migrate create --name add-users-bio");
		expect(error.name).toBe("MortiseError");
		expect(String(error)).toBe("MortiseError: database differs from schema");
		expect(error.toJSON().hint).toBe("mortise migrate create --name add-users-bio");
	});
});

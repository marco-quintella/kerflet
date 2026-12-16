import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { DEFAULT_HINTS, ERROR_MESSAGES, docsUrl } from "../packages/mortise/src/errors.ts";
import * as clientEntry from "../packages/mortise/src/index.ts";
import * as schemaEntry from "../packages/mortise/src/schema/index.ts";
import * as configEntry from "../packages/mortise/src/config/define.ts";
import lintEntry from "../packages/mortise/src/lint/eslint-preset.ts";
import { REPO_ROOT } from "./helpers.ts";

const llms = readFileSync(join(REPO_ROOT, "docs", "llms.txt"), "utf8");
const errorsDoc = readFileSync(join(REPO_ROOT, "docs", "errors.md"), "utf8");

function mentions(text: string, name: string): boolean {
	return new RegExp(`(^|[^A-Za-z0-9_])${name}([^A-Za-z0-9_]|$)`, "m").test(text);
}

describe("docs sync", () => {
	it("F37 docs list every public export so agents do not invent APIs", () => {
		const exportsToCheck: string[] = [
			...Object.keys(clientEntry),
			...Object.keys(schemaEntry),
			...Object.keys(configEntry),
		];
		expect(exportsToCheck.length).toBeGreaterThan(10);
		for (const name of exportsToCheck) {
			expect(mentions(llms, name), `export ${name} missing from docs/llms.txt`).toBe(true);
		}
		expect(Array.isArray(lintEntry)).toBe(true);
		expect(llms).toContain("mortise-orm/lint");
		expect(llms).toContain("no-floating-promises");
	});

	it("error codes in the catalog match the runtime ERROR_MESSAGES table", () => {
		const docCodes = new Set([...errorsDoc.matchAll(/<a id="mts\d{4}"><\/a>(MTS\d{4})/g)].map((match) => match[1]));
		const codeKeys = new Set(Object.keys(ERROR_MESSAGES));
		expect([...docCodes].sort()).toEqual([...codeKeys].sort());
		for (const code of docCodes) {
			expect(errorsDoc).toContain(`<a id="${code?.toLowerCase()}"></a>${code}`);
		}
	});

	it("every catalog code has a default hint and a resolvable docs link", () => {
		for (const code of Object.keys(ERROR_MESSAGES) as Array<keyof typeof ERROR_MESSAGES>) {
			expect(DEFAULT_HINTS[code]?.length ?? 0).toBeGreaterThan(0);
			expect(errorsDoc).toContain(`id="${code.toLowerCase()}"`);
			expect(docsUrl(code)).toBe(
				`https://github.com/marco-quintella/mortise/blob/main/docs/errors.md#${code.toLowerCase()}`,
			);
		}
	});
});

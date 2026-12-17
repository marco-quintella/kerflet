import { readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REPO_ROOT } from "../helpers.ts";

describe("dependency overrides", () => {
	it("removes the vulnerable uri-js, minimatch, and picomatch versions from the lockfile", () => {
		const lock = readFileSync(join(REPO_ROOT, "pnpm-lock.yaml"), "utf8");
		expect(lock).not.toContain("uri-js@4.4.1");
		expect(lock).toContain("uri-js-replace@1.0.3");
		expect(lock).not.toMatch(/minimatch@3\./);
		expect(lock).toMatch(/minimatch@11\.\d+\.\d+/);
		expect(lock).not.toContain("picomatch@4.0.7");
		expect(lock).toContain("picomatch@file:vendor/picomatch");
	});

	it("uses the patched picomatch that matches newlines in globstars", () => {
		const require = createRequire(import.meta.url);
		const picomatch = require(join(REPO_ROOT, "vendor/picomatch/index.js")) as (
			pattern: string,
		) => (input: string) => boolean;
		expect(picomatch("**")("hello\nworld")).toBe(true);
		expect(picomatch("**/*")("foo/hello\nworld")).toBe(true);
		expect(picomatch("**/bar")("foo\nbar/bar")).toBe(true);
		expect(picomatch("**")("hello\rworld")).toBe(true);

		const utils = require(join(REPO_ROOT, "vendor/picomatch/lib/utils.js")) as {
			removeBackslashes(value: string): string;
		};
		expect(utils.removeBackslashes("a\\*b")).toBe("a*b");
		expect(utils.removeBackslashes("[a\\b]")).toBe("[a\\b]");
		expect(utils.removeBackslashes("\\[a\\b]")).toBe("[a\\b]");
		expect(utils.removeBackslashes("a\\\\b")).toBe("ab");
	});

	it("runs ajv through uri-js-replace with schema references intact", () => {
		const eslintRequire = createRequire(realpathSync(join(REPO_ROOT, "node_modules/eslint/package.json")));
		const ajvPath = realpathSync(eslintRequire.resolve("ajv"));
		const ajvRequire = createRequire(ajvPath);
		expect(ajvRequire.resolve("uri-js")).toContain("uri-js-replace");

		const uri = ajvRequire("uri-js") as {
			parse(input: string): { scheme?: string; query?: string };
		};
		expect(uri.parse("mailto:?to")).toMatchObject({ scheme: "mailto", query: "to" });

		const Ajv = ajvRequire("ajv") as new () => {
			compile(schema: Record<string, unknown>): (data: unknown) => boolean;
		};
		const validate = new Ajv().compile({
			$id: "http://example.com/root.json",
			definitions: { name: { type: "string" } },
			type: "object",
			properties: { name: { $ref: "#/definitions/name" } },
		});
		expect(validate({ name: "kerflet" })).toBe(true);
		expect(validate({ name: 7 })).toBe(false);
	});
});

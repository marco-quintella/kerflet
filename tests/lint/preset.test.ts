import { ESLint } from "eslint";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import preset from "../../packages/kerflet/src/lint/eslint-preset.ts";
import { REPO_ROOT } from "../helpers.ts";

const fixturesDir = join(REPO_ROOT, "tests", "lint-fixtures");

interface LintMessage {
	ruleId: string | null;
}

const messagesByFile = new Map<string, LintMessage[]>();

async function createLinter(): Promise<ESLint> {
	return new ESLint({
		cwd: fixturesDir,
		overrideConfigFile: true,
		overrideConfig: [
			...(preset as unknown as Record<string, unknown>[]),
			{
				files: ["**/*.ts"],
				languageOptions: {
					parserOptions: { projectService: true, tsconfigRootDir: fixturesDir },
				},
			},
		] as never,
	});
}

describe("lint preset", () => {
	beforeAll(async () => {
		const eslint = await createLinter();
		const results = await eslint.lintFiles([join(fixturesDir, "bad.ts"), join(fixturesDir, "good.ts")]);
		for (const result of results) {
			const name = result.filePath.replaceAll("\\", "/").split("/").at(-1) as string;
			messagesByFile.set(
				name,
				result.messages.map((message) => ({ ruleId: message.ruleId })),
			);
		}
	}, 60000);

	it("F13 no-floating-promises flags a query-like promise that is not awaited", () => {
		const rules = (messagesByFile.get("bad.ts") ?? []).map((message) => message.ruleId);
		expect(rules).toContain("@typescript-eslint/no-floating-promises");
		const goodRules = (messagesByFile.get("good.ts") ?? []).map((message) => message.ruleId);
		expect(goodRules).toEqual([]);
	});

	it("F38 no-explicit-any and ban-ts-comment are errors", () => {
		const rules = (messagesByFile.get("bad.ts") ?? []).map((message) => message.ruleId);
		expect(rules).toContain("@typescript-eslint/no-explicit-any");
		expect(rules).toContain("@typescript-eslint/ban-ts-comment");
	});
});

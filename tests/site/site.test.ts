import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { parseErrors } from "../../scripts/site/errors.ts";
import { buildSite } from "../../scripts/site/build-site.ts";

const DATA_ROOT = join(process.cwd(), "data");
let outDir = "";

const ROUTES = [
	"index.html",
	"404.html",
	"docs/quickstart/index.html",
	"docs/design/index.html",
	"docs/errors/index.html",
	"docs/failure-modes/index.html",
	"docs/tla/index.html",
	"docs/lean/index.html",
	"docs/agents/index.html",
	"docs/scope/index.html",
	"docs/identity/index.html",
	"docs/naming/index.html",
];

function readSite(path: string): string {
	return readFileSync(join(outDir, path), "utf8");
}

function localReferences(html: string): { attr: string; value: string }[] {
	const refs: { attr: string; value: string }[] = [];
	for (const attr of ["href", "src"]) {
		const pattern = new RegExp(`${attr}="([^"]+)"`, "g");
		for (const match of html.matchAll(pattern)) {
			refs.push({ attr, value: match[1] as string });
		}
	}
	return refs;
}

function resolveReference(pagePath: string, value: string): string {
	const pathPart = value.split("#")[0] ?? "";
	return resolve(join(outDir, pagePath, ".."), decodeURIComponent(pathPart));
}

beforeAll(() => {
	mkdirSync(DATA_ROOT, { recursive: true });
	outDir = mkdtempSync(join(DATA_ROOT, "site-"));
	buildSite(outDir);
});

afterAll(() => {
	rmSync(outDir, { recursive: true, force: true });
});

describe("docs site build", () => {
	it("writes every route, asset, and raw agent artifact", () => {
		const result = buildSite(outDir);
		expect(result.errorCount).toBe(34);
		for (const route of ROUTES) {
			expect(readSite(route).length).toBeGreaterThan(1000);
		}
		expect(readSite("assets/site.css")).toContain(".table-scroll");
		expect(readSite("assets/site.js")).toContain("KERFLET_ERRORS");
		expect(readFileSync(join(outDir, "assets/logo/lockup-light.svg"), "utf8")).toContain("<svg");
		expect(readSite("llms.txt")).toBe(readFileSync(join(process.cwd(), "docs/llms.txt"), "utf8"));
		expect(readSite(".nojekyll")).toBe("");
		expect(readSite("robots.txt")).toContain("Allow: /");
	});

	it("keeps every local link, asset, and fragment resolvable", () => {
		for (const route of ROUTES) {
			const html = readSite(route);
			for (const ref of localReferences(html)) {
				if (/^(https?:|mailto:|data:)/.test(ref.value)) continue;
				const [pathPart, fragment] = ref.value.split("#");
				if ((pathPart ?? "") === "") {
					if (fragment !== undefined && fragment !== "") {
						expect(html, `${route} missing fragment ${fragment}`).toContain(`id="${fragment}"`);
					}
					continue;
				}
				let target = resolveReference(route, ref.value);
				expect(existsSync(target), `${route} broken ${ref.value}`).toBe(true);
				if (statSync(target).isDirectory()) target = join(target, "index.html");
				const targetHtml = readFileSync(target, "utf8");
				expect(targetHtml.length, `${route} broken ${ref.value}`).toBeGreaterThan(0);
				if (fragment !== undefined && fragment !== "" && target.endsWith(".html")) {
					expect(targetHtml, `${route} ${ref.value} missing fragment`).toContain(`id="${fragment}"`);
				}
			}
		}
	});

	it("renders the error catalog statically and embeds the same data for filtering", () => {
		const errorsHtml = readSite("docs/errors/index.html");
		expect((errorsHtml.match(/class="err-row"/g) ?? []).length).toBe(34);
		expect(errorsHtml).toContain('id="krf1001"');
		expect(errorsHtml).toContain('id="krf4008"');
		expect(errorsHtml).toContain("Showing 34 of 34 codes");
		expect(errorsHtml).toContain('data-family="config"');
		const match = /window\.KERFLET_ERRORS = (\[.*?\]);<\/script>/s.exec(errorsHtml);
		expect(match).not.toBeNull();
		const data = JSON.parse(match?.[1] ?? "[]") as { code: string }[];
		expect(data).toHaveLength(34);
		expect(data[0]?.code).toBe("KRF1001");
		const markdown = readFileSync(join(process.cwd(), "docs/errors.md"), "utf8");
		expect(parseErrors(markdown)).toHaveLength(34);
	});

	it("renders markdown tables, lists, task items, headings, and rewritten links", () => {
		const design = readSite("docs/design/index.html");
		expect(design).toContain('<h2 id="tenets">Tenets</h2>');
		expect(design).toContain("table-scroll");
		expect(design).toContain('href="../../docs/errors/"');
		expect(design).not.toContain('href="../../docs/design.md"');
		expect(design).toContain("Target | null");
		expect(design).not.toContain("**");
		expect((design.match(/class="toc-links"/g) ?? []).length).toBe(1);

		const failureModes = readSite("docs/failure-modes/index.html");
		expect((failureModes.match(/class="table-scroll"/g) ?? []).length).toBe(8);

		const scope = readSite("docs/scope/index.html");
		expect((scope.match(/class="task-list"/g) ?? []).length).toBe(12);
		expect((scope.match(/class="task-box"/g) ?? []).length).toBe(36);

		const agents = readSite("docs/agents/index.html");
		expect(agents).toContain('href="../../llms.txt"');
		expect(agents).toContain('href="../../assets/site.css"');
		expect(agents).toContain("Raw llms.txt");

		const quickstart = readSite("docs/quickstart/index.html");
		expect(quickstart).toContain('id="code-schema"');
		expect(quickstart).toContain('href="../../docs/design/"');
	});

	it("serves the home page with production links and the one-line headline", () => {
		const home = readSite("index.html");
		expect(home).toContain('<h1 id="hero-title">Cut to fit<span class="stop">.</span></h1>');
		expect(home).toContain('href="docs/quickstart/"');
		expect(home).toContain('href="docs/agents/"');
		expect(home).toContain('href="docs/failure-modes/"');
		expect(home).toContain('href="assets/site.css"');
		expect(home).not.toContain("quickstart.html");
		expect(home).not.toContain("docs/llms.txt");
		expect(home).not.toContain("prototype.js");
	});
});

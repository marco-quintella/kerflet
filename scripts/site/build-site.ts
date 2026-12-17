import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseErrors } from "./errors.ts";
import { getPages, renderDocsPage, renderErrorsPage, renderHomePage, renderNotFoundPage } from "./pages.ts";

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

export interface SiteBuildResult {
	outDir: string;
	htmlFiles: string[];
	errorCount: number;
}

export function buildSite(outDir: string = join(REPO_ROOT, "site", "dist")): SiteBuildResult {
	const target = resolve(outDir);
	rmSync(target, { recursive: true, force: true });
	mkdirSync(target, { recursive: true });

	const htmlFiles: string[] = [];
	const writePage = (relativePath: string, html: string): void => {
		const fullPath = join(target, relativePath);
		mkdirSync(dirname(fullPath), { recursive: true });
		writeFileSync(fullPath, html, "utf8");
		htmlFiles.push(relativePath);
	};

	writePage("index.html", renderHomePage());

	for (const item of getPages()) {
		const markdown = readFileSync(join(REPO_ROOT, item.source), "utf8");
		const html = item.kind === "quickstart" || item.slug === "quickstart"
			? renderDocsPage(item, markdown)
			: item.kind === "errors" || item.slug === "errors"
				? renderErrorsPage(markdown)
				: renderDocsPage(item, markdown);
		writePage(join("docs", item.slug, "index.html"), html);
	}

	writePage("404.html", renderNotFoundPage());

	const assetsDir = join(target, "assets");
	mkdirSync(assetsDir, { recursive: true });
	const css = `${readFileSync(join(REPO_ROOT, "site", "theme", "site.css"), "utf8")}\n${readFileSync(join(REPO_ROOT, "site", "theme", "docs.css"), "utf8")}`;
	writeFileSync(join(assetsDir, "site.css"), css, "utf8");
	writeFileSync(join(assetsDir, "site.js"), readFileSync(join(REPO_ROOT, "site", "theme", "site.js"), "utf8"), "utf8");
	cpSync(join(REPO_ROOT, "assets", "logo"), join(assetsDir, "logo"), { recursive: true });

	const llms = readFileSync(join(REPO_ROOT, "docs", "llms.txt"), "utf8");
	writeFileSync(join(target, "llms.txt"), llms, "utf8");
	writeFileSync(join(target, ".nojekyll"), "", "utf8");
	writeFileSync(join(target, "robots.txt"), "User-agent: *\nAllow: /\n", "utf8");

	const errorCount = parseErrors(readFileSync(join(REPO_ROOT, "docs", "errors.md"), "utf8")).length;
	return { outDir: target, htmlFiles, errorCount };
}

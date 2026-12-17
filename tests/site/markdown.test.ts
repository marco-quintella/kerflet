import { describe, expect, it } from "vitest";
import { renderMarkdown } from "../../scripts/site/markdown.ts";

describe("markdown renderer", () => {
	it("escapes raw HTML and keeps code spans literal", () => {
		const result = renderMarkdown("Script <b>bold</b> and `x < y & z`.\n", {});
		expect(result.html).toContain("&lt;b&gt;bold&lt;/b&gt;");
		expect(result.html).toContain("<code>x &lt; y &amp; z</code>");
		expect(result.html).not.toContain("<b>");
	});

	it("renders tables with escaped pipes and inline code", () => {
		const markdown = "| Name | Rule |\n| --- | --- |\n| Type | `T \\| null` |\n";
		const result = renderMarkdown(markdown, {});
		expect(result.html).toContain('<div class="table-scroll">');
		expect(result.html).toContain("<th>Name</th>");
		expect(result.html).toContain("<code>T | null</code>");
	});

	it("renders nested task lists inside list items", () => {
		const markdown = "- **Verify**\n  - [ ] Unit: works\n  - [x] Live: checked\n";
		const result = renderMarkdown(markdown, {});
		expect(result.html).toContain('<ul class="task-list">');
		expect(result.html).toContain('data-checked="false"');
		expect(result.html).toContain('data-checked="true"');
		expect(result.html).toContain('<span class="task-box"');
	});

	it("deduplicates heading ids and collects h2 headings for the toc", () => {
		const result = renderMarkdown("## Setup\n\n## Setup\n\n### Detail\n", {});
		expect(result.html).toContain('<h2 id="setup">');
		expect(result.html).toContain('<h2 id="setup-2">');
		expect(result.headings).toEqual([
			{ level: 2, id: "setup", text: "Setup" },
			{ level: 2, id: "setup-2", text: "Setup" },
		]);
	});

	it("drops the leading h1 and rewrites local links", () => {
		const result = renderMarkdown("# Title\n\nSee [errors](errors.md#krf4001) and [site](https://example.com).\n", {
			skipFirstH1: true,
			resolveHref: (href) => (href.startsWith("errors.md") ? `../../docs/errors/${href.slice("errors.md".length)}` : href),
		});
		expect(result.html).not.toContain("<h1");
		expect(result.html).toContain('href="../../docs/errors/#krf4001"');
		expect(result.html).toContain('target="_blank" rel="noopener"');
	});

	it("renders fenced code blocks with copy buttons and escaped code", () => {
		const result = renderMarkdown("```ts\nconst x = '<tag>';\n```\n", {});
		expect(result.html).toContain('class="codeblock"');
		expect(result.html).toContain('data-copy="md-code-1"');
		expect(result.html).toContain("const x = '&lt;tag&gt;';");
		expect(result.html).toContain(">ts</span>");
	});
});

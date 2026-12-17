export interface Heading {
	level: number;
	id: string;
	text: string;
}

export interface MarkdownResult {
	html: string;
	headings: Heading[];
}

export interface MarkdownOptions {
	skipFirstH1?: boolean;
	resolveHref?: (href: string) => string;
}

interface RenderContext {
	options: MarkdownOptions;
	headings: Heading[];
	slugs: Map<string, number>;
	codeIndex: number;
}

export function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;");
}

const COPY_ICON =
	'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a1 1 0 0 1 1-1h9"/></svg>';

export function codeBlockHtml(label: string, code: string, id: string): string {
	const safeLabel = escapeHtml(label.trim() === "" ? "text" : label.trim());
	const safeId = escapeHtml(id);
	return (
		'<div class="codeblock">' +
		'<div class="codeblock-head"><span class="name">' +
		safeLabel +
		"</span>" +
		'<button class="copy-btn" type="button" data-copy="' +
		safeId +
		'" data-label="Copy" aria-label="Copy code">' +
		COPY_ICON +
		"<span data-copy-label>Copy</span></button></div>" +
		'<pre><code id="' +
		safeId +
		'">' +
		escapeHtml(code) +
		"</code></pre></div>"
	);
}

function stripInlineMarkup(text: string): string {
	return text
		.replace(/`([^`]+)`/g, "$1")
		.replace(/\*\*([^*]+)\*\*/g, "$1")
		.replace(/\*([^*]+)\*/g, "$1");
}

function slugify(text: string): string {
	const base = stripInlineMarkup(text)
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "-")
		.replace(/^-+|-+$/g, "");
	return base === "" ? "section" : base;
}

function uniqueSlug(slug: string, slugs: Map<string, number>): string {
	const seen = slugs.get(slug) ?? 0;
	slugs.set(slug, seen + 1);
	return seen === 0 ? slug : `${slug}-${seen + 1}`;
}

function restoreTokens(text: string, tokens: string[]): string {
	let current = text;
	for (let pass = 0; pass < 4; pass += 1) {
		const next = current.replace(/\u0000(\d+)\u0000/g, (match, index: string) => tokens[Number(index)] ?? match);
		if (next === current) break;
		current = next;
	}
	return current;
}

function resolveLink(href: string, options: MarkdownOptions): string {
	if (href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
	return options.resolveHref ? options.resolveHref(href) : href;
}

export function renderInline(raw: string, context: RenderContext): string {
	const tokens: string[] = [];
	const stash = (html: string): string => {
		const index = tokens.length;
		tokens.push(html);
		return `\u0000${index}\u0000`;
	};
	let text = escapeHtml(raw);

	text = text.replace(/`([^`\n]+)`/g, (_match, content: string) => stash(`<code>${content}</code>`));

	text = text.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (match, alt: string, src: string) => {
		if (/^https?:/i.test(src) || src.startsWith("/") || src.startsWith("./") || src.startsWith("../")) {
			return stash(`<img src="${src}" alt="${alt}" loading="lazy">`);
		}
		return match;
	});

	text = text.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)/g, (_match, label: string, href: string) => {
		const target = escapeHtml(resolveLink(href, context.options));
		const external = /^https?:/i.test(target);
		const attrs = external ? ' target="_blank" rel="noopener"' : "";
		return stash(`<a href="${target}"${attrs}>${label}</a>`);
	});

	text = text.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
	text = text.replace(/__([^_\n]+)__/g, "<strong>$1</strong>");
	text = text.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");

	return restoreTokens(text, tokens);
}

function splitTableRow(line: string): string[] {
	let body = line.trim();
	if (body.startsWith("|")) body = body.slice(1);
	if (body.endsWith("|") && !body.endsWith("\\|")) body = body.slice(0, -1);
	const cells: string[] = [];
	let current = "";
	let inCode = false;
	for (let index = 0; index < body.length; index += 1) {
		const char = body[index] as string;
		if (char === "\\" && body[index + 1] === "|") {
			current += "|";
			index += 1;
			continue;
		}
		if (char === "`") inCode = !inCode;
		if (char === "|" && !inCode) {
			cells.push(current.trim());
			current = "";
			continue;
		}
		current += char;
	}
	cells.push(current.trim());
	return cells;
}

function isTableSeparator(line: string): boolean {
	const cells = splitTableRow(line);
	return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell));
}

function matchListItem(line: string): { indent: number; ordered: boolean; content: string } | null {
	const match = /^(\s*)([-*+]|\d+\.)\s+(.*)$/.exec(line);
	if (match === null) return null;
	return {
		indent: (match[1] as string).length,
		ordered: /\d+\./.test(match[2] as string),
		content: match[3] as string,
	};
}

function startsBlock(lines: string[], index: number): boolean {
	const line = lines[index] as string;
	if (line.trim() === "") return true;
	if (/^\s*```|^\s*~~~/.test(line)) return true;
	if (/^\s{0,3}#{1,6}\s+/.test(line)) return true;
	if (/^\s{0,3}(---+|\*\*\*+|___+)\s*$/.test(line)) return true;
	if (/^\s{0,3}>\s?/.test(line)) return true;
	if (matchListItem(line) !== null) return true;
	if (line.trim().startsWith("|") && index + 1 < lines.length && isTableSeparator(lines[index + 1] as string)) {
		return true;
	}
	return false;
}

function parseList(lines: string[], start: number, indent: number, context: RenderContext): [string, number] {
	const first = matchListItem(lines[start] as string);
	if (first === null) return ["", start];
	const ordered = first.ordered;
	const tag = ordered ? "ol" : "ul";
	let html = `<${tag}>`;
	let taskList = false;
	let index = start;

	while (index < lines.length) {
		const line = lines[index] as string;
		if (line.trim() === "") {
			let next = index + 1;
			while (next < lines.length && (lines[next] as string).trim() === "") next += 1;
			if (next >= lines.length) break;
			const candidate = matchListItem(lines[next] as string);
			if (candidate === null || candidate.indent < indent) break;
			index = next;
			continue;
		}
		const item = matchListItem(line);
		if (item === null || item.indent !== indent || item.ordered !== ordered) break;
		const parts: string[] = [item.content];
		let nested = "";
		index += 1;

		while (index < lines.length) {
			const nextLine = lines[index] as string;
			if (nextLine.trim() === "") {
				let lookahead = index + 1;
				while (lookahead < lines.length && (lines[lookahead] as string).trim() === "") lookahead += 1;
				const candidate = lookahead < lines.length ? matchListItem(lines[lookahead] as string) : null;
				if (candidate !== null && candidate.indent > indent) {
					index = lookahead;
					continue;
				}
				break;
			}
			const leading = ((/^\s*/.exec(nextLine) as RegExpExecArray)[0] as string).length;
			if (leading <= indent) break;
			const sub = matchListItem(nextLine);
			if (sub !== null && sub.indent > indent) {
				const [subHtml, nextIndex] = parseList(lines, index, sub.indent, context);
				nested += subHtml;
				index = nextIndex;
			} else {
				parts.push(nextLine.trim());
				index += 1;
			}
		}

		let text = parts.join(" ").trim();
		let task = false;
		let checked = false;
		const taskMatch = /^\[([ xX])\]\s*(.*)$/.exec(text);
		if (taskMatch !== null) {
			task = true;
			checked = (taskMatch[1] as string).toLowerCase() === "x";
			text = taskMatch[2] as string;
		}
		if (task) taskList = true;
		const label = renderInline(text, context);
		html += `<li${task ? ` data-checked="${checked ? "true" : "false"}"` : ""}>`;
		if (task) {
			html += `<span class="task-box" aria-hidden="true"></span><span class="task-label">${label}${nested}</span>`;
		} else {
			html += `${label}${nested}`;
		}
		html += "</li>";
	}

	html += `</${tag}>`;
	if (taskList) html = `<${tag} class="task-list">` + html.slice(tag.length + 2);
	return [html, index];
}

function parseBlocks(lines: string[], context: RenderContext): string {
	const out: string[] = [];
	let index = 0;

	while (index < lines.length) {
		const line = lines[index] as string;

		if (line.trim() === "") {
			index += 1;
			continue;
		}

		const fence = /^\s*(```+|~~~+)\s*([^\s`]*)?.*$/.exec(line);
		if (fence !== null) {
			const marker = (fence[1] as string).slice(0, 3);
			const label = (fence[2] as string) || "text";
			const codeLines: string[] = [];
			index += 1;
			while (index < lines.length) {
				const current = lines[index] as string;
				if (new RegExp(`^\\s*${marker}\\s*$`).test(current)) {
					index += 1;
					break;
				}
				codeLines.push(current);
				index += 1;
			}
			context.codeIndex += 1;
			out.push(codeBlockHtml(label, codeLines.join("\n"), `md-code-${context.codeIndex}`));
			continue;
		}

		const heading = /^(\s{0,3})(#{1,6})\s+(.*?)\s*#*\s*$/.exec(line);
		if (heading !== null) {
			const level = (heading[2] as string).length;
			const rawText = heading[3] as string;
			index += 1;
			if (level === 1 && context.options.skipFirstH1) {
				context.options = { ...context.options, skipFirstH1: false };
				continue;
			}
			const id = uniqueSlug(slugify(rawText), context.slugs);
			const display = renderInline(rawText, context);
			if (level === 2) {
				context.headings.push({ level, id, text: stripInlineMarkup(rawText) });
			}
			out.push(`<h${level} id="${id}">${display}</h${level}>`);
			continue;
		}

		if (/^\s{0,3}(---+|\*\*\*+|___+)\s*$/.test(line)) {
			out.push("<hr>");
			index += 1;
			continue;
		}

		if (/^\s{0,3}>\s?/.test(line)) {
			const quoteLines: string[] = [];
			while (index < lines.length && /^\s{0,3}>\s?/.test(lines[index] as string)) {
				quoteLines.push((lines[index] as string).replace(/^\s{0,3}>\s?/, ""));
				index += 1;
			}
			const innerContext: RenderContext = { ...context, options: { ...context.options, skipFirstH1: false } };
			out.push(`<blockquote>${parseBlocks(quoteLines, innerContext)}</blockquote>`);
			continue;
		}

		if (
			line.trim().startsWith("|") &&
			index + 1 < lines.length &&
			isTableSeparator(lines[index + 1] as string)
		) {
			const header = splitTableRow(line);
			index += 2;
			const rows: string[][] = [];
			while (index < lines.length && (lines[index] as string).trim().startsWith("|")) {
				rows.push(splitTableRow(lines[index] as string));
				index += 1;
			}
			let table = '<div class="table-scroll"><table><thead><tr>';
			for (const cell of header) table += `<th>${renderInline(cell, context)}</th>`;
			table += "</tr></thead><tbody>";
			for (const row of rows) {
				table += "<tr>";
				for (let column = 0; column < header.length; column += 1) {
					table += `<td>${renderInline(row[column] ?? "", context)}</td>`;
				}
				table += "</tr>";
			}
			table += "</tbody></table></div>";
			out.push(table);
			continue;
		}

		const listItem = matchListItem(line);
		if (listItem !== null) {
			const [listHtml, nextIndex] = parseList(lines, index, listItem.indent, context);
			out.push(listHtml);
			index = nextIndex;
			continue;
		}

		const paragraph: string[] = [line.trim()];
		index += 1;
		while (index < lines.length && !startsBlock(lines, index)) {
			paragraph.push((lines[index] as string).trim());
			index += 1;
		}
		out.push(`<p>${renderInline(paragraph.join(" "), context)}</p>`);
	}

	return out.join("\n");
}

export function renderMarkdown(markdown: string, options: MarkdownOptions = {}): MarkdownResult {
	const context: RenderContext = {
		options: { ...options },
		headings: [],
		slugs: new Map(),
		codeIndex: 0,
	};
	const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
	const html = parseBlocks(lines, context);
	return { html, headings: context.headings };
}

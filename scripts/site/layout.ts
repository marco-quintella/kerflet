import { escapeHtml } from "./markdown.ts";

export const REPO_URL = "https://github.com/marco-quintella/kerflet";
export const SITE_URL = "https://marco-quintella.github.io/kerflet/";

export interface NavItem {
	slug: string;
	label: string;
	source: string;
	title?: string;
	lede?: string;
	kind?: "quickstart" | "errors" | "markdown";
}

export const NAV: NavItem[] = [
	{ slug: "quickstart", label: "Quickstart", source: "README.md", kind: "quickstart" },
	{ slug: "design", label: "Design", source: "docs/design.md", title: "Design", lede: "Data model, type contract, schema DSL, client API, CLI, and migration format.", kind: "markdown" },
	{ slug: "errors", label: "Error catalog", source: "docs/errors.md", kind: "errors" },
	{ slug: "failure-modes", label: "Failure modes", source: "docs/failure-modes.md", title: "Failure modes", lede: "The 38 failure modes Kerflet is designed to stop, with the gate that catches each one.", kind: "markdown" },
	{ slug: "tla", label: "TLA+ model", source: "formal/tla/README.md", title: "TLA+ model", lede: "Temporal model of the client queue and transaction boundary, checked by TLC.", kind: "markdown" },
	{ slug: "lean", label: "Lean proofs", source: "formal/lean/README.md", title: "Lean proofs", lede: "Lean 4 proofs for identifier, guard, and codec rules, plus shared conformance vectors.", kind: "markdown" },
	{ slug: "agents", label: "For agents", source: "docs/llms.txt", title: "Agent guide", lede: "One page with every export, the canonical workflow, and the rules that prevent most bugs.", kind: "markdown" },
	{ slug: "scope", label: "v0.1 scope", source: "docs/v0.1-scope.md", title: "v0.1 scope", lede: "What is in, what is out, and the acceptance checks behind the release.", kind: "markdown" },
	{ slug: "identity", label: "Identity", source: "docs/identity.md", title: "Identity", lede: "The name, story, voice, palette, and mark behind Kerflet.", kind: "markdown" },
	{ slug: "naming", label: "Naming", source: "docs/naming.md", title: "Naming", lede: "Availability evidence for the Kerflet name and the rejected candidates.", kind: "markdown" },
];

export const SIDEBAR_GROUPS: { label: string; items: { slug: string; label: string }[] }[] = [
	{
		label: "Start",
		items: [
			{ slug: "home", label: "Overview" },
			{ slug: "quickstart", label: "Quickstart" },
			{ slug: "agents", label: "For agents" },
		],
	},
	{
		label: "Reference",
		items: [
			{ slug: "design", label: "Design" },
			{ slug: "errors", label: "Error catalog" },
			{ slug: "failure-modes", label: "Failure modes" },
			{ slug: "tla", label: "TLA+ model" },
			{ slug: "lean", label: "Lean proofs" },
		],
	},
	{
		label: "Project",
		items: [
			{ slug: "scope", label: "v0.1 scope" },
			{ slug: "identity", label: "Identity" },
			{ slug: "naming", label: "Naming" },
		],
	},
];

const PAGE_ORDER = ["quickstart", "design", "errors", "failure-modes", "tla", "lean", "agents", "scope", "identity", "naming"];

const SUN_ICON =
	'<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>';
const MOON_ICON =
	'<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z"/></svg>';
const MENU_ICON =
	'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h10"/></svg>';
const EXTERNAL_ICON =
	'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9"/></svg>';
const ARROW_ICON =
	'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const COPY_ICON =
	'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="8" y="8" width="11" height="11" rx="2"/><path d="M5 15V6a1 1 0 0 1 1-1h9"/></svg>';

export function rootFor(depth: number): string {
	return depth === 0 ? "" : "../".repeat(depth);
}

export function homeHref(root: string): string {
	return `${root}./`;
}

export function docHref(slug: string, root: string): string {
	return `${root}docs/${slug}/`;
}

export function assetHref(path: string, root: string): string {
	return `${root}assets/${path}`;
}

export function sourceHref(source: string): string {
	return `${REPO_URL}/blob/main/${source}`;
}

export function renderTopbar(active: string, root: string, withDocsNav: boolean): string {
	const navItem = (slug: string, label: string): string => {
		const current = active === slug ? ' aria-current="page"' : "";
		return `<a href="${docHref(slug, root)}"${current}>${label}</a>`;
	};
	const docsActive = active !== "home" && active !== "errors" && active !== "agents" ? " page" : "";
	const navMenu = withDocsNav
		? `<button class="icon-btn nav-toggle" type="button" data-nav-toggle aria-label="Open docs navigation" aria-controls="docs-sidebar" aria-expanded="false">${MENU_ICON}</button>`
		: "";
	const docsCurrent = docsActive !== "" ? ' aria-current="page"' : "";
	return `<header class="topbar">
    <div class="topbar-inner">
      <a class="brand" href="${homeHref(root)}" aria-label="Kerflet home">
        <img class="lockup logo-light" src="${assetHref("logo/lockup-light.svg", root)}" alt="Kerflet" width="120" height="32">
        <img class="lockup logo-dark" src="${assetHref("logo/lockup-dark.svg", root)}" alt="Kerflet" width="120" height="32">
        <span class="ver">v0.1.0</span>
      </a>
      <nav class="topnav" aria-label="Primary">
        <a href="${docHref("quickstart", root)}"${docsCurrent}>Docs</a>
        ${navItem("errors", "Errors")}
        ${navItem("agents", "Agents")}
        <a class="gh" href="${REPO_URL}">
          GitHub
          ${EXTERNAL_ICON}
        </a>
        <button class="icon-btn" type="button" data-theme-toggle aria-label="Switch to dark theme" title="Dark theme">
          ${SUN_ICON}
          ${MOON_ICON}
        </button>
        ${navMenu}
      </nav>
    </div>
  </header>`;
}

export function renderScrim(withDocsNav: boolean): string {
	if (!withDocsNav) return "";
	return '<button class="nav-scrim" type="button" data-nav-scrim aria-label="Close docs navigation" tabindex="-1"></button>';
}

export function renderFooter(root: string): string {
	return `<footer class="footer">
    <div class="wrap footer-inner">
      <a class="brand" href="${homeHref(root)}" aria-label="Kerflet home">
        <img class="lockup logo-light" src="${assetHref("logo/lockup-light.svg", root)}" alt="Kerflet" width="100" height="26">
        <img class="lockup logo-dark" src="${assetHref("logo/lockup-dark.svg", root)}" alt="Kerflet" width="100" height="26">
      </a>
      <p class="footer-note">Cut to fit. · MIT</p>
      <nav class="footer-links" aria-label="Footer">
        <a href="${docHref("quickstart", root)}">Quickstart</a>
        <a href="${docHref("errors", root)}">Errors</a>
        <a href="${root}llms.txt">llms.txt</a>
        <a href="${REPO_URL}">GitHub</a>
      </nav>
    </div>
  </footer>`;
}

export function renderSidebar(active: string, root: string): string {
	let groups = "";
	for (const group of SIDEBAR_GROUPS) {
		groups += `<div class="side-group">\n        <p class="side-label">${escapeHtml(group.label)}</p>\n`;
		for (const item of group.items) {
			const href = item.slug === "home" ? homeHref(root) : docHref(item.slug, root);
			const current = active === item.slug;
			groups += `        <a class="side-link${current ? " active" : ""}" href="${href}"${current ? ' aria-current="page"' : ""}>${escapeHtml(item.label)}</a>\n`;
		}
		groups += "      </div>\n      ";
	}
	return `<aside class="docs-sidebar" id="docs-sidebar" aria-label="Documentation navigation">
      ${groups}<p class="side-foot"><b>v0.1.0</b> · Cut to fit.<br>MIT licensed</p>
    </aside>`;
}

export function renderToc(headings: { id: string; text: string }[], root: string, source: string): string {
	const links = headings
		.map((heading) => `        <a href="#${escapeHtml(heading.id)}">${escapeHtml(heading.text)}</a>`)
		.join("\n");
	const repoPath = source;
	return `<aside class="doc-toc" aria-label="On this page">
      <p class="toc-label">On this page</p>
      <nav class="toc-links">
${links}
      </nav>
      <div class="toc-source">
        Source <a href="${sourceHref(repoPath)}">${escapeHtml(repoPath)}</a>
      </div>
    </aside>`;
}

export function renderDocNext(active: string, root: string): string {
	const index = PAGE_ORDER.indexOf(active);
	const prevSlug = index > 0 ? PAGE_ORDER[index - 1] : undefined;
	const nextSlug = index >= 0 && index < PAGE_ORDER.length - 1 ? PAGE_ORDER[index + 1] : undefined;
	const labelFor = (slug: string): string => NAV.find((item) => item.slug === slug)?.label ?? slug;
	const link = (slug: string, direction: "prev" | "next"): string => {
		const label = labelFor(slug);
		const href = docHref(slug, root);
		const kicker = direction === "prev" ? "Previous" : "Next";
		const arrow = direction === "next" ? " →" : "";
		return `<a class="doc-next-link ${direction}" href="${href}">
            <span>${kicker}</span>
            <b>${escapeHtml(label)}${arrow}</b>
          </a>`;
	};
	const parts: string[] = [];
	if (prevSlug !== undefined) parts.push(link(prevSlug, "prev"));
	if (nextSlug !== undefined) parts.push(link(nextSlug, "next"));
	if (parts.length === 0) return "";
	return `<nav class="doc-next" aria-label="Documentation pagination">
          ${parts.join("\n          ")}
        </nav>`;
}

export function renderDocument(options: {
	title: string;
	description: string;
	active: string;
	root: string;
	content: string;
	bodyClass?: string;
	inlineScript?: string;
	withDocsNav: boolean;
}): string {
	const { title, description, active, root, content, bodyClass, inlineScript, withDocsNav } = options;
	const bodyAttr = bodyClass ? ` class="${bodyClass}"` : "";
	return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escapeHtml(title)}</title>
  <meta name="description" content="${escapeHtml(description)}">
  <link rel="icon" href="${assetHref("logo/favicon.svg", root)}" type="image/svg+xml">
  <script>
    try {
      if (localStorage.getItem("kerflet-site-theme") === "dark" || localStorage.getItem("kerflet-prototype-theme") === "dark") document.documentElement.setAttribute("data-theme", "dark");
    } catch (error) {}
  </script>
  <link rel="stylesheet" href="${assetHref("site.css", root)}">
</head>
<body${bodyAttr}>
  <a class="skip-link" href="#main">Skip to content</a>
  ${renderTopbar(active, root, withDocsNav)}
  ${renderScrim(withDocsNav)}
  ${content}
  ${renderFooter(root)}
  ${inlineScript ? `<script>${inlineScript}</script>` : ""}
  <script src="${assetHref("site.js", root)}"></script>
</body>
</html>
`;
}

export function renderDocsShell(options: {
	title: string;
	description: string;
	active: string;
	root: string;
	main: string;
	toc?: string;
	reference?: boolean;
	inlineScript?: string;
	bodyClass?: string;
}): string {
	const { title, description, active, root, main, toc, reference, inlineScript, bodyClass } = options;
	const shellClass = reference || toc === undefined ? "doc-shell doc-shell--reference" : "doc-shell";
	const layout = `<div class="${shellClass}">
    ${renderSidebar(active, root)}

    <main class="doc-main${reference ? " catalog-top" : ""}" id="main">
${main}
    </main>
${toc !== undefined ? `\n    ${toc}` : ""}
  </div>`;
	return renderDocument({
		title,
		description,
		active,
		root,
		content: layout,
		bodyClass,
		inlineScript,
		withDocsNav: true,
	});
}

export function renderBreadcrumbs(trail: { label: string; href?: string }[]): string {
	const parts = trail.map((item) =>
		item.href !== undefined ? `<a href="${item.href}">${escapeHtml(item.label)}</a>` : `<span>${escapeHtml(item.label)}</span>`,
	);
	return `<nav class="breadcrumbs" aria-label="Breadcrumb">
        ${parts.join('\n        <span class="sep">/</span>\n        ')}
      </nav>`;
}

export function copyButton(targetId: string, label: string, ariaLabel: string): string {
	return `<button class="copy-btn" type="button" data-copy="${escapeHtml(targetId)}" data-label="Copy" aria-label="${escapeHtml(ariaLabel)}">
            ${COPY_ICON}
            <span data-copy-label>${escapeHtml(label)}</span>
          </button>`;
}

export function arrowIcon(): string {
	return ARROW_ICON;
}

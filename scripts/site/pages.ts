import {
	copyButton,
	docHref,
	homeHref,
	NAV,
	renderBreadcrumbs,
	renderDocsShell,
	renderDocNext,
	renderDocument,
	renderToc,
	sourceHref,
	type NavItem,
} from "./layout.ts";
import { parseErrors, type CatalogEntry } from "./errors.ts";
import { escapeHtml, renderMarkdown } from "./markdown.ts";

const SITE_DESCRIPTION =
	"Kerflet is the agent-friendly TypeScript ORM. Schema, types, and migrations that fit, and fail loudly when they don't.";

const ARROW =
	'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
const SMALL_ARROW =
	'<svg class="arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';

function codeBlock(id: string, name: string, ariaLabel: string, codeHtml: string): string {
	return `<div class="codeblock">
            <div class="codeblock-head">
              <span class="name">${escapeHtml(name)}</span>
              ${copyButton(id, "Copy", ariaLabel)}
            </div>
            <pre><code id="${id}">${codeHtml}</code></pre>
          </div>`;
}

function heroCode(): string {
	return `<span class="c">// one source for types, queries, and migrations</span>
<span class="k">import</span> {
  <span class="f">defineSchema</span>, <span class="f">table</span>, <span class="f">id</span>, <span class="f">text</span>,
  <span class="f">integer</span>, <span class="f">boolean</span>,
} <span class="k">from</span> <span class="s">'kerflet/schema'</span>;

<span class="k">export const</span> users = <span class="f">table</span>(<span class="s">'users'</span>, {
  id: <span class="f">id.integer</span>(),
  email: <span class="f">text</span>().<span class="f">unique</span>(),
  name: <span class="f">text</span>(),
});

<span class="k">export const</span> todos = <span class="f">table</span>(<span class="s">'todos'</span>, {
  id: <span class="f">id.uuid</span>(),
  userId: <span class="f">integer</span>().<span class="f">references</span>(<span class="s">'users'</span>, {
    onDelete: <span class="s">'cascade'</span>,
  }),
  title: <span class="f">text</span>(),
  done: <span class="f">boolean</span>().<span class="f">default</span>(<span class="k">false</span>),
});

<span class="k">export default</span> <span class="f">defineSchema</span>({ users, todos });`;
}

export function renderHomePage(): string {
	const quickstart = docHref("quickstart", "");
	const design = docHref("design", "");
	const errors = docHref("errors", "");
	const failureModes = docHref("failure-modes", "");
	const agents = docHref("agents", "");
	const scope = docHref("scope", "");
	const identity = docHref("identity", "");
	const naming = docHref("naming", "");

	const libraryItems: { num: string; kicker: string; title: string; description: string; href: string }[] = [
		{ num: "01", kicker: "Start", title: "Quickstart", description: "Install Kerflet, define the schema, write the first migration, and query a row.", href: quickstart },
		{ num: "02", kicker: "Reference", title: "Design", description: "Data model, type contract, schema DSL, client API, CLI, and migration format.", href: design },
		{ num: "03", kicker: "Reference", title: "Error catalog", description: "Every stable <code>KRF</code> code, its meaning, and the command that fixes it.", href: errors },
		{ num: "04", kicker: "Reference", title: "Failure modes", description: "The 38 mistakes Kerflet is designed to stop, with the gate that catches each one.", href: failureModes },
		{ num: "05", kicker: "Agents", title: "Agent guide", description: "Every export, the canonical workflow, and the core rules in one page.", href: agents },
		{ num: "06", kicker: "Project", title: "v0.1 scope", description: "What is in, what is out, and the acceptance checks behind the release.", href: scope },
		{ num: "07", kicker: "Project", title: "Identity", description: "The name, voice, palette, and mark behind the tool.", href: identity },
		{ num: "08", kicker: "Project", title: "Naming", description: "Availability evidence for the Kerflet name and the rejected candidates.", href: naming },
	];
	const libraryCards = libraryItems
		.map(
			(item) => `<a class="doc-item" href="${item.href}">
          <span class="doc-num">${item.num}</span>
          <div>
            <span class="doc-kicker">${item.kicker}</span>
            <h3>${item.title}</h3>
            <p>${item.description}</p>
          </div>
          ${SMALL_ARROW}
        </a>`,
		)
		.join("\n        ");

	const content = `<main id="main">
    <section class="hero wrap" aria-labelledby="hero-title">
      <div class="hero-copy">
        <span class="eyebrow">TypeScript ORM · v0.4.0</span>
        <h1 id="hero-title">Cut to fit<span class="stop">.</span></h1>
        <p class="hero-lede"><strong>The agent-friendly TypeScript ORM.</strong> Schema, types, and migrations that fit, and fail loudly when they don't.</p>
        <div class="hero-actions">
          <a class="btn btn-primary" href="${quickstart}">
            Quickstart
            ${ARROW}
          </a>
          <a class="btn btn-ghost" href="#library">Read the design</a>
        </div>
        <div class="install">
          <span class="prompt" aria-hidden="true">$</span>
          <code id="install-command">npm install @mq-dev/kerflet</code>
          ${copyButton("install-command", "Copy", "Copy install command")}
        </div>
        <ul class="hero-meta">
          <li>Node 22.18+ / 24+</li>
          <li>SQLite via node:sqlite</li>
          <li>PostgreSQL via optional pg</li>
          <li>Zero runtime dependencies for SQLite</li>
          <li>MIT</li>
        </ul>
      </div>

      <div class="specimen" aria-label="Schema and check output example">
        <div class="specimen-bar">
          <span class="file">
            <span class="dots" aria-hidden="true"><i></i><i></i><i></i></span>
            src/db/schema.ts
          </span>
          <span>kerflet check</span>
        </div>
        <pre><code id="hero-schema">${heroCode()}</code></pre>
        <div class="divider"></div>
        <div class="term"><span class="dim">$</span> npx kerflet check
<span class="b">error</span>  <span class="err">KRF3006</span>  database differs from schema
  missing column  users.bio    <span class="dim">(text, nullable)</span>
  <span class="ok">fix:</span> kerflet migrate create --name add-users-bio</div>
        <div style="height: 12px"></div>
      </div>
    </section>

    <section class="band" aria-labelledby="bets-title">
      <div class="wrap">
        <div class="bets-head">
          <div>
            <span class="eyebrow">Why it exists</span>
            <h2 id="bets-title">Fewer silent failures an agent can ship.</h2>
          </div>
          <p><strong>Kerflet is an ORM for codebases that AI agents write and maintain.</strong> It does not compete on query features. It makes the wrong edit fail at the earliest gate that can catch it.</p>
        </div>
        <div class="bets-grid">
          <article class="bet">
            <span class="bet-index">01 / SMALL SURFACE</span>
            <h3>One way to do the next thing.</h3>
            <p>A single schema file, six table methods, and one <code>kerflet check</code> command. Fewer valid shapes gives an agent fewer wrong patterns to copy.</p>
          </article>
          <article class="bet">
            <span class="bet-index">02 / ONE SOURCE</span>
            <h3>Types cut from the schema.</h3>
            <p>Row, insert, update, and relation types come from <code>defineSchema</code>. There is no generate step, so there is no stale client to fall out of date.</p>
          </article>
          <article class="bet">
            <span class="bet-index">03 / REAL REPLAY</span>
            <h3>Drift fails before it ships.</h3>
            <p><code>kerflet check</code> replays every migration in a real SQLite or PostgreSQL database. A mismatch names the table, column, and exact command that fixes it.</p>
          </article>
        </div>
      </div>
    </section>

    <section class="stops" aria-labelledby="stops-title">
      <div class="wrap stops-inner">
        <div class="stops-aside">
          <span class="eyebrow">The gate</span>
          <h2 id="stops-title">What it stops</h2>
          <p>Each failure mode names the gate that catches it. Some fail at <code>tsc</code>. Some fail in the CLI before a query runs. None wait for production.</p>
          <a href="${failureModes}">All 38 failure modes <span aria-hidden="true">→</span></a>
        </div>
        <div class="table-shell">
          <table class="gates">
            <thead>
              <tr>
                <th scope="col">Mistake an agent makes</th>
                <th scope="col">Gate</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Uses a column that does not exist</td>
                <td><span class="code-inline">tsc</span> error from the schema-derived row type</td>
              </tr>
              <tr>
                <td>Treats a nullable column as always set</td>
                <td><span class="code-inline">T | null</span> in the type</td>
              </tr>
              <tr>
                <td>Calls <code>update</code> or <code>delete</code> without <code>where</code></td>
                <td>Compile error, plus <span class="code-inline">KRF4001</span> at runtime</td>
              </tr>
              <tr>
                <td>Loads relations in a loop</td>
                <td>No lazy loading. <span class="code-inline">with</span> runs one batched query per relation</td>
              </tr>
              <tr>
                <td>Shares a lookup for two tables' ids</td>
                <td>Branded id types on row values</td>
              </tr>
              <tr>
                <td>Edits the schema and forgets the migration</td>
                <td><span class="code-inline">kerflet check</span> replays migrations and reports <span class="code-inline">KRF3006</span></td>
              </tr>
              <tr>
                <td>Edits a migration that already ran</td>
                <td>Checksum ledger reports <span class="code-inline">KRF3002</span></td>
              </tr>
              <tr>
                <td>Writes bad data into a row</td>
                <td>Boundary parse reports <span class="code-inline">KRF4004</span> with the column and row id</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </section>

    <section class="library wrap" id="library" aria-labelledby="library-title">
      <div class="library-head">
        <div>
          <span class="eyebrow">Documentation</span>
          <h2 class="section-title" id="library-title">Start here.</h2>
          <p>Read the rules once, then keep the error catalog and agent guide within reach.</p>
        </div>
        <a class="text-link" href="${quickstart}">Open quickstart <span aria-hidden="true">→</span></a>
      </div>
      <div class="library-grid">
        ${libraryCards}
      </div>
    </section>
  </main>`;

	return renderDocument({
		title: "Kerflet — Cut to fit. The agent-friendly TypeScript ORM",
		description: SITE_DESCRIPTION,
		active: "home",
		root: "",
		content,
		withDocsNav: false,
	});
}

export function renderQuickstartPage(): string {
	const root = "../../";
	const installCode = `<span class="dim">$</span> mkdir todo-app &amp;&amp; cd todo-app
<span class="dim">$</span> npm init -y
<span class="dim">$</span> npm pkg set type=module
<span class="dim">$</span> npm install @mq-dev/kerflet`;
	const schemaCode = `<span class="k">import</span> {
  <span class="f">defineSchema</span>, <span class="f">table</span>, <span class="f">id</span>, <span class="f">text</span>,
  <span class="f">integer</span>, <span class="f">boolean</span>, <span class="f">timestamp</span>, <span class="f">index</span>,
} <span class="k">from</span> <span class="s">'kerflet/schema'</span>;

<span class="k">export const</span> users = <span class="f">table</span>(<span class="s">'users'</span>, {
  id: <span class="f">id.integer</span>(),
  email: <span class="f">text</span>().<span class="f">unique</span>(),
  name: <span class="f">text</span>(),
  createdAt: <span class="f">timestamp</span>().<span class="f">defaultNow</span>(),
});

<span class="k">export const</span> todos = <span class="f">table</span>(
  <span class="s">'todos'</span>,
  {
    id: <span class="f">id.uuid</span>(),
    userId: <span class="f">integer</span>().<span class="f">references</span>(<span class="s">'users'</span>, { onDelete: <span class="s">'cascade'</span> }),
    title: <span class="f">text</span>(),
    done: <span class="f">boolean</span>().<span class="f">default</span>(<span class="k">false</span>),
    createdAt: <span class="f">timestamp</span>().<span class="f">defaultNow</span>(),
  },
  [<span class="f">index</span>(<span class="s">'todos_user_done_idx'</span>, [<span class="s">'userId'</span>, <span class="s">'done'</span>])],
);

<span class="k">export default</span> <span class="f">defineSchema</span>({ users, todos });`;
	const configCode = `<span class="k">import</span> { <span class="f">defineConfig</span> } <span class="k">from</span> <span class="s">'kerflet/config'</span>;

<span class="k">export default</span> <span class="f">defineConfig</span>({
  schema: <span class="s">'./src/db/schema.ts'</span>,
  database: <span class="s">'./data/app.db'</span>,
  migrations: <span class="s">'./migrations'</span>,
});`;
	const migrateCode = `<span class="dim">$</span> npx kerflet migrate create --name create-tables
<span class="ok">ok</span>  wrote migrations/0001_create-tables.sql
<span class="dim">$</span> npx kerflet migrate apply
<span class="ok">ok</span>  applied 1 migration, 1 total
<span class="dim">$</span> npx kerflet check
<span class="ok">ok</span>  schema valid, migrations replay clean, 0 pending`;
	const queryCode = `<span class="k">import</span> { <span class="f">createClient</span> } <span class="k">from</span> <span class="s">'@mq-dev/kerflet'</span>;
<span class="k">import</span> schema <span class="k">from</span> <span class="s">'./db/schema.ts'</span>;

<span class="k">const</span> db = <span class="f">createClient</span>({ schema, database: <span class="s">'./data/app.db'</span> });

<span class="k">const</span> page = <span class="k">await</span> db.todos.<span class="f">findMany</span>({
  where: { done: <span class="k">false</span> },
  orderBy: [{ createdAt: <span class="s">'desc'</span> }, { id: <span class="s">'asc'</span> }],
  limit: <span class="s">20</span>,
  with: { user: <span class="k">true</span> },
});`;
	const driftCode = `<span class="dim">$</span> kerflet check
<span class="b">error</span>  <span class="err">KRF3006</span>  database differs from schema
  missing column  users.bio    <span class="dim">(text, nullable)</span>
  <span class="ok">fix:</span> kerflet migrate create --name add-users-bio`;

	const main = `${renderBreadcrumbs([
		{ label: "Docs", href: homeHref(root) },
		{ label: "Start" },
		{ label: "Quickstart" },
	])}

      <h1>Quickstart</h1>
      <p class="doc-lede">From an empty directory to a checked schema, a migrated SQLite database, and typed rows. Five steps, one loop.</p>
      <div class="doc-meta">
        <span class="tag">Node 22.18+ / 24+</span>
        <span class="tag">ESM</span>
        <span class="tag">SQLite</span>
        <span class="tag">5 steps</span>
      </div>

      <article class="prose">
        <section id="install">
          <span class="step">01 / Install</span>
          <h2>Create the project</h2>
          <p>Kerflet is zero runtime dependencies and needs ESM. Node 22.18+ on the 22 line, or Node 24+, is required.</p>
          ${codeBlock("code-install", "console", "Copy install commands", installCode)}
        </section>

        <section id="schema">
          <span class="step">02 / Schema</span>
          <h2>Define the schema</h2>
          <p>Create <code>src/db/schema.ts</code>. The schema is the single source for row types, query inputs, and migrations.</p>
          ${codeBlock("code-schema", "src/db/schema.ts", "Copy schema example", schemaCode)}
          <p>Column names keep their key in the schema. A <code>userId</code> foreign key exposes the forward relation as <code>user</code>; <code>user_id</code> does the same.</p>
        </section>

        <section id="config">
          <span class="step">03 / Config</span>
          <h2>Point at the files</h2>
          <p>Create <code>kerflet.config.ts</code>. Defaults resolve from the config file directory, and every path must stay inside the directory you run Kerflet from.</p>
          ${codeBlock("code-config", "kerflet.config.ts", "Copy config example", configCode)}
          <div class="note">
            <span class="note-mark" aria-hidden="true"></span>
            <div>
              <p class="note-label">Path rule</p>
              <p><code>--config</code> and the resolved schema, database, and migrations paths must stay inside the current working directory. Anything that escapes fails with <code>KRF5002</code> before a file is read.</p>
            </div>
          </div>
        </section>

        <section id="migrate">
          <span class="step">04 / Migrate</span>
          <h2>Create, apply, check</h2>
          <p>Generate the first migration from the diff against an empty database, apply it, then run the gate.</p>
          ${codeBlock("code-migrate", "console", "Copy migration commands", migrateCode)}
          <p>Change the schema, then run the same loop. If a change drops or alters an existing column, <code>migrate create</code> exits 1 with <code>KRF3005</code> and names the hand-written SQL you need.</p>
        </section>

        <section id="query">
          <span class="step">05 / Query</span>
          <h2>Use typed rows</h2>
          <p>Import the same schema in application code. No generated client sits between the schema and the query.</p>
          ${codeBlock("code-query", "src/server.ts", "Copy query example", queryCode)}
          ${codeBlock("code-drift", "when the schema drifts", "Copy check output", driftCode)}
        </section>

        ${renderDocNext("quickstart", root)}
      </article>`;

	const toc = `<aside class="doc-toc" aria-label="On this page">
      <p class="toc-label">On this page</p>
      <nav class="toc-links">
        <a href="#install">Install</a>
        <a href="#schema">Define the schema</a>
        <a href="#config">Configure paths</a>
        <a href="#migrate">Create, apply, check</a>
        <a href="#query">Query rows</a>
      </nav>
      <div class="toc-source">
        Source <a href="${sourceHref("README.md")}">README.md</a>
      </div>
    </aside>`;

	return renderDocsShell({
		title: "Quickstart — Kerflet",
		description: "Install Kerflet, define a schema, create the first migration, and query typed rows.",
		active: "quickstart",
		root,
		main,
		toc,
	});
}

function groupFor(slug: string): string {
	if (["quickstart", "agents"].includes(slug)) return "Start";
	if (["design", "errors", "failure-modes", "tla", "lean"].includes(slug)) return "Reference";
	return "Project";
}

function resolveDocHref(href: string, root: string): string {
	if (href.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(href)) return href;
	const hashIndex = href.indexOf("#");
	const pathPart = hashIndex === -1 ? href : href.slice(0, hashIndex);
	const hash = hashIndex === -1 ? "" : href.slice(hashIndex);
	const clean = pathPart.replace(/^\.\//, "").replace(/^\.\.\//, "");
	const base = clean.split("/").pop() ?? clean;
	const route: Record<string, string> = {
		"design.md": "design",
		"errors.md": "errors",
		"failure-modes.md": "failure-modes",
		"v0.1-scope.md": "scope",
		"identity.md": "identity",
		"naming.md": "naming",
		"llms.txt": "agents",
		"README.md": "quickstart",
	};
	if (route[base] !== undefined) return docHref(route[base] as string, root) + hash;
	if (clean === "formal/tla/README.md" || base === "KerfletClient.tla") return docHref("tla", root) + hash;
	if (clean === "formal/lean/README.md" || clean.startsWith("formal/lean/")) return docHref("lean", root) + hash;
	if (clean === "LICENSE") return "https://github.com/marco-quintella/kerflet/blob/main/LICENSE";
	if (clean === "assets/brand-preview.html") {
		return "https://github.com/marco-quintella/kerflet/blob/main/assets/brand-preview.html";
	}
	return `${root}docs/errors/`;
}

function renderInlineCell(value: string): string {
	return escapeHtml(value).replace(/`([^`]+)`/g, "<code>$1</code>");
}

function renderErrorRow(entry: CatalogEntry): string {
	return `<article class="err-row" id="${entry.slug}" data-family="${entry.family}">
          <a class="err-code" href="#${entry.slug}" aria-label="Link to ${entry.code}">${entry.code}</a>
          <div class="err-body">
            <h3>${renderInlineCell(entry.message)}</h3>
            <p class="meaning">${renderInlineCell(entry.meaning)}</p>
            <p class="fix"><span class="fix-label">Fix</span><span>${renderInlineCell(entry.fix)}</span></p>
          </div>
        </article>`;
}

function extractErrorExtra(markdown: string): string {
	const lines = markdown.replace(/\r\n?/g, "\n").split("\n");
	const sections: { heading: string; lines: string[] }[] = [];
	let current: { heading: string; lines: string[] } | null = null;
	for (const line of lines) {
		if (line.startsWith("## ")) {
			current = { heading: line.slice(3).trim(), lines: [] };
			sections.push(current);
			continue;
		}
		if (current !== null) current.lines.push(line);
	}
	const extraSections = sections.filter((section) => !/KRF\dxxx/.test(section.heading));
	return extraSections
		.map((section) => {
			const source = `## ${section.heading}\n${section.lines.join("\n")}`;
			return renderMarkdown(source, { resolveHref: (href) => resolveDocHref(href, "../../") }).html;
		})
		.join("\n");
}

export function renderErrorsPage(errorsMarkdown: string): string {
	const root = "../../";
	const entries = parseErrors(errorsMarkdown);
	const families = new Set(entries.map((entry) => entry.family));
	const rows = entries.map(renderErrorRow).join("\n        ");
	const extraProse = extractErrorExtra(errorsMarkdown);
	const introMatch = /^# Error codes\n+([^\n]+)/.exec(errorsMarkdown.replace(/\r\n?/g, "\n"));
	const lede = introMatch?.[1] ?? "Every finding and runtime error carries a stable code.";

	const main = `${renderBreadcrumbs([
		{ label: "Docs", href: homeHref(root) },
		{ label: "Reference" },
		{ label: "Error catalog" },
	])}

      <div id="error-catalog">
        <h1>Error catalog</h1>
        <p class="doc-lede">${escapeHtml(lede)}</p>
        <div class="catalog-stats">
          <span><b>${entries.length}</b> codes</span>
          <span><b>${families.size}</b> families</span>
          <span><b>KRF</b> prefix</span>
          <span>schema · migrations · runtime · CLI &amp; config</span>
        </div>

        <div class="catalog-controls">
          <div class="search-box">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/></svg>
            <input id="error-search" type="search" placeholder="Search a code, message, or fix…" aria-label="Search error codes" autocomplete="off" spellcheck="false">
            <kbd aria-hidden="true">/</kbd>
          </div>
          <div class="filters" id="filters" role="group" aria-label="Filter by family"></div>
        </div>

        <p class="catalog-count" id="catalog-count" aria-live="polite">Showing ${entries.length} of ${entries.length} codes</p>
        <div class="err-list" id="error-list">
        ${rows}
        </div>
        <div class="empty-state" id="catalog-empty" hidden></div>
      </div>

      <div class="catalog-prose prose">
        ${extraProse}
      </div>

      ${renderDocNext("errors", root)}`;

	const safeJson = JSON.stringify(entries)
		.replace(/</g, "\\u003c")
		.replace(/\u2028/g, "\\u2028")
		.replace(/\u2029/g, "\\u2029");
	const inlineScript = `window.KERFLET_ERRORS = ${safeJson};`;

	return renderDocsShell({
		title: "Error catalog — Kerflet",
		description: "Every stable KRF error code in Kerflet, with its meaning and the command that fixes it.",
		active: "errors",
		root,
		main,
		reference: true,
		inlineScript,
	});
}

export function renderDocsPage(item: NavItem, markdown: string): string {
	const root = "../../";
	if (item.slug === "quickstart") return renderQuickstartPage();
	if (item.slug === "errors") return renderErrorsPage(markdown);
	const rendered = renderMarkdown(markdown, {
		skipFirstH1: true,
		resolveHref: (href) => resolveDocHref(href, root),
	});
	const title = item.title ?? item.label;
	const lede = item.lede ?? "";
	const headings = rendered.headings.map((heading) => ({ id: heading.id, text: heading.text }));
	const toc =
		headings.length > 0
			? renderToc(headings, root, item.source)
			: `<aside class="doc-toc" aria-label="On this page"><div class="toc-source">Source <a href="${sourceHref(item.source)}">${escapeHtml(item.source)}</a></div></aside>`;
	const rawLink =
		item.slug === "agents"
			? `\n      <div class="doc-hero-meta"><a class="raw-link" href="${root}llms.txt">Raw llms.txt</a><span class="lede-small">Markdown for agent prompts and context windows</span></div>`
			: "";

	const main = `${renderBreadcrumbs([
		{ label: "Docs", href: homeHref(root) },
		{ label: groupFor(item.slug) },
		{ label: item.label },
	])}

      <h1>${escapeHtml(title)}</h1>
      <p class="doc-lede">${escapeHtml(lede)}</p>${rawLink}

      <article class="prose">
        ${rendered.html}

        ${renderDocNext(item.slug, root)}
      </article>`;

	return renderDocsShell({
		title: `${item.label} — Kerflet`,
		description: lede || `${item.label} documentation for Kerflet.`,
		active: item.slug,
		root,
		main,
		toc,
	});
}

export function renderNotFoundPage(): string {
	const content = `<main id="main" class="wrap">
    <section class="not-found">
      <span class="eyebrow">404 / Not found</span>
      <h1>Nothing fits this route.</h1>
      <p>The page was moved, renamed, or never existed. The docs and the error catalog are the two places to pick up again.</p>
      <div class="not-found-actions">
        <a class="btn btn-primary" href="${homeHref("")}">Back home ${ARROW}</a>
        <a class="btn btn-ghost" href="${docHref("quickstart", "")}">Quickstart</a>
        <a class="btn btn-ghost" href="${docHref("errors", "")}">Errors</a>
      </div>
    </section>
  </main>`;
	return renderDocument({
		title: "Page not found — Kerflet",
		description: "The requested Kerflet documentation page was not found.",
		active: "home",
		root: "",
		content,
		withDocsNav: false,
	});
}

export function getPages(): NavItem[] {
	return NAV;
}

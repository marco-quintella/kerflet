# Kerflet docs site prototype

Visual prototype for the documentation site before any Pages build or content
generator is written. Open `index.html` directly in a browser; no build step
or server is needed.

## Pages in the prototype

| File | Production route | Surface | What it proves |
| --- | --- | --- | --- |
| `index.html` | `/` | Decide / learn | Landing composition, hero code specimen, three bets, gate table, docs directory |
| `quickstart.html` | `/docs/quickstart/` | Learn / read | Three-column docs shell, sidebar, article typography, code blocks with copy, TOC scrollspy, mobile drawer |
| `errors.html` | `/docs/errors/` | Explore / find | Error catalog with live search, family filters, result count, empty state, anchored rows |

The remaining docs routes reuse the Quickstart template:
`/docs/design/`, `/docs/failure-modes/`, `/docs/agents/` (built from
`docs/llms.txt`), `/docs/scope/`, `/docs/identity/`, `/docs/naming/`.

## Design decisions

- **Light first, dark opt-in.** Paper `#F4EFE5` and Ink `#171412` carry almost
  everything. Kerf `#D8A272` marks only the cut: active nav notch, eyebrow
  square, hero period, code keyword accents. Vermilion is reserved for error
  codes; Verdigris for fixes and requirements.
- **Inter and monospace, as defined in `docs/identity.md`.** No extra display
  face. Large headline scale does the editorial work.
- **No generic cards or gradients.** The landing page uses an asymmetric hero,
  a three-column editorial band, a ledger table, and a numbered directory.
  The docs shell is a three-column reading layout with a compact sidebar and a
  quiet right TOC.
- **Errors are a catalog, not a wall of tables.** Search, family chips, stable
  anchors, and a separate fix line make the 34 codes scannable and linkable.
- **Works without JavaScript.** Content is static HTML; JS adds theme toggle,
  copy buttons, search/filter, TOC highlight, and the mobile drawer.
- **No external requests.** Assets are the repo's local SVGs. Fonts fall back
  from Inter to the system stack.

## Verification

- Rendered at 1440px and 390px in Chromium, light and dark themes.
- Checked hero, docs, catalog, mid-page code blocks, mobile drawer, empty search
  state, filter behavior, and TOC state.
- Mobile docs navigation opens as a drawer with scrim; desktop hides the
  hamburger.
- All local `href` and `src` targets resolve to files in this repository.

## Next step after approval

Build the production site generator that turns `README.md`, `docs/*.md`, and
`docs/llms.txt` into these routes, then add the GitHub Pages workflow. Keep the
prototype files as the visual reference; do not ship them as the site root.

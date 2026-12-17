# Kerflet identity

## Name

A kerf is the narrow cut a saw makes. It is the width the blade removes, and it decides whether two pieces meet flush or bind. A kerf too wide leaves a gap. A kerf off the line cuts the wrong shape. The word is short, concrete, and shared by everyone who has ever fitted one piece to another.

Kerflet is a small, exact kerf: the cut that makes the parts fit. The product applies that idea to an agent-written data layer. The schema is the single plan. The types, validators, queries, and migrations are cut to fit it. When an AI agent edits one side and forgets the other, the cut is off, and the joint fails at build time instead of going loose in production.

Etymology: `kerf` (Old English *cyrf*, a cutting; the slot left by a saw) plus the diminutive suffix `-let`. Coined as a product name; see [docs/naming.md](naming.md) for the availability evidence and the rejected candidates.

## Pronunciation

- English: **KERF-let** (`/ˈkɜːrf.lət/`), stress on the first syllable, short e, as in *kerf* plus *let*.
- Portuguese: **QUÉR-flet** (`/ˈkɛʁ.flet/`), stress on the first syllable, final `t` pronounced lightly.

## Taglines

- English: **Cut to fit.**
- Portuguese: **Corte para encaixar.**

## One-liner

> The agent-friendly TypeScript ORM. Schema, types, and migrations that fit, and fail loudly when they don't.

## Positioning

Kerflet is an ORM for codebases that AI agents write and maintain. It makes three bets:

1. A small, explicit API gives an agent fewer wrong patterns to copy.
2. Types derived from one schema turn drift into a compile error. There is no generate step, so there is no stale client.
3. A single `kerflet check` command replays the database for real and reports every mismatch with the exact command that fixes it.

It is not a general purpose ORM competing on query features. It competes on how few silent failures an agent can ship.

## Voice

Kerflet speaks like a joiner: plain, exact, no ceremony. The product voice applies to docs, CLI output, and error messages, in English.

- Lead with the fact. "update needs a where clause." Not "We noticed that your update statement..."
- Name the exact file, column, command, or code.
- Give one action per message. If there are two fixes, print two commands on two lines.
- Never blame the reader. The agent reading the error may be a language model.
- No exclamation marks, no emoji, no "oops", no "please".

Good error message:

```text
KRF4001  empty where clause
  query: update users set role = ?  (0 conditions)
  fix:   db.users.update({ where: { id }, data: { role } })
  docs:  https://github.com/marco-quintella/kerflet/blob/main/docs/errors.md#krf4001
```

Bad error message:

> Oops! It looks like something went wrong with your query. Please check your where clause and try again.

## Palette

| Token | Hex | Use |
| --- | --- | --- |
| Ink | `#171412` | Text on light, mark tile, dark surfaces |
| Paper | `#F4EFE5` | Page background on light, glyph on ink |
| Walnut | `#8A5B38` | Secondary accents, inverted mark piece |
| Kerf | `#D8A272` | Right piece of the mark (named for the kerf) |
| Vermilion | `#D9482B` | Errors, destructive warnings, focus |
| Verdigris | `#2F6F62` | Success, passing checks |

Use Ink and Paper for almost everything. Vermilion means an error or a destructive operation, and nothing else.

## Typography

- Headings and UI: Inter, falling back to system sans (`Segoe UI`, Helvetica, Arial).
- Code, CLI output, and error codes: ui-monospace, falling back to `JetBrains Mono`, `SF Mono`, Consolas, monospace.
- Wordmark: lowercase `kerflet`, semibold, tight tracking.
- Error codes use the `KRF` prefix and four digits.

## Mark

The mark is a square tile split into two interlocking pieces. The channel between them is the kerf, 6 px at 64 px. The left piece is Paper. The right piece is Kerf. Two colors make the two pieces read at 16 pixels, where a one color version merges into a single block. On dark surfaces the inverted mark uses a Paper tile, an Ink left piece, and a Walnut right piece.

Files (all SVG, plain and hand-written):

- `assets/logo/mark-light.svg`: square tile for light surfaces, used for avatars.
- `assets/logo/mark-dark.svg`: inverted square tile for dark surfaces.
- `assets/logo/favicon.svg`: favicon tile with a slightly wider kerf for 16 px.
- `assets/logo/wordmark-light.svg`: `kerflet` wordmark for light surfaces.
- `assets/logo/wordmark-dark.svg`: `kerflet` wordmark for dark surfaces.
- `assets/logo/lockup-light.svg`: mark plus wordmark for light surfaces.
- `assets/logo/lockup-dark.svg`: mark plus wordmark for dark surfaces.
- `assets/brand-preview.html`: visual reference for the whole system.
- `assets/social-preview.png`: 1280×640 social card for GitHub repository settings (upload under Settings, General, Social preview).

Do not stretch the mark, recolor the kerf gap, or place the light wordmark on a dark surface.

## Naming conventions

| Thing | Name |
| --- | --- |
| Repository | `marco-quintella/kerflet` |
| npm package | `kerflet` |
| CLI binary | `kerflet` |
| Config file | `kerflet.config.ts` |
| Schema entry | `src/db/schema.ts` (default, configurable) |
| Migrations directory | `migrations/` with `NNNN_slug.sql` files |
| Migration ledger table | `_kerflet_migrations` |
| Error codes | `KRF1xxx` schema, `KRF3xxx` migrations, `KRF4xxx` runtime, `KRF5xxx` config |
| Verification skills | `.cursor/skills/verify-kerflet`, `.cursor/skills/verify-kerflet-formal` |

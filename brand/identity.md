# Mortise identity

## Name

A mortise is the pocket cut into one piece of wood to receive the tenon on another. The joint holds because the two pieces are cut to match before they meet.

Mortise applies that idea to an agent-written data layer. The schema is the mortise. The types, validators, queries, and migrations are cut to fit it. When an AI agent edits one side and forgets the other, the joint fails at build time instead of going loose in production.

The word is short, concrete, and rare in developer tooling. People who work with wood already know it. Everyone else learns it once from the first line of the README.

## One-liner

> The agent-friendly TypeScript ORM. Schema, types, and migrations that fit, and fail loudly when they don't.

## Tagline

> Cut to fit.

## Positioning

Mortise is an ORM for codebases that AI agents write and maintain. It makes three bets:

1. A small, explicit API gives an agent fewer wrong patterns to copy.
2. Types derived from one schema turn drift into a compile error.
3. A single `mortise check` command plays the database for real and reports every mismatch with the exact command that fixes it.

It is not a general purpose ORM competing on query features. It competes on how few silent failures an agent can ship.

## Voice

Mortise speaks like a joiner: plain, exact, no ceremony. The product voice applies to docs, CLI output, and error messages, in English.

- Lead with the fact. "update needs a where clause." Not "We noticed that your update statement..."
- Name the exact file, column, command, or code.
- Give one action per message. If there are two fixes, print two commands on two lines.
- Never blame the reader. The agent reading the error may be a language model.
- No exclamation marks, no emoji, no "oops", no "please".

Good error message:

```
MTS4001  empty where clause
  query: update users set role = ?  (0 conditions)
  fix:   db.users.update({ where: { id }, data: { role } })
  docs:  https://github.com/marco-quintella/mortise/blob/main/docs/errors.md#MTS4001
```

Bad error message:

> Oops! It looks like something went wrong with your query. Please check your where clause and try again.

## Palette

| Token | Hex | Use |
| --- | --- | --- |
| Ink | `#171412` | Text on light, mark tile, dark surfaces |
| Paper | `#F4EFE5` | Page background on light, glyph on ink |
| Walnut | `#8A5B38` | Secondary accents, inverted mark piece |
| Tenon | `#D8A272` | Right piece of the mark only |
| Vermilion | `#D9482B` | Errors, destructive warnings, focus |
| Verdigris | `#2F6F62` | Success, passing checks |

Use Ink and Paper for almost everything. Vermilion means an error or a destructive operation, and nothing else.

## Typography

- Headings and UI: Inter, falling back to system sans (`Segoe UI`, Helvetica, Arial).
- Code, CLI output, and error codes: ui-monospace, falling back to `JetBrains Mono`, `SF Mono`, Consolas, monospace.
- Wordmark: lowercase `mortise`, semibold, tight tracking.
- Error codes use the `MTS` prefix and four digits.

## Mark

The mark is a square ink tile split into two interlocking pieces with a six pixel gap between them. The left piece is Paper. The right piece is Tenon. Two colors make the two pieces read at 16 pixels, where a one color version merges into a single block. The inverted mark on dark surfaces uses a Paper tile, an Ink left piece, and a Walnut right piece.

Files:

- `assets/mark.svg`: square tile, used for avatars and favicons.
- `assets/logo.svg`: mark plus wordmark for light backgrounds.
- `assets/logo-dark.svg`: mark plus wordmark for dark backgrounds.
- `brand/board.html`: visual reference for the whole system.

Do not stretch the mark, recolor the gap, or place the light wordmark on a dark surface.

## Naming conventions

| Thing | Name |
| --- | --- |
| Repository | `marco-quintella/mortise` |
| npm package | `mortise-orm` |
| CLI binary | `mortise` |
| Config file | `mortise.config.ts` |
| Schema entry | `src/db/schema.ts` (default, configurable) |
| Migrations directory | `migrations/` with `NNNN_slug.sql` files |
| Migration ledger table | `_mortise_migrations` |
| Error codes | `MTS1xxx` schema, `MTS3xxx` migrations, `MTS4xxx` runtime, `MTS5xxx` config |

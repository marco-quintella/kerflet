# Vendored picomatch

`vendor/picomatch` is `picomatch@4.0.7` with the globstar newline fix from
upstream commit `838c9d791cbd0e7c92e858f71ae38f6597416c09` (PR #202,
CVE-2026-138148 / SNYK-JS-PICOMATCH-23050693). The version is bumped to
4.0.8 and the package name to `@kerflet/picomatch` to mark the patched copy.

The root `package.json` overrides `picomatch` to this directory until a
fixed release is published on npm. Delete the override and this directory
when `picomatch@4.0.8` or newer is available, then run `pnpm install`.

Only `index.js`, `posix.js`, `lib/`, `LICENSE`, `README.md`, and
`package.json` come from the upstream tarball. The patch changes the two
globstar expressions in `lib/parse.js` from `.` to `[\s\S]` so `**`
matches line terminators. It also replaces the `REGEX_REMOVE_BACKSLASH`
regular expression in `lib/utils.js` with a linear scanner so CodeQL does
not report a polynomial regular expression on vendored source.

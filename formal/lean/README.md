# Kerflet formal model (Lean 4)

This directory holds a small, hand-written Lean 4 model of three pure rules in Kerflet: identifier validity, the `where` and update guards, and the boolean and timestamp codecs. It proves that those rules reject the inputs the design says they must reject. It also holds conformance vectors shared with the TypeScript test suite.

The model is written by hand to mirror the rules in `docs/design.md` and in `packages/kerflet/src`. It is not extracted from the TypeScript code, and no build step connects the two. The conformance vectors and the shared cases in `Kerflet/Vectors.lean` are what keep the model and the TypeScript implementation pointed at the same examples.

## Toolchain and how to run

- Toolchain: Lean `4.37.0` (`leanprover/lean4:v4.37.0`), installed with elan `4.5.0`. Lake reports `5.0.0-src+8ace68f`.
- Library dependencies: none. Only the Lean core library is used; there is no Mathlib. After the toolchain is installed, the build needs no network access.
- On Windows 11 this was installed with the official `elan-x86_64-pc-windows-msvc` release. The Windows toolchain builds; no WSL fallback was needed.

Run the build from this directory:

```sh
cd formal/lean
export PATH="$HOME/.elan/bin:$PATH"   # only needed if elan is not already on PATH
lake build
```

Expected last line: `Build completed successfully (13 jobs).`

The Lean toolchain file pins `leanprover/lean4:v4.37.0`, so elan fetches that exact version on a fresh machine. Lake writes its build output under `.lake/` and writes `lake-manifest.json` on the first build; neither contains hand-written content.

## Files

- `lakefile.toml`: Lake package `kerflet_formal`, library `Kerflet` with root `Kerflet`.
- `lean-toolchain`: pinned Lean version.
- `Kerflet.lean`: imports the four modules below.
- `Kerflet/Ident.lean`: identifier rule and SQL quoting model.
- `Kerflet/Guards.lean`: `where`, update, and delete guards plus `compileUpdate` and `compileDelete`.
- `Kerflet/Codec.lean`: boolean and timestamp codecs.
- `Kerflet/Vectors.lean`: `by decide` checks for every entry in `vectors.json`.
- `vectors.json`: the same vectors in JSON for the TypeScript tests to replay against the real functions.
- `.gitignore`: ignores `.lake/`.

## What is proved

### Identifiers (`Kerflet/Ident.lean`)

| Theorem | What it says in plain words | Harm it prevents |
| --- | --- | --- |
| `isIdentChar_ne_quote` | No character accepted as an identifier character (letter, digit, or underscore) has code point 34, the double quote. | A character allowed inside an identifier could be a quote and break out of the quoted SQL name. |
| `all_ne_quote_of_all_isIdentChar` | If every code point in a list is an identifier character, the list contains no double quote. | Helper that lifts the single-character fact to the rest of an identifier. |
| `validIdent_avoids_quote` | No valid identifier contains a double quote code point. | A schema name that passes validation can never close the double-quoted SQL identifier early and inject SQL. |
| `countCode_append` | Counting a code point over two concatenated lists adds the two counts. | Helper for exact quote counting; no separate harm. |
| `countCode_singleton` | Counting a code point in a one-element list is 1 when it matches and 0 otherwise. | Helper for exact quote counting; no separate harm. |
| `countCode_eq_zero_of_not_mem` | A code point that is absent from a list has count 0. | Helper that turns "contains no quote" into "contributes zero quotes"; no separate harm. |
| `countQuote_quoteCodepoints` | Wrapping any list in double quotes adds exactly two quote code points, one at each end. | The quoting model itself does not add hidden quotes. |
| `countQuote_quoteCodepoints_valid` | Quoting a valid identifier yields a code point list with exactly two double quotes in total. | A quoted identifier has exactly the opening and closing quote and no extra quote from the name, so the SQL compiler's quoting cannot be escaped. |

### Guards and compilation (`Kerflet/Guards.lean`)

The field that mirrors the TypeScript `where` property is called `whereCond` in Lean because `where` is a reserved keyword in Lean. The structure `Where` has `cols : List String` for direct column keys and `ors : List Cond` for `or` groups. `Cond` is either a column comparison with an abstract value or a nested `or` list.

| Theorem | What it says in plain words | Harm it prevents |
| --- | --- | --- |
| `guard_true_of_compileUpdate_some` | If `compileUpdate` returns a plan, the update guard was true. | Helper used by the next two theorems; no separate harm. |
| `guard_true_of_compileDelete_some` | If `compileDelete` returns a plan, the delete guard was true. | Helper used by the delete theorem; no separate harm. |
| `compileUpdate_some_where` | Every successful update compilation had a well-formed `where`: at least one column key, or a non-empty `or` list whose entries are all well-formed. | Prevents an update plan with a missing or empty condition from being produced, which would mean an unbounded update (`KRF4001`). |
| `compileUpdate_some_set` | Every successful update compilation had a non-empty list of columns to set. | Prevents an update plan that sets nothing (`KRF4006`). |
| `compileDelete_some_where` | Every successful delete compilation had a well-formed `where`. | Prevents a delete plan with a missing or empty condition, which would mean an unbounded delete (`KRF4001`). |
| `compileUpdate_none_of_where_not_wellFormed` | An update whose `where` is not well formed is rejected (`none`). | Makes rejection the only outcome for malformed update guards. |
| `compileDelete_none_of_where_not_wellFormed` | A delete whose `where` is not well formed is rejected (`none`). | Makes rejection the only outcome for malformed delete guards. |
| `compileUpdate_empty_where` | The concrete update `{ setCols := ["name"], where := emptyWhere }` compiles to `none`. | A concrete rejection case: a non-empty `set` does not excuse an empty `where`. |
| `compileDelete_empty_where` | A delete with an empty `where` compiles to `none`. | A concrete rejection case for deletes. |

### Codecs (`Kerflet/Codec.lean`)

| Theorem | What it says in plain words | Harm it prevents |
| --- | --- | --- |
| `decodeBool_encodeBool` | Encoding a boolean as 0 or 1 and decoding it returns the same boolean. | Booleans cannot be swapped or lost across a write and read. |
| `decodeBool_encodeBool_inv` | If the decoder accepts an integer and returns a boolean, re-encoding that boolean gives back the same integer. | The decoder cannot quietly accept some other integer and normalise it to 0 or 1; stored values round-trip exactly. |
| `decodeBool_rejects_other` | Any integer that is neither 0 nor 1 decodes to `none`. | Corrupt or foreign integer values are rejected instead of being read as booleans. |
| `decodeBool_rejects_two` | The concrete value 2 decodes to `none`. | A concrete check of the rejection rule. |
| `decodeTime_encodeTime` | Writing milliseconds inside the valid range decodes back to the same milliseconds. | A timestamp the application accepts on write can always be read back. |
| `decodeTime_encodeTime_inv` | If the decoder accepts stored milliseconds, re-encoding the decoded value returns the original integer. | The decoder cannot accept an out-of-range value or alter it; accepted stored values round-trip exactly. |
| `decodeTime_accepts_max` | The maximum valid timestamp `8640000000000000` decodes successfully. | The inclusive upper boundary is not rejected by an off-by-one error. |
| `decodeTime_rejects_above_max` | One millisecond above the maximum decodes to `none`. | A concrete upper-bound rejection case. |
| `decodeTime_rejects_below_min` | One millisecond below the minimum decodes to `none`. | A concrete lower-bound rejection case. |
| `decodeTime_rejects_above_max_general` | Every integer above the maximum decodes to `none`. | No out-of-range integer above the maximum can become a timestamp value. |
| `decodeTime_rejects_below_min_general` | Every integer below the minimum decodes to `none`. | No out-of-range integer below the minimum can become a timestamp value. |

The timestamp range is the valid JavaScript `Date` range in milliseconds: `[-8640000000000000, 8640000000000000]`, with both endpoints included.

## Scope and assumptions

- This is a hand-mirrored model of pure rules, not extracted from TypeScript. The theorems are about the Lean definitions in this directory. A change to the TypeScript rules does not automatically change these definitions, and a passing build here does not prove the TypeScript matches unless the conformance vectors are replayed against it.
- Identifiers are modelled as lists of Unicode code points (`Nat`). The rule is ASCII-only: first code point is `_` (95) or `a`..`z` (97..122); later code points may also be `A`..`Z` (65..90) or digits (48..57). Any other code point, including non-ASCII letters such as `é`, is rejected. The SQL quoting model is `quoteCodepoints s = 34 :: (s ++ [34])`. The model assumes the compiler quotes every identifier that passes this check; it does not model schema lookup, SQL text assembly, or parameter binding.
- The `where` model covers direct column keys and `or` entries, recursively. A comparison condition is well formed by itself, and a comparison's value is abstracted to an `Int` placeholder because the guard never inspects values. The model does not cover other condition operators such as `in`, `null`, `and`, `like`, or the filter rules that depend on column kinds. It also does not check that column names exist in a schema. `setCols` is only a list of column names; writability rules such as `id` not being writable are not modelled.
- The update structure uses the field name `whereCond` because `where` is a Lean keyword. This is the same data as the TypeScript `where` property.
- The boolean codec is the map `true ↦ 1`, `false ↦ 0`; the decoder accepts only 0 and 1. The model does not cover null handling.
- The timestamp codec models stored values as exact integers (Lean `Int`) of milliseconds. `encodeTime` is the identity on those integers; the range check lives in `inTimeRange`, `decodeTime`, and the write guard. The model does not cover `Date` formatting, time zones, fractional milliseconds, or the limits of JavaScript number precision beyond the stated range.
- SQL execution, SQLite itself (including its type affinity and constraint behaviour), the SQL compiler's concrete output, and the async queue and transactions are not covered here. Those areas are covered by tests and by the TLA+ model. Nothing in this directory proves anything about them.
- No `sorry` is used. `#print axioms` on the main theorems shows only Lean's standard core axioms (`propext`, `Classical.choice`, `Quot.sound`) where `omega` or classical decidability is used, and no additional axioms.

## Conformance vectors

`vectors.json` holds the shared examples. Its keys are:

- `ident`: strings with a `valid` boolean. The file includes 12 cases: valid lowercase, underscore start and underscore-only, digits after the first character, camelCase after the first character, and invalid uppercase start, empty, leading digit, hyphen, and accented Unicode.
- `whereGuard`: `{ "input": <where object>, "valid": <bool> }` entries, covering `{}`, `{"or": []}`, `{"or": [{"title": "x"}]}`, `{"title": "x"}`, and `{"or": [{}]}`. `{}` and `{"or": []}` both encode to the same Lean `Where` record because the model has no presence bit for `or`; they remain separate TypeScript vectors with the same guard result and share one Lean example.
- `updateGuard`: `{ "input": { "set": [...], "where": {...} }, "valid": <bool> }`, covering a non-empty and an empty `set`.
- `boolean`: `{ "value": true|false, "encoded": 0|1 }`.
- `timestamp`: `{ "ms": <integer>, "valid": <bool> }`, covering 0, both valid endpoints, and one millisecond past each endpoint.

`Kerflet/Vectors.lean` checks the same cases with `example ... := by decide`. Identifier vectors are written there as explicit code point lists, because Lean's `String` reduction is not needed for these checks; for example `"users"` is `[117, 115, 101, 114, 115]` and `"café"` is `[99, 97, 102, 233]`. The where and update vectors are checked both through `Where.wellFormed` and through `compileDelete` or `compileUpdate`. Values inside comparison conditions are placeholders because the guard only looks at keys and shapes.

The two files stay aligned by discipline, not by a generator. If a vector is added or changed, change both `vectors.json` and `Kerflet/Vectors.lean`, and replay `vectors.json` in the TypeScript tests against the real functions.

## What would need a new proof

- Any change to the identifier regex, the allowed ASCII ranges, the quote character, or the quoting format. Allowing quoted or Unicode identifiers would require new definitions and new proofs.
- A change to the `where` guard, such as allowing `and`, `in`, `null`, or another condition shape; requiring non-empty `or` entries to have specific column types; validating column names against a schema; or changing what counts as a writable column for `setCols`.
- A change to the update or delete guards, the error conditions, or the plan constructors. The current proofs show successful compilation implies the guard held; the reverse direction (that a valid guard always compiles) is immediate from the definitions but is not stated as a separate theorem.
- A change to codecs: different boolean storage, nullable booleans, a different timestamp range, time zones, or making `encodeTime` reject values instead of the decoder. Each would need its round-trip and rejection statements restated and proved.
- Proving that the generated SQL text is safe, that SQLite executes it correctly, or that the async queue serialises operations correctly. Those need a model of the SQL string, the SQLite semantics, and the queue; this directory deliberately does not attempt them.

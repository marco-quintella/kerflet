import Mortise.Ident
import Mortise.Guards
import Mortise.Codec

/-!
Conformance vectors shared with `formal/lean/vectors.json`.

Each `example` mirrors one entry in the JSON file. Identifier inputs are the
UTF-8 code points of the JSON strings, so this file does not depend on String
decidability for the checks to reduce.
-/

namespace Mortise.Vectors

open Mortise.Ident Mortise.Guards Mortise.Codec

-- Identifiers (vectors.json "ident")

example : validIdent [117, 115, 101, 114, 115] = true := by decide             -- "users"
example : validIdent [117, 115, 101, 114, 95, 110, 97, 109, 101] = true := by decide -- "user_name"
example : validIdent [95, 104, 105, 100, 100, 101, 110] = true := by decide       -- "_hidden"
example : validIdent [117, 115, 101, 114, 50] = true := by decide                 -- "user2"
example : validIdent [95] = true := by decide                                     -- "_"
example : validIdent [97, 49, 95, 98, 50] = true := by decide                     -- "a1_b2"
example : validIdent [85, 115, 101, 114, 115] = false := by decide                -- "Users"
example : validIdent [] = false := by decide                                      -- ""
example : validIdent [49, 117, 115, 101, 114] = false := by decide                -- "1user"
example : validIdent [117, 115, 101, 114, 45, 110, 97, 109, 101] = false := by decide -- "user-name"
example : validIdent [99, 97, 102, 233] = false := by decide                      -- "café"
example : validIdent [117, 115, 101, 114, 78, 97, 109, 101] = true := by decide  -- "userName"

-- Quoting model: a valid identifier wrapped in quotes has exactly two quotes.

example : quoteCodepoints [97] = [34, 97, 34] := by decide
example : countCode 34 (quoteCodepoints [117, 115, 101, 114, 115]) = 2 := by decide

-- Where guard (vectors.json "whereGuard")
-- Checked through the guard predicate and through delete compilation.
-- The JSON values (for example "x" or 1) are not inspected by the guard, so
-- the comparison model uses an integer placeholder for the value.

example : Where.wellFormed { cols := [], ors := [] } = false ∧
    (compileDelete { whereCond := { cols := [], ors := [] } }).isSome = false := by decide
-- {}
example : Where.wellFormed { cols := [], ors := [] } = false ∧
    (compileDelete { whereCond := { cols := [], ors := [] } }).isSome = false := by decide
-- {"or": []}
example : Where.wellFormed { cols := [], ors := [Cond.cmp "title" 0] } = true ∧
    (compileDelete { whereCond := { cols := [], ors := [Cond.cmp "title" 0] } }).isSome = true := by decide
-- {"or": [{"title": "x"}]}
example : Where.wellFormed { cols := ["title"], ors := [] } = true ∧
    (compileDelete { whereCond := { cols := ["title"], ors := [] } }).isSome = true := by decide
-- {"title": "x"}
example : Where.wellFormed { cols := [], ors := [Cond.or []] } = false ∧
    (compileDelete { whereCond := { cols := [], ors := [Cond.or []] } }).isSome = false := by decide
-- {"or": [{}]}

-- Update guard (vectors.json "updateGuard")

example : (compileUpdate { setCols := ["name"], whereCond := { cols := ["id"], ors := [] } }).isSome = true := by decide
-- {"set": ["name"], "where": {"id": 1}}

example : (compileUpdate { setCols := [], whereCond := { cols := ["id"], ors := [] } }).isSome = false := by decide
-- {"set": [], "where": {"id": 1}}

-- Boolean codec (vectors.json "boolean")

example : encodeBool true = 1 ∧ decodeBool 1 = some true := by decide
example : encodeBool false = 0 ∧ decodeBool 0 = some false := by decide

-- Timestamp codec (vectors.json "timestamp")

example : inTimeRange 0 = true ∧ decodeTime 0 = some 0 := by decide
example : inTimeRange 8640000000000000 = true ∧ decodeTime 8640000000000000 = some 8640000000000000 := by decide
example : inTimeRange (-8640000000000000) = true ∧ decodeTime (-8640000000000000) = some (-8640000000000000) := by decide
example : inTimeRange 8640000000000001 = false ∧ decodeTime 8640000000000001 = none := by decide
example : inTimeRange (-8640000000000001) = false ∧ decodeTime (-8640000000000001) = none := by decide

end Mortise.Vectors

namespace Mortise.Ident

/-- Code point of the double quote character `"`. -/
def quoteCode : Nat := 34

/-- An identifier start is `_` (95) or an ASCII lowercase letter (97..122). -/
def isIdentStart (c : Nat) : Bool :=
  decide (c = 95 ∨ (97 ≤ c ∧ c ≤ 122))

/-- An identifier character after the first is a start character, an ASCII
uppercase letter (65..90), or an ASCII digit (48..57). -/
def isDigit (c : Nat) : Bool :=
  decide (48 ≤ c ∧ c ≤ 57)

def isUpper (c : Nat) : Bool :=
  decide (65 ≤ c ∧ c ≤ 90)

/-- An identifier start, an ASCII uppercase letter, or an ASCII digit. -/
def isIdentChar (c : Nat) : Bool :=
  isIdentStart c || isUpper c || isDigit c

/-- A non-empty list whose first code point is an identifier start and whose
remaining code points are all identifier characters. -/
def validIdent : List Nat → Bool
  | [] => false
  | c :: rest => isIdentStart c && rest.all isIdentChar

/-- Wrap a list of code points in double quotes, modelled as code point 34. -/
def quoteCodepoints (s : List Nat) : List Nat := 34 :: (s ++ [34])

/-- Count occurrences of a code point in a list. -/
def countCode (c : Nat) : List Nat → Nat
  | [] => 0
  | x :: xs => (if x = c then 1 else 0) + countCode c xs

-- Basic character facts

theorem isIdentChar_ne_quote {c : Nat} (h : isIdentChar c = true) : c ≠ 34 := by
  simp [isIdentChar, isIdentStart, isUpper, isDigit] at h
  omega

theorem all_ne_quote_of_all_isIdentChar {s : List Nat}
    (h : s.all isIdentChar = true) : (34 : Nat) ∉ s := by
  induction s with
  | nil => simp
  | cons a t ih =>
    simp only [List.all_cons, Bool.and_eq_true] at h
    intro hmem
    cases hmem with
    | head => exact isIdentChar_ne_quote h.1 rfl
    | tail _ ht => exact ih h.2 ht

/-- No valid identifier contains a double quote code point. -/
theorem validIdent_avoids_quote {s : List Nat} (h : validIdent s = true) :
    (34 : Nat) ∉ s := by
  cases s with
  | nil => simp [validIdent] at h
  | cons c rest =>
    simp only [validIdent, Bool.and_eq_true] at h
    have hc : isIdentChar c = true := by simp [isIdentChar, h.1]
    intro hmem
    cases hmem with
    | head => exact isIdentChar_ne_quote hc rfl
    | tail _ ht => exact all_ne_quote_of_all_isIdentChar h.2 ht

-- Counting quotes

theorem countCode_append (c : Nat) (s t : List Nat) :
    countCode c (s ++ t) = countCode c s + countCode c t := by
  induction s with
  | nil => simp [countCode]
  | cons a s ih =>
    simp only [List.cons_append, countCode, ih]
    omega

theorem countCode_singleton (c x : Nat) :
    countCode c [x] = if x = c then 1 else 0 := by
  simp [countCode]

theorem countCode_eq_zero_of_not_mem {c : Nat} {s : List Nat} (h : c ∉ s) :
    countCode c s = 0 := by
  induction s with
  | nil => rfl
  | cons a t ih =>
    have ha : a ≠ c := fun heq => h (by simp [heq])
    have ht : c ∉ t := fun hm => h (List.mem_cons_of_mem a hm)
    simp [countCode, ha, ih ht]

/-- Quoting a code point list adds exactly two quote code points. -/
theorem countQuote_quoteCodepoints (s : List Nat) :
    countCode 34 (quoteCodepoints s) = 2 + countCode 34 s := by
  simp [quoteCodepoints, countCode_append, countCode] <;> omega

/-- A quoted valid identifier contains exactly two double quotes, and no
double quote comes from the identifier itself. -/
theorem countQuote_quoteCodepoints_valid {s : List Nat} (h : validIdent s = true) :
    countCode 34 (quoteCodepoints s) = 2 := by
  have hq : (34 : Nat) ∉ s := validIdent_avoids_quote h
  rw [countQuote_quoteCodepoints, countCode_eq_zero_of_not_mem hq]

end Mortise.Ident

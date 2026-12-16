namespace Kerflet.Guards

/-- A single `where` condition: a column comparison (value abstracted) or a
nested `or` group. -/
inductive Cond where
  | cmp (column : String) (value : Int)
  | or (conds : List Cond)

mutual
  /-- A comparison is well formed; an `or` group is well formed when it is
  non-empty and every entry is well formed. -/
  def Cond.wellFormed : Cond → Bool
    | .cmp _ _ => true
    | .or cs => !cs.isEmpty && Cond.listWellFormed cs

  def Cond.listWellFormed : List Cond → Bool
    | [] => true
    | c :: cs => Cond.wellFormed c && Cond.listWellFormed cs
end

/-- The guard-relevant shape of a `where` object: direct column keys and
`or` groups. -/
structure Where where
  cols : List String := []
  ors : List Cond := []

/-- A `where` is valid iff it has at least one column key or a non-empty `or`
list whose entries are all valid conditions. -/
def Where.wellFormed (w : Where) : Bool :=
  !w.cols.isEmpty || (!w.ors.isEmpty && Cond.listWellFormed w.ors)

def emptyWhere : Where := { cols := [], ors := [] }

/-- Update input. The field is named `whereCond` because `where` is a Lean
keyword; it mirrors the `where` property in TypeScript. -/
structure Update where
  setCols : List String
  whereCond : Where

structure Delete where
  whereCond : Where

/-- A compiled write plan. Construction is only reachable through the
compilers below. -/
inductive Plan where
  | update (setCols : List String) (whereCond : Where)
  | delete (whereCond : Where)

/-- An update compiles iff the `where` is well formed and at least one column
is being set. -/
def updateGuard (u : Update) : Bool :=
  u.whereCond.wellFormed && !u.setCols.isEmpty

/-- A delete compiles iff the `where` is well formed. -/
def deleteGuard (d : Delete) : Bool :=
  d.whereCond.wellFormed

def compileUpdate (u : Update) : Option Plan :=
  if updateGuard u then some (.update u.setCols u.whereCond) else none

def compileDelete (d : Delete) : Option Plan :=
  if deleteGuard d then some (.delete d.whereCond) else none

-- Basic facts about the compilers

theorem guard_true_of_compileUpdate_some {u : Update} {p : Plan}
    (h : compileUpdate u = some p) : updateGuard u = true := by
  cases hg : updateGuard u with
  | true => rfl
  | false => simp [compileUpdate, hg] at h

theorem guard_true_of_compileDelete_some {d : Delete} {p : Plan}
    (h : compileDelete d = some p) : deleteGuard d = true := by
  cases hg : deleteGuard d with
  | true => rfl
  | false => simp [compileDelete, hg] at h

/-- Any successful update compilation came from a well-formed `where`. -/
theorem compileUpdate_some_where {u : Update} {p : Plan}
    (h : compileUpdate u = some p) : u.whereCond.wellFormed = true := by
  have hg : updateGuard u = true := guard_true_of_compileUpdate_some h
  simp only [updateGuard, Bool.and_eq_true] at hg
  exact hg.1

/-- Any successful update compilation had a non-empty `set` list. -/
theorem compileUpdate_some_set {u : Update} {p : Plan}
    (h : compileUpdate u = some p) : u.setCols ≠ [] := by
  have hg : updateGuard u = true := guard_true_of_compileUpdate_some h
  simp only [updateGuard, Bool.and_eq_true] at hg
  intro hnil
  rw [hnil] at hg
  simp [List.isEmpty] at hg

/-- Any successful delete compilation came from a well-formed `where`. -/
theorem compileDelete_some_where {d : Delete} {p : Plan}
    (h : compileDelete d = some p) : d.whereCond.wellFormed = true := by
  have hg : deleteGuard d = true := guard_true_of_compileDelete_some h
  simpa [deleteGuard] using hg

/-- An ill-formed update `where` is rejected. -/
theorem compileUpdate_none_of_where_not_wellFormed {u : Update}
    (h : u.whereCond.wellFormed = false) : compileUpdate u = none := by
  simp [compileUpdate, updateGuard, h]

/-- An ill-formed delete `where` is rejected. -/
theorem compileDelete_none_of_where_not_wellFormed {d : Delete}
    (h : d.whereCond.wellFormed = false) : compileDelete d = none := by
  simp [compileDelete, deleteGuard, h]

/-- An update with an empty `where` is rejected even when `set` is non-empty. -/
theorem compileUpdate_empty_where :
    compileUpdate { setCols := ["name"], whereCond := emptyWhere } = none := by
  simp [compileUpdate, updateGuard, emptyWhere, Where.wellFormed, Cond.listWellFormed]

/-- A delete with an empty `where` is rejected. -/
theorem compileDelete_empty_where :
    compileDelete { whereCond := emptyWhere } = none := by
  simp [compileDelete, deleteGuard, emptyWhere, Where.wellFormed, Cond.listWellFormed]

end Kerflet.Guards

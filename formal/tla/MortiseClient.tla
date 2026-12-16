---------------------------- MODULE MortiseClient ----------------------------
(***************************************************************************)
(* Safety model of one Mortise client: one operation queue, external       *)
(* operations run one at a time, and a transaction holds the queue and     *)
(* stages its writes until commit.                                         *)
(*                                                                         *)
(* The model is deliberately abstract. Values are a two-element set and    *)
(* external operations are four opcodes (two reads, two writes). A write   *)
(* adds its value to `committed`; a read leaves `committed` unchanged.     *)
(* `staged` is the set of values written by the active transaction.        *)
(*                                                                         *)
(* `prev` is a ghost record of the preceding state (its transaction flag,  *)
(* committed set, staged set, and the action that produced the current     *)
(* state). It lets the invariants below talk about state changes, which    *)
(* TLC can only check as state predicates.                                 *)
(***************************************************************************)

EXTENDS Integers, FiniteSets, TLC

CONSTANTS
    Values,   \* values a write can commit
    Ops       \* external operations: reads and writes

ASSUME
    /\ Values = {1, 2}
    /\ Ops = {"r1", "r2", "w1", "w2"}

IsWrite(op) == op \in {"w1", "w2"}

WriteValue(op) ==
    CASE op = "w1" -> 1
      [] op = "w2" -> 2
      [] OTHER    -> 0  \* unreachable: WriteValue is only used when IsWrite(op)

Actions ==
    {"Init", "Submit", "ExecOp", "TxStart", "TxWrite", "TxCommit", "TxAbort"}

VARIABLES
    txActive,        \* TRUE while a transaction holds the queue
    staged,          \* values written by the active transaction
    committed,       \* values visible to every reader (committed state)
    committedStart,  \* snapshot of committed taken at TxStart
    pending,         \* submitted external operations not yet executed
    executed,        \* external operations that have run
    prev             \* ghost: preceding state and the action taken

vars == <<txActive, staged, committed, committedStart, pending, executed, prev>>

Prev(act) ==
    [action    |-> act,
     txActive  |-> txActive,
     committed |-> committed,
     staged    |-> staged]

Init ==
    /\ txActive       = FALSE
    /\ staged         = {}
    /\ committed      = {}
    /\ committedStart = {}
    /\ pending        = {}
    /\ executed       = {}
    /\ prev           = [action    |-> "Init",
                         txActive  |-> FALSE,
                         committed |-> {},
                         staged    |-> {}]

(* An external operation enters the queue. Each operation is submitted once. *)
Submit(op) ==
    /\ op \in Ops
    /\ op \notin pending
    /\ op \notin executed
    /\ pending' = pending \cup {op}
    /\ UNCHANGED <<txActive, staged, committed, committedStart, executed>>
    /\ prev' = Prev("Submit")

(* An external operation runs on the shared connection. Only allowed while no
   transaction holds the queue. A write adds its value to committed. *)
ExecOp(op) ==
    /\ op \in pending
    /\ txActive = FALSE
    /\ pending'  = pending \ {op}
    /\ executed' = executed \cup {op}
    /\ committed' = IF IsWrite(op)
                    THEN committed \cup {WriteValue(op)}
                    ELSE committed
    /\ UNCHANGED <<txActive, staged, committedStart>>
    /\ prev' = Prev("ExecOp")

(* BEGIN IMMEDIATE: the transaction holds the queue and snapshots committed. *)
TxStart ==
    /\ txActive = FALSE
    /\ txActive'       = TRUE
    /\ committedStart' = committed
    /\ staged'         = {}
    /\ UNCHANGED <<committed, pending, executed>>
    /\ prev' = Prev("TxStart")

(* A write inside the callback stages its value; committed does not move. *)
TxWrite(v) ==
    /\ txActive
    /\ v \in Values
    /\ staged' = staged \cup {v}
    /\ UNCHANGED <<txActive, committed, committedStart, pending, executed>>
    /\ prev' = Prev("TxWrite")

(* Commit: staged becomes visible in one step and the queue is released. *)
TxCommit ==
    /\ txActive
    /\ committed' = committed \cup staged
    /\ txActive'  = FALSE
    /\ staged'    = {}
    /\ UNCHANGED <<committedStart, pending, executed>>
    /\ prev' = Prev("TxCommit")

(* ROLLBACK: staged is discarded, committed is untouched, queue is released. *)
TxAbort ==
    /\ txActive
    /\ txActive' = FALSE
    /\ staged'   = {}
    /\ UNCHANGED <<committed, committedStart, pending, executed>>
    /\ prev' = Prev("TxAbort")

(* Stuttering step: keeps the model from deadlocking when nothing is enabled. *)
Stutter ==
    UNCHANGED vars

Next ==
    \/ \E op \in Ops    : Submit(op)
    \/ \E op \in Ops    : ExecOp(op)
    \/ TxStart
    \/ \E v \in Values  : TxWrite(v)
    \/ TxCommit
    \/ TxAbort
    \/ Stutter

Spec == Init /\ [][Next]_vars

(***************************************************************************)
(* Invariants                                                              *)
(***************************************************************************)

TypeOK ==
    /\ txActive \in BOOLEAN
    /\ staged \subseteq Values
    /\ committed \subseteq Values
    /\ committedStart \subseteq Values
    /\ pending \subseteq Ops
    /\ executed \subseteq Ops
    /\ prev.action \in Actions
    /\ prev.txActive \in BOOLEAN
    /\ prev.committed \subseteq Values
    /\ prev.staged \subseteq Values

(* While a transaction holds the queue, the committed state never moves. *)
NoExternalDuringTx ==
    txActive => committed = committedStart

(* Staged writes exist only inside an active transaction. *)
StagedOnlyInTx ==
    staged /= {} => txActive

(* Bookkeeping: an operation is either pending or executed, never both. *)
PendingDisjointExecuted ==
    pending \cap executed = {}

(* Bookkeeping: the committed state never shrinks. *)
CommittedMonotonic ==
    prev.committed \subseteq committed

(* Transaction atomicity, stated over the transition into the current state:
   - an abort leaves committed untouched and discards staged;
   - committed changes only by an external ExecOp while no transaction is
     active, or by TxCommit, which publishes exactly the staged values;
   - staged changes only while the preceding state had a transaction active. *)
AtomicTx ==
    /\ prev.action = "TxAbort" =>
         (committed = prev.committed /\ txActive = FALSE /\ staged = {})
    /\ committed /= prev.committed =>
         (prev.action = "TxCommit")
         \/ (prev.action = "ExecOp" /\ prev.txActive = FALSE)
    /\ staged /= prev.staged => prev.txActive

=============================================================================

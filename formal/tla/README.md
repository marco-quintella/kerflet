# Kerflet client safety model (TLA+)

`KerfletClient.tla` models the operation queue of one Kerflet client and the
transaction boundary around it. `KerfletClient.cfg` tells TLC which invariants
to check. This is a safety model: it says what may never happen, not that the
queue eventually drains.

## Properties checked

**NoExternalDuringTx** (`txActive => committed = committedStart`). While a
transaction holds the queue, the committed state is still the snapshot taken
when the transaction started. In plain words: no external operation's write
becomes visible in the middle of an open transaction. The harm it prevents is
a write from another caller landing between `BEGIN IMMEDIATE` and
`COMMIT`/`ROLLBACK`: other readers would see half a transaction, and the write
would survive a rollback because it never belonged to the transaction.

**AtomicTx**. This one looks at the step that produced the current state
(through the `prev` ghost record):

- after `TxAbort`, `committed` equals its previous value, `staged` is empty,
  `spStack` is empty and the transaction is closed, so a rollback never leaves
  part of the transaction behind;
- after `SpAbort`, `committed` is unchanged, `staged` equals the snapshot saved
  by the matching `SpOpen`, the savepoint is removed and the transaction stays
  active, so a nested rollback discards only writes after its savepoint;
- `committed` changes only in `TxCommit`, or in `ExecOp` while the previous
  state had no active transaction, so no third path can publish values;
- `staged` changes only while the previous state had an active transaction, so
  staged writes cannot appear, change or vanish outside a transaction.

The harm it prevents is a transaction that commits partially, a write that
escapes a rollback, or a statement that touches transaction state while the
queue is not held.

Supporting invariants:

- `TypeOK`: every variable stays in its intended domain.
- `StagedOnlyInTx` (`staged /= {} => txActive`): staged values exist only
  inside an active transaction.
- `SpOnlyInTx` (`Len(spStack) > 0 => txActive`): savepoints exist only inside an
  active transaction.
- `PendingDisjointExecuted` (`pending \cap executed = {}`): an operation is
  either waiting or done, never both.
- `CommittedMonotonic` (`prev.committed \subseteq committed`): the committed
  state never shrinks, so a commit cannot erase an earlier commit.

`QueueDrain` is not checked. "Every submitted operation eventually runs" is a
liveness property. The model allows stuttering and does not assume a fair
scheduler, so TLC cannot establish it as an invariant. If drain ever matters,
it needs a separate liveness specification with fairness on `Submit` and
`ExecOp`.

## Model

Variables:

| Variable | Meaning |
| --- | --- |
| `txActive` | TRUE while a transaction holds the queue |
| `staged` | values written by the active transaction |
| `committed` | values visible to every reader |
| `committedStart` | snapshot of `committed` taken at `TxStart` |
| `pending` | submitted external operations not yet executed |
| `executed` | external operations that have run |
| `spStack` | snapshots of `staged` for each open savepoint |
| `prev` | ghost record of the previous state and the action taken |

Actions:

| Action | Effect |
| --- | --- |
| `Submit(op)` | moves an op into `pending`; each op is submitted once |
| `ExecOp(op)` | enabled only when `op \in pending` and `txActive = FALSE`; removes the op from `pending`, adds it to `executed`; a write adds its value to `committed`, a read does not |
| `TxStart` | enabled only when `txActive = FALSE`; sets `txActive`, snapshots `committed` into `committedStart`, clears `staged` |
| `TxWrite(v)` | enabled only when `txActive`; adds `v` to `staged` |
| `TxCommit` | `committed' = committed \cup staged`, `txActive' = FALSE`, `staged' = {}` |
| `TxAbort` | `staged' = {}`, `spStack' = <<>>`, `txActive' = FALSE`, `committed` unchanged |
| `SpOpen` | enabled when `txActive` and depth is below `MaxSp`; pushes `staged` onto `spStack` |
| `SpCommit` | enabled when `txActive` and a savepoint is open; removes the top snapshot, keeps `staged` |
| `SpAbort` | enabled when `txActive` and a savepoint is open; restores `staged` from the top snapshot and removes it |
| `Stutter` | `UNCHANGED vars`; keeps the model from deadlocking when nothing else is enabled |

## Bounds and assumptions

- One client, one queue, one connection. Two clients or two helper processes
  are not modelled.
- `Values = {1, 2}`. `Ops = {"r1", "r2", "w1", "w2"}`, where `r1` and `r2` are
  reads and `w1` writes `1`, `w2` writes `2`.
- Values are tracked as sets, not as a map from key to value. Writing the same
  value twice is one element in `committed`. Ordering between writes of
  different values does not matter in this model.
- One transaction at a time. `tx.transaction` savepoints are modeled up to
  `MaxSp = 2`; deeper nesting is bounded by the model constant, while the
  implementation allows arbitrary savepoint depth. Calling `db.transaction`
  inside a callback still raises `KRF4003` and has no model action.
- External operations are atomic: one operation is one step, with no
  interleaving inside it, and `ExecOp` is a synchronous completion, not a
  start. There are no in-flight operations in the model.
- The transaction callback is treated as one queued unit that begins with
  `TxStart` and ends with `TxCommit` or `TxAbort`. `TxAbort` is available in
  any state with `txActive`; the model does not distinguish an exception thrown
  by a statement from one thrown after several statements succeeded. The
  callback's own statements are the `TxWrite` and read steps; they run on the
  connection directly and never pass through `pending`.
- The model describes the queue and the transaction boundary, not SQLite.
  `BEGIN IMMEDIATE`, isolation between processes, busy timeouts and constraint
  failures belong to the driver and SQLite.
- Stuttering is allowed and always enabled. TLC's deadlock check stays on, and
  it stays quiet because every state has the `Stutter` step. No fairness is
  assumed.
- `prev` is a ghost record used only to express properties about state
  changes. It has no counterpart in the implementation.

## Mapping to the code

| Model | Implementation |
| --- | --- |
| `OpQueue` behaviour: one task at a time, arrival order | `OpQueue` in `packages/kerflet/src/client/queue.ts` (a promise tail). One instance lives on the client runtime in `packages/kerflet/src/client/client.ts`. |
| `Submit(op)` / `ExecOp(op)` | A non-direct call goes through `makeRun` and `runtime.queue.run(...)` in `client.ts`. When no transaction holds the queue, the task runs on the shared driver. |
| `TxStart` | `client.transaction` in `client.ts` enters `runtime.queue.run(...)` and keeps the queue for the whole callback, then `withTransaction` runs `BEGIN IMMEDIATE`. Taking the snapshot is `committedStart' = committed`. |
| `TxWrite(v)` | A statement issued on the `tx` handle: `makeQueryClient(runtime, { direct: true, txState }, run)`, created inside `txStorage.run(...)` (`packages/kerflet/src/client/tx.ts` holds the `AsyncLocalStorage`). It runs directly on the same connection, bypassing the queue. |
| `TxCommit` / `TxAbort` | `COMMIT` after the callback resolves and `ROLLBACK` in the catch of `withTransaction` in `client.ts`. |
| `SpOpen` / `SpCommit` / `SpAbort` | `makeNestedTransaction` and `withSavepoint` in `client.ts`: `SAVEPOINT kerflet_sp_N` pushes a snapshot, `RELEASE SAVEPOINT` on resolve, `ROLLBACK TO SAVEPOINT` plus `RELEASE SAVEPOINT` on throw. `spStack` models the active savepoint snapshots. |
| `KRF4008` | `makeRun` in `client.ts` rejects a non-direct call when `txStorage.getStore()?.owner === runtime.owner` (a `db` call from inside its own transaction callback), and rejects a `tx` handle whose `txState.open` is false (used after the transaction ended). In the model this is the structural rule that only `ExecOp` with `txActive = FALSE` may change `committed`, and that callback writes use the direct path. |
| `KRF4003` | `client.transaction` in `client.ts` rejects when called inside the same client's transaction context (`txStorage.getStore()?.owner === runtime.owner`). In the model `TxStart` requires `txActive = FALSE`; nested `tx.transaction` calls use `SpOpen`, not `TxStart`. |

## How to run

```
bash scripts/formal-tla.sh
```

The script looks for Java in this order: `$JAVA_HOME/bin/java` (or `java.exe`),
`java` on `PATH`, then `$HOME/.tools/jre21/bin/java.exe`. On Linux CI a JRE on
`PATH` is enough. If `formal/tla/.tools/tla2tools.jar` is missing or does not
match the pinned sha256, the script downloads it from the URL below and checks
the checksum before use. TLC runs with one worker and a metadir under
`formal/tla/.out/tlc`; all TLC output is printed to stdout and saved to
`formal/tla/.out/tlc.log`. The script exits 0 only when TLC exits 0 and prints
`Model checking completed. No error has been found`. Both `.tools/` and `.out/`
are ignored by the repository `.gitignore`.

Tool versions used for the check recorded below:

- Java: Temurin JRE `21.0.13.1+2` LTS, installed at
  `$HOME/.tools/jre21`.
- `tla2tools.jar`: downloaded from
  `https://github.com/tlaplus/tlaplus/releases/download/v1.7.4/tla2tools.jar`,
  sha256 `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`.
  The v1.7.4 asset has been stable since 2024-08-08; its manifest says
  `Implementation-Version: 2.0 2024-08-08` and TLC prints
  `TLC2 Version 2.19 of 08 August 2024 (rev: 5a47802)`. The v1.8.0 and rolling
  release assets are rebuilt in place, so this project pins v1.7.4 for
  reproducible checks.

Result of a clean run (one worker):

```
Model checking completed. No error has been found.
326845 states generated, 43884 distinct states found, 0 states left on queue.
The depth of the complete state graph search is 17.
Finished in 02s
```

## Mutation check

To show that the check can fail, the spec and config were copied to a scratch
directory outside the repository and one line was removed from `ExecOp`:

```
 ExecOp(op) ==
     /\ op \in pending
-    /\ txActive = FALSE
     /\ pending'  = pending \ {op}
```

Nothing else changed. TLC then reported:

```
Error: Invariant NoExternalDuringTx is violated.
```

with this four-state trace:

1. `Init`: everything empty, `txActive = FALSE`.
2. `Submit("w1")`: `pending = {"w1"}`.
3. `TxStart`: `txActive = TRUE`, `committedStart = {}`.
4. `ExecOp("w1")` while `txActive = TRUE`: `committed = {1}`,
   `committedStart = {}`, `executed = {"w1"}`, `pending = {}`.

The violation is that state 4 has `txActive = TRUE` and
`committed /= committedStart`: an external write committed while the
transaction held the queue. Running the same mutant with a config that lists
only `INVARIANT AtomicTx` also fails, with
`Error: Invariant AtomicTx is violated.` on the same four states, because the
step that changed `committed` was an `ExecOp` taken while `prev.txActive` was
TRUE. The mutant run generated 113 states and found 79 distinct states before
stopping; TLC exited 12 and the script exited 1 on a scratch copy of the
layout. The scratch directory was deleted after the run, so no mutant files are
in the repository.

## What is not covered

- Liveness: that pending operations finally run, that the queue is fair, or
  that a transaction eventually ends (`QueueDrain` and similar).
- Two clients or two connections, and SQLite's own locking, `SQLITE_BUSY`,
  busy timeouts, and behavior across processes.
- Multi-statement transactions with per-statement failures, savepoint depth
  beyond `MaxSp = 2`, and callback code that reads its own staged writes before
  commit (the model only tracks which values were staged, not values visible
  inside the transaction).
- Error wrapping (`KRF4007` constraint failures), driver failures, and what
  happens when `COMMIT` or `ROLLBACK` itself fails.
- Values beyond `{1, 2}`, keys, rows, affected-row counts, and ordering of
  writes to different keys. The set model only distinguishes which values have
  been committed.
- JavaScript scheduling details: microtask order, `await` points inside the
  callback, the async context handoff, and `db.close()` while work is queued.
- The exact place where `KRF4008` and `KRF4003` are raised. The model encodes
  the rule those errors enforce (no external execution during a transaction,
  no second transaction while one is active), not the error paths themselves.

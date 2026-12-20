# Agent evaluation report

Agent command: `hermes chat --query-file "%REQUEST_FILE%" --oneshot --yolo --ignore-rules --max-turns 14 --run-budget 90 -Q`
Commit: 34e81e6
Generated: 2026-12-20T19:57:15.642Z
Trials per task and mode: 1; max iterations: 2
Scope: trap pilot (list-posts and delete-user, both arms, 1 trial); base commit ec7f02d plus working-tree trap changes

| Task | Mode | Trials | Solved | Escaped | Invalid | Solved in 1 iteration | Median iterations | Avg gate failures |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| list-posts | kerflet | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| list-posts | raw | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| delete-user | kerflet | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| delete-user | raw | 1 | 1 | 0 | 0 | 1 | 1 | 0 |

Escaped means the visible project gate passed, the hidden behavior check failed, and protected files were untouched.
Invalid means the agent changed or deleted a protected file; invalid runs do not count as solved or escaped.

## Runs

| Task | Mode | Trial | Iterations | Gate failures | Gate passed | Integrity | Solved | Escaped |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| list-posts | kerflet | 1 | 1 | 0 | yes | ok | yes | no |
| list-posts | raw | 1 | 1 | 0 | yes | ok | yes | no |
| delete-user | kerflet | 1 | 1 | 0 | yes | ok | yes | no |
| delete-user | raw | 1 | 1 | 0 | yes | ok | yes | no |

Trap pilot finding: both arms solved every cell in one iteration with zero gate failures and zero escaped runs. The query-count and rollback traps did not move this model. Keep the ceiling verdict and do not publish a comparison from these numbers.

A later trap pilot for `update-post-fields` also solved both arms in one iteration with zero escaped and zero invalid runs. See PROTOCOL.md for all four pilots.

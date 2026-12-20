# Agent evaluation report

Agent command: `hermes chat --query-file "%REQUEST_FILE%" --oneshot --yolo --ignore-rules --max-turns 14 --run-budget 90 -Q`
Commit: ec7f02d
Generated: 2026-12-20T18:59:18.099Z
Scope: pilot subset (3 new tasks, 1 trial per arm); base commit ec7f02d plus working-tree harness changes
Trials per task and mode: 1; max iterations: 2

| Task | Mode | Trials | Solved | Escaped | Invalid | Solved in 1 iteration | Median iterations | Avg gate failures |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| publish-by-author | kerflet | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| publish-by-author | raw | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| posts-in-range | kerflet | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| posts-in-range | raw | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| post-subtitle | kerflet | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| post-subtitle | raw | 1 | 1 | 0 | 0 | 1 | 1 | 0 |

Escaped means the visible project gate passed, the hidden behavior check failed, and protected files were untouched.
Invalid means the agent changed or deleted a protected file; invalid runs do not count as solved or escaped.

## Runs

| Task | Mode | Trial | Iterations | Gate failures | Gate passed | Integrity | Solved | Escaped |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| publish-by-author | kerflet | 1 | 1 | 0 | yes | ok | yes | no |
| publish-by-author | raw | 1 | 1 | 0 | yes | ok | yes | no |
| posts-in-range | kerflet | 1 | 1 | 0 | yes | ok | yes | no |
| posts-in-range | raw | 1 | 1 | 0 | yes | ok | yes | no |
| post-subtitle | kerflet | 1 | 1 | 0 | yes | ok | yes | no |
| post-subtitle | raw | 1 | 1 | 0 | yes | ok | yes | no |

Pilot finding: both arms solved every cell in one iteration with zero gate failures and zero escaped runs. The task set still has a ceiling for this model. Do not read this pilot as a comparative result; the full 9-task, 3-trial run needs harder traps first.

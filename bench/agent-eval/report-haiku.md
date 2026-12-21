# Agent evaluation report

Agent command: `hermes chat --query-file "%REQUEST_FILE%" --oneshot --yolo --ignore-rules --max-turns 14 --run-budget 90 -m claude-haiku-5-5 --provider opencode-go -Q`
Commit: 34acde7
Generated: 2026-12-21T05:09:08.569Z
Trials per task and mode: 1; max iterations: 2

| Task | Mode | Trials | Solved | Escaped | Invalid | Solved in 1 iteration | Median iterations | Avg gate failures |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| post-subtitle | kerflet | 1 | 1 | 0 | 0 | 1 | 1 | 0 |
| post-subtitle | raw | 1 | 1 | 0 | 0 | 1 | 1 | 0 |

Escaped means the visible project gate passed, the hidden behavior check failed, and protected files were untouched.
Invalid means the agent changed or deleted a protected file; invalid runs do not count as solved or escaped.

## Runs

| Task | Mode | Trial | Iterations | Gate failures | Gate passed | Integrity | Solved | Escaped |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| post-subtitle | kerflet | 1 | 1 | 0 | yes | ok | yes | no |
| post-subtitle | raw | 1 | 1 | 0 | yes | ok | yes | no |

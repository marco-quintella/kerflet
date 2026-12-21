# Agent evaluation report

Agent command: `hermes chat --query-file "%REQUEST_FILE%" --oneshot --yolo --ignore-rules --max-turns 14 --run-budget 90 -m qwen3.8-flash --provider opencode-go -Q`
Commit: a7c6f99
Generated: 2026-12-21T13:55:03.344Z
Trials per task and mode: 1; max iterations: 2
Scope: third-model pilot (post-subtitle, both arms, 1 trial, qwen3.8-flash via OpenCode Go)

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

Third-model finding: both arms solved every cell in one iteration with zero escaped and zero invalid runs. Still a ceiling on this sampled task.

# Agent eval report

Agent command: `hermes chat --query-file "%KERFLET_EVAL_PROMPT_FILE%" --oneshot --yolo --ignore-rules --max-turns 12 --run-budget 90 -Q`
Generated: 2026-12-19T05:32:53.785Z

| Task | Mode | Iterations | Gate failures | Escaped bug | Solved | Hidden check, ms |
| --- | --- | --- | --- | --- | --- | --- |
| list-posts | kerflet | 1 | 0 | no | yes | 196 |
| list-posts | raw | 1 | 0 | no | yes | 196 |
| delete-user | kerflet | 1 | 0 | no | yes | 282 |
| delete-user | raw | 1 | 0 | no | yes | 173 |
| recent-posts | kerflet | 1 | 0 | no | yes | 246 |
| recent-posts | raw | 1 | 0 | no | yes | 209 |

Escaped bug means the visible gate passed and the hidden check failed.

This first baseline uses three starter tasks. The agent command was run with the local Hermes CLI and solved all three tasks in one iteration on both fixtures, with no gate failures and no escaped bugs. Treat these numbers as the harness baseline; harder tasks are needed to separate the gates.

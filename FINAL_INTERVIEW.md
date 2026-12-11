# Final Parrot interview (Saturday)

## Five decision records (from Best `traces/`)

For each drawn line, answer:

1. **Which model** ran (exact id)?  
2. **Why** (engine advice + policy rule ids: floor / step_up / no_switch / stay)?  
3. **Stay vs switch $** — what did the estimate say; did switching pay on that call?

Practice on real JSONL after Best runs. Until then, know the fields: `engineOutput`, `policyRuleIds`, `estimates.stayUsd`, `estimates.switchUsd`, `usage`.

## Context integrity (they will ask)

| Event | What happens |
|---|---|
| **Model switch** | Old prompt cache useless; Pi may drop other model’s thinking blocks |
| **Compaction** | Context rewritten → treat as **cache reset** (`cacheResetReason=compaction`). **Not** a model switch. |

Do **not** mix these (interim cost you interview points).

## Memo line

Lead with recommendation: keep / ship / `/route off` based on RESULTS (Best vs A pass rate and $/passed).

## Ownership (5%)

Have one finding with evidence ready (e.g. free-tier proxy $ vs $0 billed; OpenRouter free limits; `setModel` timing).

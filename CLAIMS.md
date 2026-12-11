# Claims

| Claim | Confidence | Evidence |
|-------|------------|----------|
| Policy is separate from engines; floors apply after suggestion | **high** | `src/policy/apply.ts`, `src/engines/*`, `POLICY.md`, `apply.test.ts` |
| Two engines exist; `rules` uses no LLM | **high** | `src/engines/rules.ts`, `src/engines/jev.ts`, `/route engine` |
| Stay/switch estimates use prefix, cache warmth, and prices | **high** | `src/cost/estimate.ts`, `estimate.test.ts`, `traces/decisions.jsonl` `estimates` |
| Sensitive paths cannot be undercut by engine advice | **high** | `src/policy/apply.test.ts` |
| Compaction is treated as a cache reset | **high** | `index.ts` → `markCompaction` / `cacheResetReason=compaction`; `estimate.test.ts` |
| Sub-task routing uses a written SPEC + cold cache | **medium** | `src/subtask.ts`, DESIGN.md; full child spawn not required for SPEC path |
| `setModel` takes effect on the next LLM call in Pi 0.85.1 | **low** | Decision records target models; HTTP trajectory proof still open (`KNOWN_GAPS`) |
| Free-tier pool answers smoke prompts | **medium** | Container smokes Dec 8; keys must be present in env |
| Harbor `pi` adapter runs SWE-rebench | **high** | `jobs/2026-12-09__08-19-28` completed, reward 0, no exceptions |
| Best beats A on $/pass without large pass-rate loss on held-out | **unverified** | Needs `HELDOUT.md` + A/B/Best `runs/` |
| Plugin loaded inside Harbor Best trials | **unverified** | Harbor Pi has no native package kwarg; install path in `scripts/harbor-with-plugin.md` |

Do not raise confidence without files.

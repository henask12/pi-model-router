# Contributions (original work)

Repository: https://github.com/henask12/pi-model-router  

## What I built (Henok / this repo)

| Area | Files | Notes |
|---|---|---|
| Pi extension entry | `index.ts` | `/route`, receipts, kill-switch, compaction → cold cache, path hints for floors |
| Policy (readable + machine) | `POLICY.md`, `policy/policy.v1.json` | Floors, step-up/down, no-switch; engine cannot undercut floors |
| Switch economics | `src/cost/estimate.ts`, `policy/prices.v1.json` | Stay vs switch before change; log estimates + actual usage |
| Engines | `src/engines/rules.ts`, `src/engines/jev.ts` | Rules = no LLM; Jev = hosted with rules fallback; shared `suggest` interface |
| Policy apply | `src/policy/apply.ts` | Floors after advice; warm no-switch vs step-up |
| Sub-task routing | `src/subtask.ts` | Written SPEC for fresh context; cold cache |
| Signals | `src/signals.ts` | Failed commands/tests, same-region edits, progress |
| Traces | `traces/decisions.jsonl` | JSONL decisions for Best / local runs |
| Eval docs | `DESIGN.md`, `RESULTS.md`, `PREDICTIONS.md`, `FAILURES.md`, `CLAIMS.md`, `KNOWN_GAPS.md`, `MEMO.md` | Final submission artifacts |
| Harbor runners | `scripts/harbor-run.ps1`, `scripts/harbor-run.sh` | A / B / Best |
| Interim world | `interim/` | Copperline Sim Hours scenarios (admitted; scored 76%) |

## Not mine (credited)

- **pi-jev-router** (MIT) — idea of a hosted chooser; we do **not** pin once-per-session  
- **Pi subagent example** — pattern for fresh-context sub-tasks  
- **Pi / Harbor** — host agent and eval harness  

## How to verify locally

```bash
node --test src/cost/estimate.test.ts src/policy/apply.test.ts src/engines/rules.test.ts
docker exec routingai-pi pi install /workspace
```

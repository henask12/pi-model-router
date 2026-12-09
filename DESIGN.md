# DESIGN — Routed Harness (≤2 pages)

## Engines and interface

Both engines implement:

```ts
suggest(input) → { model, effort, confidence, reasons, engine }
```

| Engine | LLM? | Behavior |
|--------|------|----------|
| `rules` | No | Features + light text heuristics → tier/effort |
| `jev` | Yes (hosted) | Gateway chooser; on failure → rules advice |

`policy/apply.ts` runs **after** `suggest`. Floors, ceilings, step-up/down, and no-switch live only there. Engines swap via config / `/route engine` without editing `POLICY.md`.

## Routing levels

1. **In-session (call):** On `before_agent_start`, decide model/effort for the next LLM call. Context = Pi’s normal system prompt + tools + history. We do **not** rewrite the request body (avoids accidental cache breaks).  
2. **Sub-task:** `/route subtask-spec …` builds a written SPEC (`src/subtask.ts`) for a fresh child context. Child does **not** get parent history. Spec includes goal, paths, compressed parent signals, success criteria. Cache treated as **cold** (`subtask_start`).

## Switch-cost model

Before a model change, estimate next-call $:

- **Stay (warm):** `prefix × cacheRead` + assumed output  
- **Stay (cold):** prefix at input (+ write premium when priced)  
- **Switch:** new model cannot read old cache → `prefix × cacheWrite` (+ output)  

Inputs: prefix size (`getContextUsage` when available), time since last call vs provider TTL in `policy/prices.v1.json`, and `cacheResetReason` (`compaction` | `idle` | `model_switch` | `subtask_start`).  
Logged in every JSONL decision; after the call we append provider `cacheRead` / `cacheWrite` / input / output for calibration.

## What a switch loses

- Prior model **thinking blocks** are dropped by Pi after a model change.  
- Tool/reasoning wire formats differ by provider — prefer same-provider effort changes when warm.  
- Warm prompt cache for the old model is unusable on the new model.

## Compaction

`session_compact` → `cacheResetReason = compaction`. Estimator treats cache as cold. That is the cheap moment to change model if policy agrees.

## Does `setModel` apply on the next LLM call?

**Hypothesis (to confirm on your pin):** `pi.setModel` + `pi.setThinkingLevel` in `before_agent_start` take effect for the upcoming provider request in Pi ≥0.85.

**How we test (record results in CLAIMS.md):**

1. Install this extension into the pinned Pi version.  
2. Start a session on T0; send a trivial prompt; note `ctx.model`.  
3. Force a step-up (or `/route` path that selects T1); send another prompt.  
4. Confirm the second provider request’s model id in UI / logs / trace matches the decision record.  
5. Paste evidence path into `CLAIMS.md`.

## Free-tier pool (v1.1.0)

Baselines A/B and tiers use Google / Groq / OpenRouter free models (see `POLICY.md`).  
`prices.v1.json` stores **list-price proxies** so stay/switch estimates remain meaningful while billed $ is often $0. RESULTS must report both.

## Harbor

Run Pi through Harbor’s `pi` adapter (`scripts/harbor-run.ps1`). Set `ROUTED_HARNESS_TRACE_DIR` / `ROUTED_HARNESS_TASK_ID` so traces land under `traces/`. Show plugin load via session notify + `routed-harness-decision` custom entries in the trajectory.

## Non-goals (Week 1)

Harness routing (picking Claude Code vs Pi). Gateway-only routers. Training a large classifier.

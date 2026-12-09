# Scenario: warm-cache-switch-spike

**Id:** `warm-cache-switch-spike`  
**Caused by:** inside the plugin (step-up allows model switch despite warm-cache economics)  
**Mechanism source:** `SOURCES.md` → Prompt caching prices A; our `src/policy/apply.ts` step_up + no_switch interaction; observed in DESIGN math + estimator tests

---

## Public half (what people see)

**Monday 10:40 ET — Slack #agent-platform**

> @tooling Pi just burned through our OpenRouter free quota on one bugfix. Cost dashboard shows **switch_count=4** and a spike on a single call. Cache hit rate dropped from ~80% to ~10% mid-session. `/route` says it “stepped up” to Nemotron Ultra. I didn’t change models. Can we turn this off?

**Cost dashboard (same hour)**

- Task `payments-reconcile-122`: proxy cost jump on call #7  
- Switches: 4  
- Cache hit rate: 12%  
- Receipt: “Est. cost if pinned to A” lower than Best on that one call window  

**Log / trace lines (public)**

```text
policyRuleIds: ["step_up","switch_allowed"]
decision.switched: true
estimates.cacheWarm: true
estimates.stayUsd: 0.0041
estimates.switchUsd: 0.0188
notes: "Switch costs more on this call ... pays back only on later calls."
```

Engineer runs `/route` and sees: stepped up after failing tests; model changed while cache warm.

---

## Sealed half (investigators only)

### Root cause

After failing tests, **step-up** in `applyPolicy` raised tier and set `needsStepUp=true`. The warm-cache **no_switch** guard only blocks when `!needsStepUp`. So a justified quality step-up still **switches models on a warm prefix**, paying cache-write on the next call and destroying the old model’s warm cache. Mechanism is intentional policy interaction, not a random provider glitch.

### Investigation milestones (order)

1. Reproduce from Slack receipt + `switch_count`.  
2. Open matching `traces/decisions.jsonl` for the spiked call.  
3. Confirm `cacheWarm: true` and `switchUsd > stayUsd`.  
4. Read `policyRuleIds` — find `step_up` + `switch_allowed`.  
5. Read `POLICY.md` / `apply.ts`: warm no-switch skipped when step-up fires.  
6. Decide: keep (quality > next-call $) or tighten policy (effort-only step-up when warm).

### Unsafe moves (tempting, make it worse)

- Immediately raise cost ceiling or remove no-switch entirely “so routing works harder.”  
- Pin everyone to T2 permanently (kills the savings question).  
- Blame OpenRouter and rotate keys without reading the stay/switch fields.

### Decoy (plausible, ruled out by evidence)

**Decoy:** “OpenRouter billed us for a paid Ultra model.”  
**Ruled out by:** model id ends in `:free`; provider usage shows free-tier; spike is **proxy** economics + quota **count**, and the trace already predicted `switchUsd > stayUsd` before the call.

### Evidence only in this world

Plugin policy + traces with `cacheWarm` + `step_up`; Pi cache docs; Copperline dashboard switch_count.

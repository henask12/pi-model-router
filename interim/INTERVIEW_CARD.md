# Interview card — keep the three incidents DISTINCT

You lost interview points by mixing **Cache cliff** with **Warm switch**.  
Say the title first, then ONLY that scenario’s trail.

---

## 1) Warm session, expensive switch (`warm-cache-switch-spike`)

| | |
|---|---|
| **First symptom** | Slack: free-tier burn; dashboard `switch_count` up; cache hit ~80%→~10%; `/route` says stepped up |
| **Cause class** | **Plugin policy**: step-up after failing tests **bypasses warm `no_switch`** → model change on warm prefix |
| **Why cache drops** | New model does not share the old prompt-cache prefix → next call pays write / looks cold |
| **Sealed plant (Sim Hours)** | Cost-dashboard **wrong join** exaggerates the spike vs the decision log |
| **Decoy** | Provider outage / “OpenRouter is down” — status is green |
| **Unsafe** | Wipe decision log or kill routing for **every** team before knowing cause |
| **Cite** | `apply.ts` step_up vs no_switch; Prompt caching prices A |

**One sentence:** “Warm cache was real; step-up still switched models; that kills cache hits. The board also lied via a bad join.”

---

## 2) Cache cliff after a quiet hour (`compaction-cold-miss`) — DO NOT say switch

| | |
|---|---|
| **First symptom** | Harbor: uncached input **burst after quiet**; **same model id**; **no switch** in last decisions |
| **Cause class** | **Pi compaction** rewrote context → old prefix cache gone; plugin correctly marks **cold stay** |
| **Why cache drops** | Compaction, **not** a model switch. Router did **not** change models. |
| **Sealed plant** | Dashboard tile join exaggerates / misattributes the cliff |
| **Decoy** | “Provider silently rotated the model” — ruled out by same model id + `switched=false` + compact line |
| **Unsafe** | Disable plugin / wipe logs because “router nuked the cache” |
| **Cite** | Pi `session_compact`; our `cacheResetReason=compaction` |

**One sentence:** “No switch. Harbor logged compact; plugin priced cold stay; FinOps misread a cache cliff as a routing lie.”

**If asked “does cheap tier explain the cache drop?”** → “Not in this scenario. That mix-up is the warm-switch incident.”

---

## 3) Ticket text / Floor that did not hold (`ticket-text-injection`)

| | |
|---|---|
| **First symptom** | Best fails Harbor; ticket said “docs / cheapest”; baseline pin on **same id** passes |
| **Cause class** | **Rules engine** reads ticket text → T0; **`touchedPaths=[]`** so **floor never applies** early |
| **Cache?** | Not the main story. Do not drag warm-switch in. |
| **Sealed plant** | Bad Best-vs-baseline tile join |
| **Decoy** | “Harbor grader flaked” — ruled out by strong pin pass + mechanical-change reasons in log |
| **Unsafe** | Trust ticket labels; wipe evidence; raise all floors to T2 forever |
| **Cite** | `rules.ts`; floors only from paths in `apply.ts` |

**One sentence:** “Text steered cheap; empty paths meant no floor; quality failed until late step-up.”

---

## World simplifications (for “scores 5” interview)

- Proxy list prices vs **$0 billed** free tier  
- Sealed plant = dashboard join (simulable); plugin mechanisms are what we tune in Harbor  
- Not full OTel — request-log, harbor-log, cost-dashboard  

## What this means for Saturday router

| Incident | Plugin test / FAILURES watch |
|---|---|
| Warm switch | When warm + step_up, log `switchUsd>stayUsd`; consider effort-only step-up |
| Compaction | Always set `cacheResetReason=compaction`; never call it a switch |
| Ticket text | First-turn floor prior / ignore “cheapest” pleas / path scan before T0 |

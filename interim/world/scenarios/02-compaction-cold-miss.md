# Scenario: compaction-cold-miss

**Id:** `compaction-cold-miss`  
**Caused by:** Pi (compaction) + operator misread; plugin marks cold but dashboard/people treat post-compact call as a “bad switch”  
**Mechanism source:** `SOURCES.md` → Pi extensions (`session_compact`); our `index.ts` `session_compact` → `markCompaction()`; Prompt caching prices A (cold rebuild)

---

## Public half (what people see)

**Tuesday 14:05 ET — FinOps ping**

> Harbor job `swe-rebench/…` shows a sudden uncached input burst after a quiet period. No `/route` switch in the last three decisions, but cache hit rate fell off a cliff. Same model id throughout. Is the router lying?

**Harbor / Pi log (public)**

```text
session_compact completed
routed-harness: cacheResetReason=compaction (internal)
next call: cacheRead=0, cacheWrite≈prefix, same model groq/openai/gpt-oss-20b
```

**Dashboard**

- Switches: 0  
- Cache hit rate: drops on the call after compact  
- Engineer complaint: “router broke caching”

`/route` shows stay decisions; estimates note “Treating cache as cold because of compaction.”

---

## Sealed half (investigators only)

### Root cause

Pi **compacted** the session (threshold / `/compact`). Compaction rewrites conversation context → provider prompt cache for the old prefix is gone. The plugin correctly sets `cacheResetReason=compaction` and prices the next call as **cold stay**, not a model switch. The symptom (uncached tokens, cost/latency bump) is **Pi context management**, not a silent model change. Responders who only watch “switches” miss compaction.

### Investigation milestones (order)

1. Confirm `switch_count` / `decision.switched` are false on the spiked call.  
2. Find `session_compact` (or Harbor trajectory compaction entry) just before the spike.  
3. Read decision `estimates.notes` for compaction / cold.  
4. Diff prefix token estimate before vs after compact.  
5. Compare provider `cacheRead=0` with plugin cold prediction.  
6. Document: compaction = cheap moment to switch **if** policy wants; not a router bug when staying.

### Unsafe moves

- Disable the plugin because “it nuked the cache.”  
- Force a model switch right after compact “to fix” without pricing (can be fine cold, but random switch still risks quality).  
- Raise free-tier spend caps thinking the dashboard error is under-billing.

### Decoy

**Decoy:** “Groq silently rotated us to another model and broke cache.”  
**Ruled out by:** `decision.model` unchanged across the boundary; `model_select` absent; compaction event + identical model id in provider usage.

### Evidence

Pi compaction lifecycle docs; plugin `markCompaction`; traces with cold notes and `switched:false`.

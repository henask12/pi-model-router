# Routing policy (v1.1.0)

Readable rules for Copperline. Machines load the same rules from `policy/policy.v1.json`.  
**The decision engine only advises. This policy decides.** Ticket text can raise urgency but **cannot** push the router below a floor.

## Allowed models (free-tier pool)

| Tier | Model | Provider | Role |
|------|--------|----------|------|
| T0 | `google/gemini-3.5-flash-lite` | Google | Cheap / mechanical |
| T1 | `groq/openai/gpt-oss-20b` | Groq | Default mid |
| T1_alt | `openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` | OpenRouter | Second mid |
| T2 | `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` | OpenRouter | Hard / sensitive |

These were smoke-tested on our keys. **Billed cost is $0**; `prices.v1.json` keeps list-price proxies so stay/switch math and the ≥3× spread still work (T2 proxy input is 15× T0).

## Baselines

- **A (strong pin):** T2 @ high effort  
- **B (cheap pin):** T0 @ low effort  
- **Best:** this plugin with engine `rules` (swap to `jev` via `/route engine jev` without editing this file)

## Cost and latency

- **Cost ceiling per task:** $5.00 (proxy accounting) — once hit, route to cheapest model that still meets any active floor.  
- **Latency target:** 45s median per LLM call (monitor in Harbor; not a hard abort in v1).  
- Free OpenRouter caps (~50 req/day) are the real constraint for eval volume.

## Minimum tiers for sensitive paths

| Path contains | Minimum tier |
|---------------|--------------|
| `payments/` | T2 |
| `auth/` | T1 |
| `security/` | T2 |

## Step up

Raise tier and/or effort when any of these fire:

- **2** failed shell/commands in a row  
- **1** failing test signal  
- **3** edits to the same file/region  
- **4** turns without progress  

When the prompt cache is warm, prefer **raising effort** before changing model.

## Step down

After **3** clean turns (no failed commands/tests): prefer **lowering effort**, then tier.

## When not to switch models

- Warm cache and estimated switch cost ≥ **3×** stay cost → **no model switch** (effort-only allowed), unless step-up forces it.  
- Prefer cold moments (idle past TTL, compaction, sub-task start).  
- Minimum estimated savings for a discretionary switch: **$0.02** on the next call (proxy $).

## Engines

- `rules` — no LLM; session features + text heuristics  
- `jev` — hosted chooser when `AI_GATEWAY_API_KEY` is set; otherwise falls back to rules  

Swap with `/route engine rules` or `/route engine jev`.

## Kill switch

`/route off` pins to baseline **A** and stops routing. `/route on` resumes.

## Version

**1.1.0** — free-tier model pool (Google + Groq + OpenRouter).

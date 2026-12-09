# World — Copperline agent platform (as operators see it)

Copperline Payments (Toronto), ~220 engineers. Internal tooling standardised on **Pi** in Docker sandboxes. Model routing is optional via the **Routed Harness** plugin (`pi-routed-harness`).

## People and ownership

| Part | Owner |
|------|--------|
| Pi sandboxes + Harbor runners | Tooling (platform) |
| Routed Harness plugin, `POLICY.md`, engines | Tooling (you) |
| Model keys (Groq, OpenRouter, Gemini free tiers) | Tooling secrets vault; engineers do not paste keys into tickets |
| Cost dashboard (proxy $ + billed $0 free-tier) | FinOps + Tooling |
| CI / Harbor SWE-rebench jobs | Tooling |
| Traces `traces/decisions.jsonl`, receipts `runs/*.receipt.txt` | Tooling; engineers can `/route` |

## What runs in a session

1. Engineer starts Pi in container `routingai-pi` (or Harbor `pi` adapter).  
2. Plugin loads from package `/workspace`; notify: `Routed Harness on (engine=rules, policy v1.1.0)`.  
3. Before each agent start, **rules** (or **jev**) suggests model+effort; **policy** applies floors, step-up/down, no-switch.  
4. Stay vs switch $ estimated from prefix tokens, cache warm/cold, `policy/prices.v1.json` (list-price **proxies**; billed often $0 on free tier).  
5. Decision appended to `traces/decisions.jsonl`; `/route` explains; end receipt compares to pinned baseline A (estimate).  
6. `/route off` pins to baseline A (T2 Nemotron Ultra free) and stops routing.

## Model pool (free-tier, v1.1.0)

| Tier | Model | Role |
|------|--------|------|
| T0 / B | `google/gemini-3.5-flash-lite` | Cheap pin |
| T1 | `groq/openai/gpt-oss-20b` | Default mid |
| T1_alt | `openrouter/...nemotron-3-nano...:free` | Alt mid |
| T2 / A | `openrouter/...nemotron-3-ultra...:free` | Strong pin |

Providers: **Google**, **Groq**, **OpenRouter**. OpenRouter free ≈ 50 req/day — FinOps dashboard lights up on 429s.

## Observability surfaces a responder uses

- Engineer Slack: “Pi got expensive / stuck on wrong model”  
- Cost dashboard: $/task (proxy), cache hit rate, switch count  
- Pi UI notify + `/route` text  
- `traces/decisions.jsonl` (engine I/O, rule ids, stay/switch estimates, actual usage)  
- Harbor trial logs (plugin load, model ids)  
- Provider consoles (OpenRouter rate limits, Gemini quota)

## Cache behaviour (known)

- Warm prefix: stay ≈ cache-read proxy; switch rebuilds cache (write proxy) — can make **next** call dearer.  
- Pi **compaction** → plugin sets `cacheResetReason=compaction` (cold).  
- Sub-task SPEC → cold.  
- Idle past provider TTL → cold.

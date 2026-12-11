# Memo — to Copperline VP of Engineering

**Recommendation:** Keep Routed Harness **behind `/route off` in production** until held-out A/B/Best RESULTS are filled. Ship the readable policy and kill-switch now; do **not** claim bill savings from free-tier smoke alone.

## What routing saved and cost

Held-out RESULTS are **not ready** (official task list not in `HELDOUT.md`).  
One Harbor smoke (`BerriAI__litellm-14715`) on a mid pin scored **reward 0** at ~$0.0007 provider cost — that proves the Pi+Harbor path, not that Best beats A.

Proxy stay/switch math is implemented and unit-tested; billed free-tier $ is often **$0**, so any $ story must say **proxy vs paid**.

## What an engineer sees

- `/route` — last decisions in plain words  
- End-of-task receipt — model mix, cost, cache hit rate, estimated cost if pinned to A  
- JSONL under `traces/` — engine I/O, policy rules, stay/switch estimates, usage  

## How to turn it off

```
/route off
```

Pins Pi to configuration A’s model and stops automatic switching.

## What we already learned (interim)

Failure modes we will watch on Best: warm step-up switches, compaction cold resets, ticket-text steering to T0 when paths are empty. Interim Sim Hours scored **76%**; interview mix-up taught us to keep those mechanisms distinct.

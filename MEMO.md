# Memo — to Copperline VP of Engineering

**Recommendation:** _Pending held-out RESULTS. Default stance until data: keep routing behind `/route off` in production; use Best only on tuning evidence._

## What routing saved and cost

_Fill after A / B / Best on `HELDOUT.md`: pass rates, $/passed task, cache hit rate, switches. Say plainly if Best lost to A on quality._

## What an engineer sees

- `/route` — last decisions in plain words  
- End-of-task receipt — model mix, cost, cache hit rate, estimated cost if pinned to A  
- JSONL traces under `traces/` for every decision  

## How to turn it off

```
/route off
```

Pins Pi to configuration A’s model and stops automatic switching.

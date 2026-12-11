# TRP2 Week 1 Final — Saturday 20:00 UTC (70%)

Interim (Sim Hours) is **done** at 76%. This file is only the **Routed Harness final**.

## Blocker right now

`HELDOUT.md` is still a placeholder. The program team’s Friday list must be pasted **unchanged**.  
Without it, RESULTS / runs / traces cannot be finished.

**You:** paste the held-out task ids into chat or replace `HELDOUT.md`.

## What graders read

| Artifact | Status |
|---|---|
| Plugin + POLICY + DESIGN + README | Mostly done |
| PREDICTIONS.md | Done — must stay committed **before** first held-out run |
| HELDOUT.md | **Waiting for official list** |
| runs/ A,B,Best | Empty |
| traces/ Best | Empty |
| RESULTS.md | Empty table |
| FAILURES.md | Empty |
| CLAIMS / KNOWN_GAPS / MEMO | Partial — refresh after runs |

## Configs (free pool)

| Config | Meaning |
|---|---|
| **A** | Pin `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` |
| **B** | Pin `google/gemini-3.5-flash-lite` |
| **Best** | Plugin on, start `groq/openai/gpt-oss-20b` |

## Interview (final)

Parrot draws **5 Best decision records** — for each: which model, why, stay vs switch $ estimate.  
Also: compaction = cache reset; warm step-up ≠ compaction (lesson from interim 1/5).

## Commands (once HELDOUT exists)

```powershell
.\scripts\harbor-run.ps1 -Config A
.\scripts\harbor-run.ps1 -Config B
.\scripts\harbor-run.ps1 -Config Best   # needs plugin in Harbor Pi image
```

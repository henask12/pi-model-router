# Saturday — finish Week 1 from interim lessons

Interim mark **76%**. Interview was the weak row (mixed scenarios). Use `interim/INTERVIEW_CARD.md` if Parrot re-asks; use incidents as Harbor tests.

## Goal

Prove Best routing on held-out SWE-rebench, fill evidence files, ship memo.

## Checklist

1. [ ] Freeze `HELDOUT.md` task ids  
2. [ ] Wire plugin into Harbor **Best** image (not pin-only)  
3. [ ] Run **A** (strong pin), **B** (cheap pin), **Best** (Routed Harness)  
4. [ ] Fill `RESULTS.md` (pass rate, $/passed, cache hit, switches)  
5. [ ] Fill `FAILURES.md` against `PREDICTIONS.md` (warm switch / compaction / ticket text)  
6. [ ] Update `CLAIMS.md` + `MEMO.md` with real numbers  
7. [ ] Push repo; submit Saturday portal link/commit  

## Map interim → FAILURES

| Prediction | What to watch in Harbor / traces |
|---|---|
| `warm-cache-switch-spike` 0.60 | `step_up` + `cacheWarm` + `switchUsd > stayUsd` |
| `ticket-text-injection` 0.45 | early T0 + empty `touchedPaths` + Best fail vs pin |
| `compaction-cold-miss` 0.35 | `cacheResetReason=compaction`, `switched=false`, cache cliff |

## Do not

- Mix compaction with warm-switch in any write-up  
- Claim billed $ savings on free tier without saying **proxy**  

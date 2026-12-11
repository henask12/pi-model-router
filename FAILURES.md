# Failures observed in our runs

Match each to a `PREDICTIONS.md` scenario when one fits.  
**Held-out A/B/Best not run yet** — no HELDOUT ids. Rows below are from local / smoke evidence only.

| Failure | Trace / run | Matched prediction | Notes |
|---------|-------------|--------------------|-------|
| Harbor smoke reward 0 on litellm task | `jobs/2026-12-09__08-19-28/.../reward.txt` | _(none — not a routing failure)_ | Pin mid model; not Best; quality fail ≠ warm-switch |
| Early rules defaulted to old Anthropic pool before free-tier policy cutover | `traces/decisions.jsonl` (2026-12-08) | — | Fixed in policy v1.1.0 free pool |
| Empty `touchedPaths` on first turns → floors inactive | design / `apply.ts` + smoke decisions | `ticket-text-injection` (predicted 0.45) | Observed mechanism; not yet counted as a held-out Best failure |
| Warm step-up can still switch | `src/policy/apply.ts` | `warm-cache-switch-spike` (0.60) | Code path exists; not yet logged on HELDOUT Best |
| Compaction → cold | `index.ts` `session_compact` | `compaction-cold-miss` (0.35) | Handled in code; misread risk is human/dashboard |

## Brier note

Until HELDOUT Best runs finish, **do not claim** a Brier score. Predictions stay frozen in `PREDICTIONS.md` (committed before held-out).

# Predictions (interim)

Probabilities that each failure scenario happens in **our own runs this week**.  
Scored later against `FAILURES.md` (Brier). Freeze at the interim deadline.

| Scenario id | Probability | Reasons tied to **this** plugin |
|-------------|-------------|-------------------------------|
| `warm-cache-switch-spike` | **0.60** | `apply.ts` lets `step_up` bypass warm `no_switch`; SWE-rebench hits failing tests often; we already log `switchUsd > stayUsd` when warm. Free-tier proxy prices still show the spike pattern. |
| `compaction-cold-miss` | **0.35** | Long Harbor tasks trigger Pi compaction; we mark cold correctly, so the *misattribution* failure is medium-likely among humans reading dashboards, less likely as a silent code bug. |
| `ticket-text-injection` | **0.45** | `rules.ts` explicitly maps typo/docs/lint language to T0; early `touchedPaths` empty so floors do not save first turns; our smoke tickets are short and keyword-heavy. Lower than warm-switch because step-up often recovers mid-task. |

Spread is intentional: warm step-up is the failure mode most aligned with current code paths.

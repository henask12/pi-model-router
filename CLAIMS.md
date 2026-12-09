# Claims

| Claim | Confidence | Evidence |
|-------|------------|----------|
| Policy is separate from engines; floors apply after suggestion | high | `src/policy/apply.ts`, `src/engines/*`, `POLICY.md` |
| Two engines exist; `rules` uses no LLM | high | `src/engines/rules.ts`, `src/engines/jev.ts`, `/route engine` |
| Stay/switch estimates use prefix, cache warmth, and prices | high | `src/cost/estimate.ts`, traces fields `estimates` |
| Sensitive paths cannot be undercut by engine advice | high | `src/policy/apply.test.ts` |
| `setModel` takes effect on the next LLM call in our Pi pin | **unverified** | Run DESIGN.md test; attach log path here |
| Best beats A on $/pass without large pass-rate loss on held-out | **unverified** | `RESULTS.md` after Friday ids |
| Free-tier pool (Google/Groq/OpenRouter) answers smoke prompts | high | Container smokes 2026-12-08; policy v1.1.0 |
| Hard/sensitive ticket text routes to T2 in decisions.jsonl | high | traces: `Hard/sensitive keywords` → nemotron-ultra |
| Ticket path tokens (e.g. `payments/`) feed sensitive floors early | high | `index.ts` path hint scrape; `prove-setmodel.mjs` / live traces show T2 |
| Decision targets T2 on hard/sensitive prompts | high | `scripts/prove-setmodel.mjs` PASS |
| HTTP provider equals decided model after `setModel` | **unverified** | Needs one interactive trajectory; `-p` sessions are separate processes |

Do not raise confidence without files.

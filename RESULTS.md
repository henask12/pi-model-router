# Results (held-out only)

**Status: incomplete — official `HELDOUT.md` task list not received / not committed yet.**  
Fabricating A/B/Best numbers would disqualify the submission. This table stays empty until Harbor runs exist under `runs/` for every held-out id.

| Config | Passed / N | $/passed (cached in / uncached in / out) | Cache hit rate | Median latency / call | Wall time / task | Switches |
|--------|------------|--------------------------------------------|----------------|------------------------|------------------|----------|
| A | — / — | — | — | — | — | 0 |
| B | — / — | — | — | — | — | 0 |
| Best | — / — | — | — | — | — | — |

## Non–held-out smoke (not scored in this table)

Harbor job `jobs/2026-12-09__08-19-28` · task `BerriAI__litellm-14715__sBoY4wW` · agent `pi` · model `openai/gpt-oss-20b` (Groq path):

- Reward: **0.0** (`verifier/reward.txt`)  
- Tokens: 1632 in / 1277 out / 0 cache (`result.json`)  
- Cost: ~**$0.00074** (provider accounting)  
- Plugin Best install in Harbor trial image: **not proven** on this smoke (pinned mid model only)

## Accounting notes

- Free-tier **billed $** is often **$0**; stay/switch math and any $/passed in future rows use `policy/prices.v1.json` **proxies** unless a paid key was used.  
- Every future cell must cite `runs/<config>/<id>/` and, for Best, `traces/`.

## How figures will be computed (once HELDOUT exists)

1. Pass = verifier reward 1.0 on that id.  
2. $/passed = sum(provider cost or proxy) / max(passed, 1), split cached/uncached/output from usage.  
3. Cache hit rate = cacheRead / (cacheRead + uncached input) over Best calls.  
4. Switches = count of `decision.switched=true` in Best JSONL for that task.

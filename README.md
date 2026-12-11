# pi-routed-harness

Cache-aware **model router** for the [Pi](https://docs.pi.dev) coding agent: separate readable policy, two swappable engines (one with **no LLM**), priced switches, JSONL traces, `/route` explanations, receipts, and a kill switch.

Built for TRP2 Week 1 — *The Routed Harness*. Prove savings and accuracy cost on held-out SWE-rebench via Harbor.

## Pins

| Piece | Version |
|-------|---------|
| Pi (`@earendil-works/pi-coding-agent`) | **0.85.1** (in `Dockerfile.pi`) |
| Harbor | **0.28.0** (`pip install --user harbor`) |
| Agent adapter | `pi` |
| Throwaway sandbox | Docker container `routingai-pi` |

## Free-tier model pool (policy v1.1.0)

| Config / tier | Model |
|---------------|--------|
| **B** / T0 | `google/gemini-3.5-flash-lite` |
| T1 (Best default mid) | `groq/openai/gpt-oss-20b` |
| T1_alt | `openrouter/nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free` |
| **A** / T2 | `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` |

Billed cost on these keys is **$0**; `policy/prices.v1.json` keeps list-price proxies for stay/switch math. OpenRouter free ≈ **50 req/day**.

## Install into Pi (container)

```bash
docker exec -it routingai-pi bash
cd /workspace
pi install /workspace
# settings already include defaultProvider/defaultModel for Groq mid
pi --version   # 0.85.1
```

Or from host:

```powershell
.\scripts\pi-sandbox.ps1   # build/start container
docker exec routingai-pi pi install /workspace
```

Confirm plugin: run a prompt, then `node /workspace/scripts/smoke-route.mjs`.

**Run Pi only in a container** — keys live in env / volume `pi-agent-home`, not host `~/.pi`.

## Harbor commands (free pool)

```bash
# A — strong pin
uvx harbor run -d swe-rebench/swe-rebench-leaderboard -a pi \
  -m openrouter/nvidia/nemotron-3-ultra-550b-a55b:free \
  --task-ids-file HELDOUT.md

# B — cheap pin
uvx harbor run -d swe-rebench/swe-rebench-leaderboard -a pi \
  -m google/gemini-3.5-flash-lite \
  --task-ids-file HELDOUT.md

# Best — plugin installed in the Pi image/env Harbor uses
ROUTED_HARNESS_TRACE_DIR=./traces \
uvx harbor run -d swe-rebench/swe-rebench-leaderboard -a pi \
  -m groq/openai/gpt-oss-20b \
  --task-ids-file HELDOUT.md
```

See `scripts/harbor-run.sh` and `scripts/harbor-run.ps1`.

## Commands

| Command | Meaning |
|---------|---------|
| `/route` | Explain latest decisions |
| `/route receipt` | End-of-task style receipt |
| `/route off` | Pin to baseline A; stop routing |
| `/route on` | Re-enable |
| `/route engine rules\|jev` | Swap engine without touching policy |
| `/route subtask-spec <goal>` | Print fresh-context SPEC + route as sub-task |

## Layout

- `policy/policy.v1.json` + `POLICY.md` — guiderails  
- `policy/prices.v1.json` — stay/switch economics (proxies)  
- `src/engines/` — `rules` (no LLM) + `jev` (hosted)  
- `interim/` — Sim Hours world + failure scenarios  
- `traces/` / `runs/` — decisions + receipts  

## Credits / ownership

See **`CONTRIBUTIONS.md`** for what is original vs forked.

| Source | Use |
|--------|-----|
| [pi-jev-router](https://github.com/mejiasd3v/pi-jev-router) (MIT) | Inspiration for hosted chooser; **we do not pin once-per-session** |
| [Pi subagent example](https://github.com/earendil-works/pi/tree/main/packages/coding-agent/examples/extensions/subagent) | Fresh-context sub-tasks |
| **This repo** | Policy separation, rules engine, switch pricing, per-call routing, traces, UX, eval docs |

**Submit:** https://github.com/henask12/pi-model-router — use the commit hash after `git push`.

## Tests

```bash
npm test
docker exec routingai-pi node /workspace/scripts/smoke-route.mjs
```

## Safety

Review dependencies before install. Do not run Pi where production credentials live. Rotate any keys that were pasted into chat.

# Known gaps

- **Official HELDOUT.md list not in repo** — RESULTS integrity for A/B/Best is blocked until the program list is pasted unchanged and Harbor runs complete.
- Free-tier pool (v1.1.0) churns; OpenRouter `:free` slugs can 404 — re-probe if needed.
- `prices.v1.json` uses list-price **proxies**; billed free-tier cost is often $0. RESULTS must say both.
- Jev path uses a simplified Gateway chat call; without `AI_GATEWAY_API_KEY`, `/route engine jev` falls back to rules.
- Sub-task level exposes SPEC + cold-cache routing; full child `pi` spawn not vendored.
- Harbor’s built-in `pi` agent has no first-class “install package” kwarg; Best must `pi install git:github.com/henask12/pi-model-router` (or custom image). Prove via “Routed Harness on” in logs.
- `setModel` HTTP mid-session claim unverified on an interactive trajectory.
- Latency target is monitored, not a hard abort.
- Interim Sim Hours: **76%**; interview mixed compaction with warm-switch (see `interim/INTERVIEW_CARD.md`).
- Provider API keys must be set in the `routingai-pi` container / Harbor `--ae` for live runs (not committed).

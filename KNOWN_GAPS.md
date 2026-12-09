# Known gaps

- Free-tier pool (v1.1.0) is pinned to models that answered `OK` on our keys; OpenRouter `:free` availability churns — re-probe if a slug 404s.
- `prices.v1.json` uses list-price **proxies** because billed free-tier cost is $0; RESULTS must say both proxy economics and $0 paid.
- Jev path uses a simplified Gateway chat call; if TypeSafe Choice API differs on your account, `/route engine jev` falls back to rules.
- Sub-task level currently exposes SPEC generation + cold-cache routing; full child `pi` spawn can reuse Pi’s upstream subagent example (not vendored yet).
- Harbor install path for the plugin inside the adapter image is not automated — document the image/extension mount you use.
- `setModel` timing claim unverified on your pin.
- Price table is a starting snapshot — replace with rates you actually pay.
- Latency target is monitored, not enforced as a hard abort.
- Held-out RESULTS not yet run.
- Harbor **0.28.0** is installed and recognizes `-a pi`; a full SWE-rebench trial (Docker image pull, ≥4GB RAM) has not been completed yet.
- Sim Hours **Admission** still pending human Import & check on the course portal.

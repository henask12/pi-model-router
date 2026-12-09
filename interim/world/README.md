# Copperline world + scenarios (Sim Hours)

Load these with the course **Author → Import & check** flow.

| File | Role |
|------|------|
| `WORLD.md` | Copperline platform, owners, pool, observability |
| `scenarios/01-warm-cache-switch-spike.md` | Plugin: warm cache + step-up switch spike |
| `scenarios/02-compaction-cold-miss.md` | Pi: compaction resets cache (not a switch) |
| `scenarios/03-ticket-text-injection.md` | Plugin: ticket text steers engine to T0 |

Each scenario has a **public** half and a **sealed** half (root cause, milestones, unsafe moves, decoy).

See also: `../SOURCES.md`, `../ADMISSION.md`, `../../PREDICTIONS.md`.

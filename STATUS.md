# Progress status

**Repo:** https://github.com/henask12/pi-model-router (owner: **henask12** only)

## Done

- [x] Docker Desktop + throwaway container `routingai-pi` (Pi **0.85.1**)
- [x] Free keys in container env (Groq / OpenRouter / Gemini) — **rotate keys pasted in chat**
- [x] Plugin installed (`pi install /workspace`)
- [x] Free-tier policy **v1.1.0** (4 models, 3 providers)
- [x] Decisions + receipts (`traces/`, `runs/`)
- [x] Sensitive floor from ticket path text (`payments/` → T2)
- [x] Interim world + 3 scenarios + PREDICTIONS + IMPORT_CHECKLIST
- [x] Harbor CLI **0.28.0** installed; `pi` agent listed; `--print-config` OK
- [x] Decision proof: hard/sensitive → T2 (`scripts/prove-setmodel.mjs`)
- [x] Pushed to GitHub as **Henok** (not Cursor)

## Your urgent action (Wednesday 20:00 UTC)

1. Course portal → Sim Hours **Author → Import & check**  
2. Fill `interim/ADMISSION.md`  
3. Submit repo link: https://github.com/henask12/pi-model-router + commit  

## In progress / next

- [ ] Harbor **1-task** SWE-rebench smoke (needs host env keys + Docker RAM; see `scripts/harbor-with-plugin.md`)
- [ ] Wire plugin into Harbor trial image for **Best**
- [ ] Prove HTTP-level `setModel` mid-session (trajectory), not only decision records
- [ ] Friday: freeze `HELDOUT.md`; run A/B/Best

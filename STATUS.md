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

## Interim result

- Mark **76%**. Interview **1/5** (mixed Cache cliff with Warm switch).  
- Cheat sheet: `interim/INTERVIEW_CARD.md`. Scenario polish **v1.0.5** in `interim/copperline-routing-package-v105.zip` (2nd attempt only if portal still allows).

## Saturday FINAL (70%) — due Sat 20:00 UTC

Docs + plugin pushed; **RESULTS table blocked** until official HELDOUT ids + API keys + Harbor A/B/Best.  
Repo: https://github.com/henask12/pi-model-router

## In progress / next

- [x] Harbor **1-task** SWE-rebench smoke (`jobs/2026-12-09__08-19-28`, reward **0.0**, no exceptions; Pi+Groq path works)
- [ ] Wire plugin into Harbor trial image for **Best**
- [ ] Prove HTTP-level `setModel` mid-session (trajectory), not only decision records
- [ ] Freeze `HELDOUT.md`; run A/B/Best; fill FAILURES from predictions

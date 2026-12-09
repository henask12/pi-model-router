# Progress status (2026-12-08)

## Done

- [x] Docker Desktop + throwaway container `routingai-pi` (Pi **0.85.1**)
- [x] Free keys in container env (Groq / OpenRouter / Gemini) — **rotate later**
- [x] Plugin installed (`pi install /workspace`)
- [x] Free-tier policy **v1.1.0** (4 models, 3 providers)
- [x] Decisions + receipts working (`traces/`, `runs/`)
- [x] Sensitive floor from ticket path text (`payments/` → T2 even if engine says typo/T0)
- [x] Interim world + 3 scenarios + PREDICTIONS + IMPORT_CHECKLIST
- [x] Harbor CLI **0.28.0** installed (`pip install --user harbor`)

## Your urgent next action (Wednesday)

1. Course portal → Sim Hours **Author → Import & check**  
2. Fill `interim/ADMISSION.md`  
3. Submit interim repo link + commit  

See `interim/IMPORT_CHECKLIST.md`.

## Next engineering (after interim)

- Harbor one-task smoke:  
  `harbor run -d swe-rebench/swe-rebench-leaderboard -a pi -m groq/openai/gpt-oss-20b -l 1`  
  (needs Docker memory ≥4GB; may download large images)
- Prove `setModel` changes the *provider call* mid-session (DESIGN claim)
- Wire plugin into Harbor’s Pi image for Best runs
- Friday: freeze `HELDOUT.md`; run A/B/Best

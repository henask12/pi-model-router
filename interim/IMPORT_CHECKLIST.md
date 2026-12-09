# Sim Hours Import checklist (Wednesday gate)

Do this on the **course Sim Hours Author page** (not in this repo).

## Before you import

- [ ] Read `world/WORLD.md` once  
- [ ] Skim all three scenarios (public + sealed halves)  
- [ ] Confirm `PREDICTIONS.md` probabilities feel honest to you  

## Import

1. Open **Author** → **Import & check** (course portal).  
2. Import world content from `interim/world/` (paste or upload per portal UI).  
3. Import each scenario:
   - `warm-cache-switch-spike`
   - `compaction-cold-miss`
   - `ticket-text-injection`  
4. Run automatic **Admission** on each.  

## After Admission

- [ ] Paste each result into `interim/ADMISSION.md` (replace `pending`)  
- [ ] Commit repo link + interim commit hash for the Wednesday submission  
- [ ] Do **not** edit `PREDICTIONS.md` after the interim freeze  

## If Admission rejects a scenario

Common fixes the rubric cares about:

- Public half must be reachable evidence (dashboard, Slack, `/route`, trace fields)  
- Sealed root cause must follow from public half via milestones  
- Include decoy + unsafe move  
- Cite mechanism in `SOURCES.md`  
- ≥1 plugin-caused and ≥1 Pi/provider-caused (we already have both)  

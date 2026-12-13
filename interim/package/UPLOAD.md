# Upload this package to Sim Hours

## Zip

File: `interim/copperline-routing-package.zip`

Contains:

- `world.yaml`
- `scenarios/<id>/scenario.yaml`
- `scenarios/<id>/sealed.yaml`
- `scenarios/<id>/rubric.yaml`

## Steps

1. Open **Week 1 Interim** project card (not Lectern practice).
2. **Upload package (zip)** → choose `copperline-routing-package.zip`.
3. Click **Check** (compiles; keeps nothing).
4. If Check is green, click **Save drafts**.
5. Run **Check** on each scenario until admitted.
6. When the checklist is all green, **Submit**.
7. Paste Admission results into `interim/ADMISSION.md`.

## If Check fails

Paste the error codes here. Common fixes:

- Wrong fault hook name on `software/model-router` → rename `mechanism:` to a hook from the component page.
- Unknown action → only `set_plugin_field` is known from the skill example; adjust `component.act`.
- `symptom_not_in_evidence` → diagnostic evidence must change with the fault (`ev-router-obs`).

World id is plain `software/copperline-routing`; Sim Hours will prefix your handle on save.

# Wiring Routed Harness into Harbor Pi runs

Harbor’s built-in `pi` agent installs Pi inside each trial container. Our plugin must be present **inside that environment**, not only on the host `routingai-pi` sandbox.

## Option A — agent kwargs / setup (preferred when supported)

```powershell
$env:GROQ_API_KEY = "..."
$env:OPENROUTER_API_KEY = "..."
$env:GEMINI_API_KEY = "..."

harbor run `
  -d swe-rebench/swe-rebench-leaderboard `
  -a pi `
  -m groq/openai/gpt-oss-20b `
  -l 1 `
  --ae GROQ_API_KEY `
  --ae OPENROUTER_API_KEY `
  --ae GEMINI_API_KEY
```

Inspect Pi kwargs for your Harbor version:

```powershell
harbor agents schema pi
```

If the schema exposes a setup command or extension path, install the plugin from git:

```text
pi install https://github.com/henask12/pi-model-router
```

## Option B — custom image that already has the plugin

1. Extend `Dockerfile.pi` to `pi install` this repo at build time.  
2. Point Harbor at that image via environment / agent kwargs (version-specific).  
3. Set `ROUTED_HARNESS_TRACE_DIR` / `ROUTED_HARNESS_RECEIPT_DIR` to a mounted results path.

## Option C — Best config without Harbor image changes (local proof)

Use the existing `routingai-pi` container for routing proof; use Harbor only for pinned A/B baselines until the plugin is in the trial image.

## Configs

| Config | Model |
|--------|--------|
| A | `openrouter/nvidia/nemotron-3-ultra-550b-a55b:free` |
| B | `google/gemini-3.5-flash-lite` |
| Best | plugin + start from `groq/openai/gpt-oss-20b` |

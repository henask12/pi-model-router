# Harbor 0.28+ runners for configs A, B, Best (free-tier pool) on Windows.
# Usage:
#   .\scripts\harbor-run.ps1 -Config A
#   .\scripts\harbor-run.ps1 -Config B
#   .\scripts\harbor-run.ps1 -Config Best
# Requires HELDOUT.md with one task id per non-comment line.
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("A", "B", "Best")]
  [string]$Config,
  [string]$Task = "",
  [int]$MaxTasks = 0
)

$ErrorActionPreference = "Stop"
$env:Path = "C:\Users\Henok\AppData\Roaming\Python\Python315\Scripts;" + $env:Path
# repo root = parent of scripts/
Set-Location (Join-Path $PSScriptRoot "..")

$Dataset = if ($env:DATASET) { $env:DATASET } else { "swe-rebench/swe-rebench-leaderboard" }
$Agent = if ($env:AGENT) { $env:AGENT } else { "pi" }

$ModelA = "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free"
$ModelB = "google/gemini-3.5-flash-lite"
$ModelBest = "groq/openai/gpt-oss-20b"

if (-not (Get-Command harbor -ErrorAction SilentlyContinue)) {
  throw "harbor not on PATH. Add %AppData%\Python\Python315\Scripts"
}

$model = switch ($Config) {
  "A" { $ModelA }
  "B" { $ModelB }
  "Best" { $ModelBest }
}

$argsList = @("run", "-d", $Dataset, "-a", $Agent, "-m", $model)

# Pin Pi to the version we built against
$argsList += @("--ak", "version=0.85.1")

if ($Task) {
  $argsList += @("-i", $Task)
}
elseif ($MaxTasks -gt 0) {
  $argsList += @("-l", "$MaxTasks")
}
elseif (Test-Path "HELDOUT.md") {
  $ids = Get-Content HELDOUT.md | Where-Object { $_ -match '^\s*[^#\s`]' } | ForEach-Object {
    ($_ -replace '[`\s]', '').Trim()
  } | Where-Object { $_ -and $_ -notmatch '^example' }
  if (-not $ids) {
    throw "HELDOUT.md has no task ids yet. Paste the Friday list unchanged."
  }
  foreach ($id in $ids) {
    $argsList += @("-i", $id)
  }
}
else {
  throw "Pass -Task, -MaxTasks, or create HELDOUT.md"
}

# Pass provider keys into the agent environment
foreach ($k in @("GROQ_API_KEY", "OPENROUTER_API_KEY", "GEMINI_API_KEY", "GOOGLE_API_KEY")) {
  if ($env:$k) { $argsList += @("--ae", $k) }
}

if ($Config -eq "Best") {
  $env:ROUTED_HARNESS_TRACE_DIR = if ($env:ROUTED_HARNESS_TRACE_DIR) { $env:ROUTED_HARNESS_TRACE_DIR } else { (Join-Path (Get-Location) "traces") }
  $env:ROUTED_HARNESS_RECEIPT_DIR = if ($env:ROUTED_HARNESS_RECEIPT_DIR) { $env:ROUTED_HARNESS_RECEIPT_DIR } else { (Join-Path (Get-Location) "runs") }
  $argsList += @("--ae", "ROUTED_HARNESS_TRACE_DIR")
  $argsList += @("--ae", "ROUTED_HARNESS_RECEIPT_DIR")
  # Install Routed Harness from GitHub into the trial before Pi runs (requires network in trial).
  # Harbor Pi has no native packages kwarg; we use a one-shot extension preload via env + docs.
  Write-Host @"
Best config: after Harbor installs Pi, the trial must load the plugin.
Documented path (also in scripts/harbor-with-plugin.md):
  In the trial: pi install git:github.com/henask12/pi-model-router
Or run with a pre-baked image. Confirm 'Routed Harness on' in Harbor logs / traces.
"@
}

Write-Host "Running: harbor $($argsList -join ' ')"
& harbor @argsList
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

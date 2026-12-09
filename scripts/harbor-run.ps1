# Harbor 0.28+ runners for configs A, B, Best (free-tier pool) on Windows.
param(
  [Parameter(Mandatory = $true)]
  [ValidateSet("A", "B", "Best")]
  [string]$Config,
  [string]$Task = "",
  [int]$MaxTasks = 0
)

$ErrorActionPreference = "Stop"
$env:Path = "C:\Users\Henok\AppData\Roaming\Python\Python315\Scripts;" + $env:Path

$Dataset = if ($env:DATASET) { $env:DATASET } else { "swe-rebench/swe-rebench-leaderboard" }
$Agent = if ($env:AGENT) { $env:AGENT } else { "pi" }

$ModelA = "openrouter/nvidia/nemotron-3-ultra-550b-a55b:free"
$ModelB = "google/gemini-3.5-flash-lite"
$ModelBest = "groq/openai/gpt-oss-20b"

if (-not (Get-Command harbor -ErrorAction SilentlyContinue)) {
  throw "harbor not on PATH. Installed under %AppData%\Python\Python315\Scripts — open a new shell or add that folder to PATH."
}

$model = switch ($Config) {
  "A" { $ModelA }
  "B" { $ModelB }
  "Best" { $ModelBest }
}

$argsList = @("run", "-d", $Dataset, "-a", $Agent, "-m", $model)
if ($Task) { $argsList += @("-i", $Task) }
elseif ($MaxTasks -gt 0) { $argsList += @("-l", "$MaxTasks") }
elseif (Test-Path "HELDOUT.md") {
  Get-Content HELDOUT.md | Where-Object { $_ -match '^\s*[^#\s]' } | ForEach-Object {
    $argsList += @("-i", $_.Trim())
  }
}

if ($Config -eq "Best") {
  $env:ROUTED_HARNESS_TRACE_DIR = if ($env:ROUTED_HARNESS_TRACE_DIR) { $env:ROUTED_HARNESS_TRACE_DIR } else { "./traces" }
  $env:ROUTED_HARNESS_RECEIPT_DIR = if ($env:ROUTED_HARNESS_RECEIPT_DIR) { $env:ROUTED_HARNESS_RECEIPT_DIR } else { "./runs" }
}

Write-Host "Running: harbor $($argsList -join ' ')"
& harbor @argsList

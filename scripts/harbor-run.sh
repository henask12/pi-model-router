#!/usr/bin/env bash
# Harbor 0.28+ runners for configs A, B, Best (free-tier pool).
set -euo pipefail

DATASET="${DATASET:-swe-rebench/swe-rebench-leaderboard}"
AGENT="${AGENT:-pi}"
IDS_FILE="${IDS_FILE:-HELDOUT.md}"
TASK="${TASK:-}"
MAX_TASKS="${MAX_TASKS:-0}"

MODEL_A="${MODEL_A:-openrouter/nvidia/nemotron-3-ultra-550b-a55b:free}"
MODEL_B="${MODEL_B:-google/gemini-3.5-flash-lite}"
MODEL_BEST="${MODEL_BEST:-groq/openai/gpt-oss-20b}"

config="${1:-}"
if [[ -z "$config" ]]; then
  echo "Usage: $0 A|B|Best"
  exit 1
fi

case "$config" in
  A) model="$MODEL_A" ;;
  B) model="$MODEL_B" ;;
  Best)
    model="$MODEL_BEST"
    export ROUTED_HARNESS_TRACE_DIR="${ROUTED_HARNESS_TRACE_DIR:-./traces}"
    export ROUTED_HARNESS_RECEIPT_DIR="${ROUTED_HARNESS_RECEIPT_DIR:-./runs}"
    ;;
  *) echo "Unknown config: $config"; exit 1 ;;
esac

args=(run -d "$DATASET" -a "$AGENT" -m "$model")
if [[ -n "$TASK" ]]; then
  args+=(-i "$TASK")
elif [[ "$MAX_TASKS" != "0" ]]; then
  args+=(-l "$MAX_TASKS")
elif [[ -f "$IDS_FILE" ]]; then
  while IFS= read -r line; do
    [[ -z "$line" || "$line" =~ ^# ]] && continue
    args+=(-i "$line")
  done < "$IDS_FILE"
fi

echo "Running: harbor ${args[*]}"
exec harbor "${args[@]}"

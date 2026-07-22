#!/usr/bin/env bash
# Enforces the 80% line/branch/function/statement coverage gate on
# application/services and domain/ declared in coding-standards.md §9 /
# module-checklist.md. A no-op while no files under those paths exist yet
# (Phase 0); starts failing the moment a matching file drops below 80% once
# feature modules land — no further CI change needed at that point.
set -euo pipefail

SUMMARY_FILE="${1:-coverage/coverage-summary.json}"
THRESHOLD=80

if [ ! -f "$SUMMARY_FILE" ]; then
  echo "::error::Coverage summary not found at $SUMMARY_FILE — run 'pnpm run test:cov' first."
  exit 1
fi

gated_files=$(jq -r --arg t "$THRESHOLD" '
  to_entries
  | map(select(.key != "total"))
  | map(select(.key | test("/(application/services|domain)/")))
  | .[]
  | [.key, .value.lines.pct, .value.branches.pct, .value.functions.pct, .value.statements.pct] | @tsv
' "$SUMMARY_FILE")

if [ -z "$gated_files" ]; then
  echo "No files under application/services/ or domain/ yet — nothing to gate."
  exit 0
fi

failed=false
while IFS=$'\t' read -r file lines branches functions statements; do
  for metric_name in lines branches functions statements; do
    value="${!metric_name}"
    if awk -v v="$value" -v t="$THRESHOLD" 'BEGIN { exit !(v < t) }'; then
      echo "::error file=$file::$metric_name coverage ${value}% is below the ${THRESHOLD}% gate"
      failed=true
    fi
  done
done <<< "$gated_files"

if [ "$failed" = true ]; then
  exit 1
fi

echo "All application/services/ and domain/ files meet the ${THRESHOLD}% coverage gate."
exit 0

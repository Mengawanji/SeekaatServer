#!/usr/bin/env bash
# Fails CI if a newly added/changed prisma migration contains a destructive
# statement, unless the triggering commit/PR explicitly opts in.
# See module-checklist.md: "Migration safety check step (no destructive
# migration applied without an explicit flag/approval)".
set -euo pipefail

BASE_REF="${1:?usage: check-migration-safety.sh <base-git-ref>}"
OVERRIDE_TAG="[allow-destructive-migration]"
DESTRUCTIVE_PATTERN='DROP[[:space:]]+TABLE|DROP[[:space:]]+COLUMN|DROP[[:space:]]+DATABASE|TRUNCATE'

changed_migrations=$(git diff --name-only --diff-filter=ACM "$BASE_REF"...HEAD -- 'prisma/migrations/**/migration.sql' || true)

if [ -z "$changed_migrations" ]; then
  echo "No migration files changed — nothing to check."
  exit 0
fi

destructive_found=false
for file in $changed_migrations; do
  if [ -f "$file" ] && grep -Eiq "$DESTRUCTIVE_PATTERN" "$file"; then
    echo "::warning file=$file::Destructive statement detected in migration"
    destructive_found=true
  fi
done

if [ "$destructive_found" = false ]; then
  echo "No destructive statements found in changed migrations."
  exit 0
fi

commit_message=$(git log -1 --pretty=%B)
if [[ "$commit_message" == *"$OVERRIDE_TAG"* ]]; then
  echo "Destructive migration explicitly acknowledged via '$OVERRIDE_TAG' — proceeding."
  exit 0
fi

echo "::error::Destructive migration statement(s) found with no '$OVERRIDE_TAG' acknowledgement in the commit message. Add the tag to the commit message if this is intentional and reviewed."
exit 1

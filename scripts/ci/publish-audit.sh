#!/usr/bin/env bash
# Add or replace audit.json on the ci-status branch, keeping every other file (latest.json, screens/).
# Retries fetch/reset/commit/push up to 3 times in case ci.yml publishes at the same moment.
set -euo pipefail

out="${CI_OUT_DIR:?CI_OUT_DIR is required}"
[ -f "$out/audit.json" ] || { echo "no audit.json, nothing to publish"; exit 0; }
remote="${CI_STATUS_REMOTE:-https://x-access-token:${GH_TOKEN:?GH_TOKEN is required}@github.com/${GITHUB_REPOSITORY:?}.git}"

tmp="$(mktemp -d)"
cd "$tmp"
git init -q -b ci-status
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git remote add origin "$remote"

for attempt in 1 2 3; do
  if git fetch -q --depth 1 origin ci-status 2>/dev/null; then
    git reset -q --hard FETCH_HEAD
  fi
  cp "$out/audit.json" audit.json
  git add -A
  git commit -q -m "audit: ${GITHUB_SHA:-unknown}" || { echo "audit.json unchanged"; exit 0; }
  if git push -q origin HEAD:ci-status; then
    echo "published audit.json (attempt $attempt)"
    exit 0
  fi
  echo "push rejected (attempt $attempt), retrying"
  git reset -q --hard HEAD~1 2>/dev/null || git rm -q -rf --cached . >/dev/null 2>&1 || true
  sleep $((attempt * 2))
done
echo "could not publish audit.json after 3 attempts" >&2
exit 1

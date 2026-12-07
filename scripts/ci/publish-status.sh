#!/usr/bin/env bash
# Force-push latest.json and screens/ to the orphan branch `ci-status` (history is not kept).
set -euo pipefail

out="${CI_OUT_DIR:?CI_OUT_DIR is required}"
tmp="$(mktemp -d)"
[ -f "$out/latest.json" ] || { echo "no latest.json, nothing to publish"; exit 0; }

cp "$out/latest.json" "$tmp/"
# The weekly audit (audit-weekly.yml) publishes audit.json to the same branch; keep it across the re-create.
remote="${CI_STATUS_REMOTE:-https://x-access-token:${GH_TOKEN:?GH_TOKEN is required}@github.com/${GITHUB_REPOSITORY:?}.git}"
prev="$(mktemp -d)"
if git clone -q --depth 1 --branch ci-status "$remote" "$prev" 2>/dev/null && [ -f "$prev/audit.json" ]; then
  cp "$prev/audit.json" "$tmp/audit.json"
fi
[ -d "$out/screens" ] && cp -r "$out/screens" "$tmp/screens"

cd "$tmp"
git init -q -b ci-status
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A
git commit -q -m "ci-status: ${GITHUB_SHA:-unknown}"
git remote add origin "$remote"
git push --force origin ci-status

#!/usr/bin/env bash
# Force-push latest.json and screens/ to the orphan branch `ci-status` (history is not kept).
set -euo pipefail

out="${CI_OUT_DIR:?CI_OUT_DIR is required}"
tmp="$(mktemp -d)"
[ -f "$out/latest.json" ] || { echo "no latest.json, nothing to publish"; exit 0; }

cp "$out/latest.json" "$tmp/"
[ -d "$out/screens" ] && cp -r "$out/screens" "$tmp/screens"

cd "$tmp"
git init -q -b ci-status
git config user.name "github-actions[bot]"
git config user.email "41898282+github-actions[bot]@users.noreply.github.com"
git add -A
git commit -q -m "ci-status: ${GITHUB_SHA:-unknown}"
git remote add origin "https://x-access-token:${GH_TOKEN:?GH_TOKEN is required}@github.com/${GITHUB_REPOSITORY:?}.git"
git push --force origin ci-status

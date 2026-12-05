#!/usr/bin/env bash
# Copy *.json.gz, meta.json and roles.json from the `data` branch into apps/web/build/data/.
# Never fails the build: if the branch is missing the copy is skipped.
set -uo pipefail

dest="${1:-apps/web/build/data}"

if ! git ls-remote --exit-code --heads origin data >/dev/null 2>&1; then
  echo "data branch not found, skipping data copy"
  exit 0
fi
if ! git fetch --depth 1 origin data:refs/remotes/origin/data >/dev/null 2>&1; then
  echo "could not fetch data branch, skipping data copy"
  exit 0
fi

mkdir -p "$dest"
count=0
while IFS= read -r path; do
  case "$path" in
    forge/latest.json | forge/results-*.json.gz)
      # Forge gauntlet results (T-078): keep the folder so the app reads <base>/data/forge/...
      mkdir -p "$dest/forge"
      git show "refs/remotes/origin/data:$path" > "$dest/forge/$(basename "$path")" && count=$((count + 1))
      ;;
    *.json.gz | meta.json | */meta.json | roles.json)
      git show "refs/remotes/origin/data:$path" > "$dest/$(basename "$path")" && count=$((count + 1))
      ;;
  esac
done < <(git ls-tree -r --name-only refs/remotes/origin/data)
echo "copied $count data file(s) into $dest"
exit 0

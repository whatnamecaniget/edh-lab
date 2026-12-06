#!/usr/bin/env bash
# Copy *.json.gz, meta.json and roles.json from the `data` branch into apps/web/build/data/,
# the Forge results under forge/, the play guides under guide/ and the tuned policies under policy/
# (all kept in their folder).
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
    forge/latest.json | forge/summary.json | forge/results-*.json.gz | forge/replays/*.json.gz | forge/optimise-*.json.gz)
      # Forge results (T-074, T-078), replays (T-080) and optimiser counts (T-094): keep the paths so the app reads <base>/data/forge/...
      mkdir -p "$dest/$(dirname "$path")"
      git show "refs/remotes/origin/data:$path" > "$dest/$path" && count=$((count + 1))
      ;;
    guide/*.json)
      # Play guides (T-097/T-098): the deck page reads <base>/data/guide/<deckKey>.json
      mkdir -p "$dest/guide"
      git show "refs/remotes/origin/data:$path" > "$dest/$path" && count=$((count + 1))
      ;;
    policy/*.json)
      # Tuned goldfish policies (T-113/T-117): the goldfish page reads <base>/data/policy/<deckKey>.json
      mkdir -p "$dest/policy"
      git show "refs/remotes/origin/data:$path" > "$dest/$path" && count=$((count + 1))
      ;;
    forge/*)
      # Other Forge files (raw game logs, calibration results) stay on the data branch; never flattened.
      ;;
    *.json.gz | meta.json | */meta.json | roles.json)
      git show "refs/remotes/origin/data:$path" > "$dest/$(basename "$path")" && count=$((count + 1))
      ;;
  esac
done < <(git ls-tree -r --name-only refs/remotes/origin/data)
echo "copied $count data file(s) into $dest"
exit 0

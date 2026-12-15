# Handoff (orchestrator session 2026-12-15b; owner asleep)

Lock released. Everything below is on main; no agents running (worktrees under .claude/worktrees are safe to remove).

## Done this session (every module independently reviewed before merge)

- T-188 flaky e2e; T-182a engine trigger events; T-182b alternative costs / convoke / delve / extra combats / copies; T-181 /lab/table visual fixes (pass 6 = 8.0, axe 0, Lighthouse table perf 100 a11y 100; CI now also gates the table route); T-184 scry/search/may screens, refusal CR numbers, effects runtime wired into the table.

## Check first next session

1. CI on main after the last push (gh run list --branch main): new table Lighthouse step in scripts/ci/lighthouse.mjs, table e2e takes ~4.3 of 7 min (flake risk).
2. Real playtest with the owner's group (effects now resolve automatically; collect gaps).

## Next, in order

T-189 table visual follow-ups (pass 6 leftovers; ops/TASKS.md); T-183 effects coverage beyond 58%; T-185 spectators/host transfer; T-186 engine-vs-Forge cross-check; T-187 T-152 real-data gate. Open engine gaps: docs/rules/engine-gaps.md (Utopia Sprawl colour not recorded, discards exiled by hand, 726.4 monarch leaves game, storm beyond 60 copies, copies of permanent spells, only first alternative cost offered).

## Gotchas

Shallow clone; run `pnpm exec biome check --write` before commit (ops/TASKS.md is format-checked; biome adds a blank line after card headings); Windows Playwright: PW_CHANNEL=chrome, MSYS_NO_PATHCONV=1, hand-started preview (BASE_PATH=/edh-lab vite preview --port N), 2 workers, stop by PID; packages/core unit tests time out under heavy machine load (optimise/upgrade/setup lifecycle): re-run alone; a builder's own sub-reviewer does not count: run an independent Opus/Sonnet reviewer and resume it for re-reviews; Agent tool is async: wait with a sleep loop on ListAgents.

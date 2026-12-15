# Handoff (orchestrator session 2026-12-15b; owner asleep)

Lock: ops/LOCK.json held by `orch-2026-12-15-b` (stale after 40 min: take over, commit "ops: take lock").
CI on main green at d5ff694b (T-182a + T-182b merged). data-nightly/weekly 2026-12-15 green.

## Done this session (all independently reviewed before merge)

- T-188 flaky e2e (stale-deploy loads, table seed bytes): merged.
- T-182a engine events (discard/search/tap/untap/tapped-for-mana/counters/class level, monarch record): merged bfb72644.
- T-182b alt costs, convoke/delve, extra combats, spell copies: merged d5ff694b.

## In flight (agents may be finished; check `ListAgents`, branches below)

- T-181 visual review of /lab/table: pass 1 7.2, 3 7.6, 4 7.8, 5 7.9 (needs avg >= 8, none < 7; no score < 7 since pass 3). Report docs/visual-review-table.md (pass sections live on t/T-181-pass4/pass5 branches; merge the latest into the fix branch).
  Branch t/T-181-fix2 (opus builder agent aa27609c4aa35d61b, contains t/T-181-fix; round 4 fixing pass-5 defects: 768 opponent seat overflow, hand below first screen 768-1439, manual window sheet covers the table, 150 px hole under turn bar, hover zoom, phone sheet hint). Reviewer for pass 6: resume agent a691372d93f0c9051.
  If it passes (>= 8): merge t/T-181-fix2 AND the scripts/ci/lighthouse.mjs change (table route gate; it is in the branch) into main. If pass 6 fails by < 0.2 again, consider accepting with the remaining defects logged in TASKS.md (owner only reads once a day) rather than a 7th round.
- T-184 scry/search/may screens + refusal CR numbers: built, independently APPROVED at ba653b70 on t/T-184 (stacked on t/T-181-fix 95b8b86b, includes main). It wires engine.effectsRuntime into the table (engine-game.ts RUNTIME), so spells now resolve automatically. Merge AFTER T-181 (git merge t/T-181-fix2 into t/T-184 first or merge T-181 into main then T-184), run pnpm check/test/build, push.
  Watch: table.spec.ts big game now ~4.3 min of its 7 min limit (flaky risk in CI).

## Next actions

1. Finish T-181 (above), then merge T-184; check CI on main (gh run list --branch main) incl. new Lighthouse table step.
2. Update ops/TASKS.md statuses (T-181, T-182a/b, T-184, T-188 -> done with merge commits; biome puts a blank line after each card heading) and STATE.md; release lock.
3. Then: T-183 effects coverage beyond 58%, T-185 spectators/host transfer, T-186 Forge cross-check, T-187 real-data gate; engine-gaps.md open items (Utopia Sprawl colour not recorded, discards exiled by hand, 726.4 monarch leaves game, Panharmonicon etc.).

## Gotchas

Shallow clone; run `pnpm exec biome check --write` before commit (ops/TASKS.md is format-checked); Windows Playwright: PW_CHANNEL=chrome, MSYS_NO_PATHCONV=1, hand-started preview (BASE_PATH=/edh-lab vite preview --port N), 2 workers, stop by PID; unit tests in packages/core time out under load (optimise/upgrade/setup lifecycle): re-run alone; builders' sub-reviewers do not count: always run an independent Opus/Sonnet reviewer and resume it for re-reviews; worktrees under .claude/worktrees are safe to remove when done.

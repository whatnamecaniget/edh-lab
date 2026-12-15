# Handoff (orchestrator session 2026-12-15b; owner asleep)

Lock: ops/LOCK.json held by `orch-2026-12-15-b` (stale after 40 min: take over, commit "ops: take lock").
CI on main green at d5ff694b (T-182a + T-182b merged). data-nightly/weekly 2026-12-15 green.

## Done this session (all independently reviewed before merge)

- T-188 flaky e2e (stale-deploy loads, table seed bytes): merged.
- T-182a engine events (discard/search/tap/untap/tapped-for-mana/counters/class level, monarch record): merged bfb72644.
- T-182b alt costs, convoke/delve, extra combats, spell copies: merged d5ff694b.

## In flight (agents may be finished; check `ListAgents`, branches below)

- T-181 visual review of /lab/table: pass 1 7.2, pass 3 7.6, pass 4 7.8 (needs avg >= 8, none < 7). Report docs/visual-review-table.md.
  Branches: t/T-181-fix (95b8b86b, sonnet fixes), t/T-181-pass4 (report only, 6f0c5365). Opus round-3 builder (agent aa27609c4aa35d61b) works on t/T-181-fix2 (from t/T-181-pass4): fixes pass-4 defects (More actions collapses primary button at 390/768; 1300-1400 px layout; manual window above everything 768-1299; raw braces in StackPanel/ZoomView; commander placeholder under badge; hover zoom position; leftovers).
  Next: independent re-score (resume reviewer a691372d93f0c9051 = "pass 5"), if >= 8 merge t/T-181-fix2 (which contains t/T-181-fix) AND scripts/ci/lighthouse.mjs change (table route perf/a11y gate) into main; if it fails again escalate (opus xhigh).
- T-184 scry/search/may screens + refusal CR numbers: built, independently APPROVED at ba653b70 on t/T-184 (stacked on t/T-181-fix 95b8b86b, includes main). It wires engine.effectsRuntime into the table (engine-game.ts RUNTIME), so spells now resolve automatically. Merge AFTER T-181 (git merge t/T-181-fix2 into t/T-184 first or merge T-181 into main then T-184), run pnpm check/test/build, push.
  Watch: table.spec.ts big game now ~4.3 min of its 7 min limit (flaky risk in CI).

## Next actions

1. Finish T-181 (above), then merge T-184; check CI on main (gh run list --branch main) incl. new Lighthouse table step.
2. Update ops/TASKS.md statuses (T-181, T-182a/b, T-184, T-188 -> done with merge commits; biome puts a blank line after each card heading) and STATE.md; release lock.
3. Then: T-183 effects coverage beyond 58%, T-185 spectators/host transfer, T-186 Forge cross-check, T-187 real-data gate; engine-gaps.md open items (Utopia Sprawl colour not recorded, discards exiled by hand, 726.4 monarch leaves game, Panharmonicon etc.).

## Gotchas

Shallow clone; run `pnpm exec biome check --write` before commit (ops/TASKS.md is format-checked); Windows Playwright: PW_CHANNEL=chrome, MSYS_NO_PATHCONV=1, hand-started preview (BASE_PATH=/edh-lab vite preview --port N), 2 workers, stop by PID; unit tests in packages/core time out under load (optimise/upgrade/setup lifecycle): re-run alone; builders' sub-reviewers do not count: always run an independent Opus/Sonnet reviewer and resume it for re-reviews; worktrees under .claude/worktrees are safe to remove when done.

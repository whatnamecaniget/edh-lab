# Handoff (local orchestrator, 2026-12-06, session 9 -> 10) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules: repo D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; agents use `isolation: "worktree"` and must create their branch `t/<id>` from current main HEAD (never reuse old worktrees); a different agent reviews every task (opus/high for sim/rules/stats/workflow logic, sonnet/medium otherwise); two failed rounds -> escalate a tier; UI tasks need visual review (avg >= 8, none < 7, reviewer must READ ALL screenshots) with screenshots generated LOCALLY. Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; no python; `pnpm exec biome format --write ops` before committing ops. I merge reviewed branches myself in the main checkout (merge --no-ff, install+check+test+build) and push. gh active account whatnamecaniget; if a push returns 403 tell the owner. Real Forge 2.0.16 at D:/Temp/forge (docs/forge-notes.md). NEVER use `gh run watch` (polls every 3 s, burned the 5000/h API limit once): poll `gh run view <id> --json status` every 2+ minutes.

## State at handoff (main 7cc84be pushed)

Merged this session: T-084 (forge-calibrate.yml, pooled verdict, planner), T-085 (parser altwin), T-086 (mulligan tolerance 10 pts, Anti-Venom harness-excluded, 120 games/deck), T-087 (3g heap + OOM retry, MIN_PER_GAME 1.45, loss-by-effect), T-082 (scripts/gate/forge-gate.mjs + docs/gate-p4.md), T-088 (merge deletes same-night leftovers), plus a flaky-timing test loosened.
Real runs so far: first nightly (200 games), 2,000-game nightly (1,894 games), 2,400-game nightly 47574133622 on 2026-12-05 (2,350 games, 14 shards, 101.6 min, 0 failures, 0 unknown cards), calibration reruns (latest 47571615299: pooled ok, 29 decks, 3,480 games).
Gate P4 first verdict FAILED on F10/F11 only because same-day manual reruns left stale logs/replays under reused pod ids (224 of 508 replays); F9, calibration, unknown cards PASS (docs/gate-p4.md).

## In flight

A CLEAN nightly was started 2026-12-06 00:07 UTC: run 47586012116 (default 2,400 request, planner now caps at 2,192 games / 16 shards, ~110 min). Nothing else running.

## Next

1. When 47586012116 completes (success): `git fetch origin data --depth 1`, read forge/summary.json (games >= 2,000? skipped pods < 2%? failures? OOM retry used?), then `node scripts/gate/forge-gate.mjs --strict` (needs `pnpm install`; ~25 s). Exit 0 -> Gate P4 PASS: update docs/gate-p4.md header/result, TASKS.md T-082 done, STATE.md; commit+push. If F10/F11 still fail, diagnose (replays only ~12% of games; leftover check by ms) and write a card. If games < 2,000, retune MIN_PER_GAME/MAX_SHARDS from the summary.
2. Then Phase 3 follow-up backlog (end of Phase 3 in TASKS.md) and review nits parked on T-083 card (BOUNCED "their owners' hands" form, stale comment in replay/file.ts, replay warnings cap, e2e mock pod ids). Write Phase 5 cards if a Phase 5 exists in docs/PLAN.md and Gate P4 passed.
3. Calibration notes to watch: commander cast turn +0.73 vs tolerance +-0.75 (near edge); per-deck commander misses Sythis/Arabella/Hearthhull/Y'shtola unexamined; `effect` end reason is folded into `altwin` (add a distinct value in core+web+forge-runner together if wanted).

## Needs you

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs; secret CLAUDE_CODE_OAUTH_TOKEN for the Phase 5 guide (T-097).

## Auto-handoff

At ~180k context (between tasks): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format ops, commit and push, then `mcp__ccd_session__start_session` (initiation "user_asked", context "fresh", cwd this repo) with the same brief that started this session, then end.

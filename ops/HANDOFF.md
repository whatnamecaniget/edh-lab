# Handoff (local orchestrator, 2026-12-05, session 7 -> 8) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules: repo D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; agents use `isolation: "worktree"` and must create their branch `t/<id>` from current main HEAD (worktrees may start on an older commit; never reuse old worktrees); a different agent reviews every task (opus/high for sim/rules/stats logic, sonnet/medium otherwise); two failed rounds -> escalate a tier; UI tasks need visual review (avg >= 8, none < 7) with screenshots generated LOCALLY (push blocked, so no ci-status). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright needs `vite preview --port <PORT> --strictPort` + PW_CHANNEL=chrome + PW_PORT; no python; `pnpm exec biome format --write ops` before committing ops. Integrator = haiku/low in the main checkout (merge --no-ff, install+check+test+build, NO push); tell it not to touch uncommitted ops edits. Resume reviewers/builders with SendMessage to keep context (a usage-limit cutoff also just needs a SendMessage resume). Real Forge 2.0.16 is installed at D:/Temp/forge (see docs/forge-notes.md).

## !! PUSH BLOCKED

`gh auth status` shows Syberialist active -> push 403. Do NOT switch accounts; tell the owner. Local main is ~80 commits ahead of origin/main. Once the account is whatnamecaniget: `git push origin main`, check ci-status latest.json sha == HEAD and fix red first, then read the `goldfish bench:` line from the CI job log into docs/gate-p3.md row 2, then first run of forge-nightly (T-074).

## Done this session (local main, HEAD dad1cd6 + handoff commit)

Phase 4 cards T-070..T-082 written. Merged: T-073 archetype decks (e12ecb1), T-072 gauntlet scheduler+stats (5d89e5a), T-078 request/results lib (dc4293f), T-070 forge-runner + real Forge fixtures (990ffff), T-076 matchup model (b97e08e), T-077 matchup report (d3f166d), T-071 log parser (642b7ab).

## In flight

T-079 matchups page: BUILT on branch `t/T-079` (53939ef), NOT reviewed. Screenshots (12) in D:/Temp/shots-t079/. Builder notes: matchups e2e 22/22, axe clean, Lighthouse not run, initial-JS not measured, one unrelated goldfish-bench e2e timeout locally, pod decks not in request, workflow repo hard-coded whatnamecaniget/edh-lab. Needs: sonnet/medium visual reviewer (score screenshots, run e2e, Lighthouse/bundle check) -> integrator. No other agents running.

## Next

1. Review + merge T-079 (above).
2. Dispatch T-074 (opus/high, Forge nightly workflow; read its notes: per-shard time budget, idPrefix, engines >=22.18, copy-data replays case), T-075 (opus/high calibration) and T-080 (opus/high replay extraction) — disjoint paths, all unblocked. Then T-081 (replay viewer, after T-080 + T-078), then T-082 (gate P4, needs push + first nightly run).
3. Phase 3 follow-ups backlog (end of TASKS.md) when idle. After the owner fixes the gh account: push and wait for CI on HEAD.

## Needs you

Push/account (above); F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs.

## Auto-handoff

At ~180k context (between tasks): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format ops, commit (+ push if allowed), then `mcp__ccd_session__start_session` (initiation "user_asked", context "fresh", cwd this repo) with the same brief that started this session, then end.

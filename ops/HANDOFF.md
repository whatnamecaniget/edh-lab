# Handoff (local orchestrator, 2026-12-04, session 5 stopped at usage limit) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules: repo D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; agents use `isolation: "worktree"`; a different agent reviews every task; two failed rounds → escalate a tier. Auto-handoff at ~180k context (see bottom). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright needs `vite preview --port <PORT> --strictPort` after the build; no python; `pnpm exec biome format --write ops` before committing ops. Integrator = haiku/low in the main checkout (merge --no-ff, install+check+test+build, NO push while push is blocked).

## !! PUSH BLOCKED

`gh auth status` shows Syberialist active → push 403. Do NOT switch accounts yourself; tell the owner. Local main is ~20 commits ahead of origin/main. Once the account is whatnamecaniget: `git push origin main`, then check ci-status latest.json sha == HEAD.

## Done this session (all on local main)

T-065 (c97f1d4), Gate P2 recheck PASS (4f62aa0; F6 partial = owner import), Phase 3 cards in TASKS.md, T-050 (bd6dcba), T-053 (1e6d930), T-054 (7167839), T-052 (4e16d21, via t/T-052b).

## In flight

- T-051: round 1 and 2 reviews both CHANGES; escalated: opus/xhigh builder (agent abc7f1002e075c885) fixing round 3 on branch `t/T-051b` (from t/T-051 adfb7b8): adds `land.otherLands` (+ crowd marker) to types.ts for check/slow/fast/battle/threshold lands, fixes the mask doc, perf test robust. Then: fresh opus/high review (reviewer a04d254db9d5bc356 knows the context, resumable via SendMessage), integrator merges `t/T-051b`, mark T-051 done, and add the new types.ts field names to the T-055 card (engine: untapped iff other-lands count within [min,max]).

## Next

1. Finish T-051 → merge. 2. Start T-055 (engine, opus/high) and T-057 (hand models, sonnet/medium) — T-055 card now lists the engine conventions from the T-051/T-052 reviews (keep mask for pay, life-first Phyrexian, `unless` = tapped only if first land, empty-mc never cast, fetch/sick conventions). 3. Then T-056 + T-058, T-059, T-060 (Gate P3). Leftover worktrees under .claude/worktrees can be cleaned.

## Needs you

Push/account (above); F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs.

## Auto-handoff

When context nears ~180k (between tasks): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format ops, commit (+ push if allowed), then `mcp__ccd_session__start_session` (initiation "user_asked", context "fresh", cwd this repo) with the same brief as the one that started this session, then end.

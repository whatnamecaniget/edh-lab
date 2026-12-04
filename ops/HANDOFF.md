# Handoff (local orchestrator, 2026-12-04, session 5 → 6) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules: repo D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; agents use `isolation: "worktree"` (never reuse old worktrees); a different agent reviews every task (opus/high for sim/rules logic); two failed rounds → escalate a tier (opus xhigh); UI tasks need visual review (avg >= 8, none < 7). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright needs `vite preview --port <PORT> --strictPort` after the build (only for apps/web changes); no python; `pnpm exec biome format --write ops` before committing ops. Integrator = haiku/low in the main checkout (merge --no-ff, install+check+test+build, NO push while push is blocked; I used a prompt like: merge, resolve sim/index.ts export conflicts alphabetically, run checks, report hash). Reviewers/builders that were resumed via SendMessage keep context (e.g. reviewer a04d254db9d5bc356 for sim profiles, a62295843794310ae for mana).

## !! PUSH BLOCKED

`gh auth status` shows Syberialist active → push 403. Do NOT switch accounts; tell the owner. Local main is ~25 commits ahead of origin/main. Once the account is whatnamecaniget: `git push origin main`, then check ci-status latest.json sha == HEAD and fix red first.

## Done this session (local main, HEAD 2801e7d)

T-065, Gate P2 recheck PASS (F6 partial = owner import), Phase 3 cards in TASKS.md, T-050 (bd6dcba), T-053 (1e6d930), T-054 (7167839), T-052 (4e16d21), T-051 (740c4fe).

## In flight

Nothing. All agents finished. Stale preview servers: none known.

## Next (Phase 3 waves, see docs/phase3-cards-draft.md lines 28-40)

1. T-055 engine (opus/high; needs T-050..T-052, T-054, all merged; card lists the conventions: pay keep mask, life-first Phyrexian, `unless` via land.otherLands/opponentsMin, empty-mc never cast, fetch/sick conventions) and T-057 hand models (sonnet/medium; add models.test.ts land-contract assertion) in parallel. 2. T-056 validation + T-058 worker runner (after T-055), then T-059 goldfish page (UI, visual review), T-060 Gate P3. 3. After owner fixes the gh account: push, wait for CI on HEAD.

## Needs you

Push/account (above); F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs.

## Auto-handoff

At ~180k context (between tasks): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format ops, commit (+ push if allowed), then `mcp__ccd_session__start_session` (initiation "user_asked", context "fresh", cwd this repo) with the same brief that started this session, then end.

# Handoff (local orchestrator, 2026-12-05, session 6 -> 7) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules: repo D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; agents use `isolation: "worktree"` (never reuse old worktrees; if a worktree vanishes after a usage-limit cutoff the agent may create one outside `.claude/`, e.g. D:\Claude\edh-lab-tNNN — delete such dirs after merge); a different agent reviews every task (opus/high for sim/rules logic); two failed rounds -> escalate a tier; UI tasks need visual review (avg >= 8, none < 7) with screenshots generated LOCALLY (push blocked, so no ci-status: builder runs scripts/ci/screens.mjs or the e2e with SHOT_DIR). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright needs `vite preview --port <PORT> --strictPort` + PW_CHANNEL=chrome + PW_PORT; no python; `pnpm exec biome format --write ops` before committing ops. Integrator = haiku/low in the main checkout (merge --no-ff, install+check+test+build, NO push). Resume reviewers/builders with SendMessage to keep context. Agents may need `node --experimental-transform-types` for TS scripts.

## !! PUSH BLOCKED

`gh auth status` shows Syberialist active -> push 403. Do NOT switch accounts; tell the owner. Local main is ~60 commits ahead of origin/main (stale at 8bfa771). Once the account is whatnamecaniget: `git push origin main`, check ci-status latest.json sha == HEAD and fix red first, then read the `goldfish bench:` line from the CI job log into docs/gate-p3.md row 2.

## Done this session (local main, HEAD after ops commit)

T-057 (e146c54), T-055 (8ef0918), T-056 (a4297e8), T-058 (9fb2851), T-060 (39457f9), T-059 (b3e8e49). Phase 3 / Gate P3 PASS locally (docs/gate-p3.md; only row 2 CI number pending push). Phase 3 follow-ups backlog is at the end of TASKS.md.

## In flight

Nothing. All agents finished; no preview servers running.

## Next

1. Phase 4 cards (Forge gauntlet + matchups, F9-F11 + calibration; gate: >= 2,000 games/night free, calibration in tolerance): read docs/PLAN.md (roadmap, F9-F11, Forge sections only) and write cards T-07x in TASKS.md with the writing-plans skill (cards <= 1 builder session each, exact paths/acceptance/commands; note Forge runs only in GitHub Actions, so locally only the harness code/parsers/fixtures are testable; packages/forge-runner is the home). Then dispatch the first wave.
2. Optionally pick the cheap Phase 3 follow-ups (DeckBuilder ?deck= link for Goldfish; hand-model ANY narrowing in profile.ts) if no Phase 4 card is ready.
3. After the owner fixes the gh account: push, wait for CI on HEAD.

## Needs you

Push/account (above); F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs.

## Auto-handoff

At ~180k context (between tasks): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format ops, commit (+ push if allowed), then `mcp__ccd_session__start_session` (initiation "user_asked", context "fresh", cwd this repo) with the same brief that started this session, then end.

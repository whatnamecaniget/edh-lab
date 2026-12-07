# Handoff (local orchestrator, 2026-12-07, session 16 -> 17) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules (unchanged): repo D:\Claude\edh-lab; max 3 builder/reviewer agents; models/effort per ORCHESTRATOR §5; builders create `t/<id>` from `origin/main` (fetch first), never reuse old worktrees; a different agent reviews every task (opus/high for sim/rules/stats/workflow/security logic, sonnet/medium otherwise); after CHANGES re-review via SendMessage to the same reviewer; UI tasks: reviewer READS ALL screenshots (avg >= 8, none < 7). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: start `cd apps/web && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab ./node_modules/.bin/vite preview --port <P> --strictPort` in background, `PW_PORT=<P> PW_CHANNEL=chrome ./node_modules/.bin/playwright test e2e/<spec>`. Merge reviewed branches in the main checkout (--no-ff); push only when check, test, build ALL pass (chain with &&; `pull --rebase` flattens merge commits, avoid). Run `pnpm exec biome format --write ops docs` before committing. NEVER `gh run watch` (poll `gh run view` in a sleep loop). workflow_dispatch with big inputs: write {ref,inputs} JSON and `gh api repos/{owner}/{repo}/actions/workflows/<f>/dispatches --input file`. Owner chats with the session: answer briefly.

## Done in session 16 (all on main, CI green at 5f118f8)

T-121c role-group variants, T-121d structural variants, T-130 PWA, T-131 weekly audit, T-132 onboarding. Pantlaza lands run 47735635229 inconclusive (docs/optimiser-notes.md). e2e blocks service workers except pwa.spec.ts. audit-weekly copies data into apps/web/.svelte-kit/output/client/data (what vite preview serves). First real audit 47756385116: 12 routes perf 44-73.

## In flight

Nothing: no agents, runs or unmerged branches from this session.

## Start here

Owner asked (2026-12-07) for T-133 to be done in this new session. Card in ops/TASKS.md.

## Next

1. T-133 (perf of data-loading routes) is the next task and the P6 gate: build in a worktree from origin/main, opus/high builder, opus/high reviewer; verify with a new audit-weekly run.
2. Optional: Optimiser page uses group variants (T-121c nits: guard in groupSwaps for shared in/out card; 60k request-size test on --groups path; docs sentence on sequential upgrader scoring).
3. Backlog: nits from T-121 reviews (decidedBy hardcodes alpha 0.05 in model.ts; no screenshot of a score-decided card), T-110 clock-rule threshold nit; T-095 nits; flaky e2e pod.spec 390 light; rank perf test flake; Mishra's Bauble/Coiling Oracle/Mystic Confluence models; T-100 nits; tune.test.mjs does not assert policy options; optimise-gate imports apps/web optimise/model.ts (keep type-only imports there).

## Later (owner idea, not scheduled)

Shared pod table with invite links and assisted rules: see docs/future-pod-table.md. Write cards after T-133.

## Needs you (owner)

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs; (secret CLAUDE_CODE_OAUTH_TOKEN is now set).

## Auto-handoff

At ~180k context (between tasks, no builders in flight): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format, commit, push. No session-start tool exists: say so in the final message so the owner starts the next session.

# Handoff (local orchestrator, 2026-12-07, session 15 -> 16) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules (unchanged): repo D:\Claude\edh-lab; max 3 builder/reviewer agents; models/effort per ORCHESTRATOR §5; builders create `t/<id>` from `origin/main` (fetch first), never reuse old worktrees; a different agent reviews every task (opus/high for sim/rules/stats/workflow/security logic, sonnet/medium otherwise); after CHANGES re-review via SendMessage to the same reviewer; UI tasks: reviewer READS ALL screenshots (avg >= 8, none < 7). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: start `cd apps/web && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab ./node_modules/.bin/vite preview --port <P> --strictPort` in background, `PW_PORT=<P> PW_CHANNEL=chrome ./node_modules/.bin/playwright test e2e/<spec>`. Merge reviewed branches in the main checkout (--no-ff); push only when check, test, build ALL pass (chain with &&; `pull --rebase` flattens merge commits, avoid). Run `pnpm exec biome format --write ops docs` before committing. NEVER `gh run watch` (poll `gh run view` in a sleep loop). workflow_dispatch with big inputs: write {ref,inputs} JSON and `gh api repos/{owner}/{repo}/actions/workflows/<f>/dispatches --input file`. Owner chats with the session: answer briefly.

## Done this session (all on main)

T-117 tuned-goldfish-policy UI (Tuned play panel + toggle, runBatch/worker policy), T-118 headless optimise request script, T-099 Gate P5 script (PENDING until real run), T-119 AI-report rotation double count, T-120 deflaked throughput test, T-115 Gate P7 script (PASSED: AI1 closed by STOP, AI2 5/6 policies). T-110 closed: forge-ai-experiment run 47608250989 gave decision STOP (no profile / -mc detectable at 14.8 points; -mc 1.64x slower), recorded in docs/forge-ai-notes.md; T-111/T-112/T-114 dropped. policy-tune run 47610748552 published 6 policy files to `data`.

## Done in session 14

T-121 cards written (TASKS.md). T-121a merged: goldfish pre-filter (core prefilter.ts, Optimiser page + optimise-request.mjs --prefilter, meta.goldfish in requests). T-121b merged: placements parsed from the Forge log, per-arm placeSum/placeSumSq, Welch score test in judge (Holm with win tests), plan = larger of the two needs (1,256/1,520/1,784 games per deck for 1/2/4 variants); gate script still plans win-only. Docs: docs/optimiser-notes.md.

## In flight

forge-nightly run 47715230944 (dispatched 2026-12-07 00:16 local, real optimise, Edgar Markov weakened vs restored variants made with `optimise-request.mjs --prefilter`, 2,184 games, request in scratch, goldfish deltas under meta.goldfish: restore-all -0.98, half -0.62, rest -0.37). When done, read forge/optimise-*.json.gz on `data`; compare win/score deltas with goldfish deltas; record in docs/optimiser-notes.md. T-116 merged (session 15).

## Next

1. Run a real optimise (Actions, e.g. optimise-request.mjs --prefilter, then forge-nightly) to get real effect sizes and check goldfish delta vs Forge delta (meta.goldfish) and the placement score gain. Then finish the T-121c card (single swaps, successive halving, sequential stopping, alpha spending across rounds) and T-121d.
2. T-116 guide uses policy facts (todo). Check docs/PLAN.md roadmap for the next phase.
3. Backlog: nits from T-121 reviews (decidedBy hardcodes alpha 0.05 in model.ts; no screenshot of a score-decided card), T-110 clock-rule threshold nit; T-095 nits; flaky e2e pod.spec 390 light; rank perf test flake; Mishra's Bauble/Coiling Oracle/Mystic Confluence models; T-100 nits; tune.test.mjs does not assert policy options; optimise-gate imports apps/web optimise/model.ts (keep type-only imports there).

## Needs you (owner)

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs; (secret CLAUDE_CODE_OAUTH_TOKEN is now set).

## Auto-handoff

At ~180k context (between tasks, no builders in flight): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format, commit, push. No session-start tool exists: say so in the final message so the owner starts the next session.

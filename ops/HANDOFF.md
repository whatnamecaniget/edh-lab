# Handoff (local orchestrator, 2026-12-08, session 18 -> 19) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules (unchanged): repo D:\Claude\edh-lab; max 3 builder/reviewer agents; models/effort per ORCHESTRATOR §5; builders create `t/<id>` from `origin/main` (fetch first), never reuse old worktrees; a different agent reviews every task (opus/high for sim/rules/stats/workflow/security logic, sonnet/medium otherwise); after CHANGES re-review via SendMessage to the same reviewer; UI tasks: reviewer READS ALL screenshots (avg >= 8, none < 7). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: start `cd apps/web && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab ./node_modules/.bin/vite preview --port <P> --strictPort` in background, `PW_PORT=<P> PW_CHANNEL=chrome ./node_modules/.bin/playwright test e2e/<spec>`. Merge reviewed branches in the main checkout (--no-ff); push only when check, test, build ALL pass (chain with &&; `pull --rebase` flattens merge commits, avoid). Run `pnpm exec biome format --write ops docs` before committing. NEVER `gh run watch` (poll `gh run view` in a sleep loop). workflow_dispatch with big inputs: write {ref,inputs} JSON and `gh api repos/{owner}/{repo}/actions/workflows/<f>/dispatches --input file`. Owner chats with the session: answer briefly.

## Done in session 18

T-134 merged (ffbc829), data published, audit 47920048715: 0 high, card-data routes 88-94. T-135 (flaky tests) merged (7c1aa36). Pod table cards T-140..T-143 written, status blocked until the owner says yes.

## Next

1. Check CI on 7c1aa36 (ci-status:latest.json).
2. T-136 (card in TASKS.md).
3. If the owner approves the pod table: set T-140..T-143 to todo, start T-140.
4. Optional: Optimiser page uses group variants (T-121c nits).
5. Backlog: T-133/T-134 nits in STATE.md; T-121 review nits (decidedBy hardcodes alpha 0.05; no screenshot of a score-decided card); T-110, T-095, T-100 nits; Mishra's Bauble/Coiling Oracle/Mystic Confluence models; tune.test.mjs policy options; optimise-gate type-only imports.

## Needs you (owner)

Pod table go-ahead; F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs.

## Auto-handoff

Hand off right after any large task closes (do not start the next one if context is already big). Update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format, commit, push. No session-start tool exists: tell the owner to start the next session.

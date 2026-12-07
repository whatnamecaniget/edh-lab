# Handoff (local orchestrator, 2026-12-07, session 17 -> 18) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules (unchanged): repo D:\Claude\edh-lab; max 3 builder/reviewer agents; models/effort per ORCHESTRATOR §5; builders create `t/<id>` from `origin/main` (fetch first), never reuse old worktrees; a different agent reviews every task (opus/high for sim/rules/stats/workflow/security logic, sonnet/medium otherwise); after CHANGES re-review via SendMessage to the same reviewer; UI tasks: reviewer READS ALL screenshots (avg >= 8, none < 7). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: start `cd apps/web && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab ./node_modules/.bin/vite preview --port <P> --strictPort` in background, `PW_PORT=<P> PW_CHANNEL=chrome ./node_modules/.bin/playwright test e2e/<spec>`. Merge reviewed branches in the main checkout (--no-ff); push only when check, test, build ALL pass (chain with &&; `pull --rebase` flattens merge commits, avoid). Run `pnpm exec biome format --write ops docs` before committing. NEVER `gh run watch` (poll `gh run view` in a sleep loop). workflow_dispatch with big inputs: write {ref,inputs} JSON and `gh api repos/{owner}/{repo}/actions/workflows/<f>/dispatches --input file`. Owner chats with the session: answer briefly.

## Done in session 17

T-133 merged (fd378c4), CI green. Gate P6 PASSED: audit 47907642128 has 0 high; 8 card-data routes at 80-83 (target 90).

## In flight: T-134 (shrink card data)

- Branch t/T-134 at b2ce732 (worktree D:\Claude\wt\T-134), not pushed or merged.
- Opus/high review was running at handoff. Verdict goes to D:\Claude\wt\T-134-review.md. If that file is missing, dispatch a new reviewer (check old-app/new-data compatibility and every workflow that publishes or copies data).
- Builder's design: new cards.v2.json.gz (leg as 13-letter string); cards.json.gz still published; meta.json adds cardsFile. Raw 27.9 -> 19.1 MB, gzip only -6%.
- On APPROVE: merge, check/test/build, push, run data-nightly from main (app switches only then), then audit-weekly; mark T-134 done. On CHANGES: new sonnet/medium builder with the list.

## Next

1. Finish T-134.
2. Write cards for the shared pod table (docs/future-pod-table.md, owner idea).
3. Optional: Optimiser page uses group variants (T-121c nits).
4. Backlog: T-133 nits in STATE.md; T-121 review nits (decidedBy hardcodes alpha 0.05; no screenshot of a score-decided card); T-110, T-095, T-100 nits; flaky e2e (pod.spec 390 light) and rank perf test; Mishra's Bauble/Coiling Oracle/Mystic Confluence models; tune.test.mjs policy options; optimise-gate type-only imports.

## Needs you (owner)

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs.

## Auto-handoff

Hand off right after any large task closes (do not start the next one if context is already big). Update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format, commit, push. No session-start tool exists: tell the owner to start the next session.

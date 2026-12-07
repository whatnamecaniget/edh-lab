# Handoff (local orchestrator, 2026-12-07, session 15 -> 16) — read this first, then ops/STATE.md, ops/TASKS.md

Local rules (unchanged): repo D:\Claude\edh-lab; max 3 builder/reviewer agents; models/effort per ORCHESTRATOR §5; builders create `t/<id>` from `origin/main` (fetch first), never reuse old worktrees; a different agent reviews every task (opus/high for sim/rules/stats/workflow/security logic, sonnet/medium otherwise); after CHANGES re-review via SendMessage to the same reviewer; UI tasks: reviewer READS ALL screenshots (avg >= 8, none < 7). Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: start `cd apps/web && MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab ./node_modules/.bin/vite preview --port <P> --strictPort` in background, `PW_PORT=<P> PW_CHANNEL=chrome ./node_modules/.bin/playwright test e2e/<spec>`. Merge reviewed branches in the main checkout (--no-ff); push only when check, test, build ALL pass (chain with &&; `pull --rebase` flattens merge commits, avoid). Run `pnpm exec biome format --write ops docs` before committing. NEVER `gh run watch` (poll `gh run view` in a sleep loop). workflow_dispatch with big inputs: write {ref,inputs} JSON and `gh api repos/{owner}/{repo}/actions/workflows/<f>/dispatches --input file`. Owner chats with the session: answer briefly.

## Done in session 16

T-121d merged: core structural.ts (lands +-2, ramp/removal/draw +-3), optimise-request.mjs --structural (--only, --keep, size-limit drop into notSent), docs. Goldfish deltas on 30 archetypes are small (median 0.05-0.17 turns; largest -0.66 Pantlaza ramp+3), so one night is mostly inconclusive; send one pair (lands -2/+2) at a time. Nits: docs say "-" variants rank last (not always: removal-3), --only silently ignored without --structural, landsFewer fallback paths untested, plus-variants share the same cut cards.

T-121c reworked (swap groups by role, not single swaps) and merged: core groups.ts (proposeGroupVariants), optimise-request.mjs --groups, docs/optimiser-notes.md "Role groups". Reviewed opus/high, APPROVE. Finding: on the 30 archetype decks groups are only 1-5 swaps (need ~6+ to be worth a night); owner decks with a collection give 1-8 and an all-group of 11-23. Optimiser.svelte still uses proposeVariants (UI not changed).

## Done earlier (sessions 14-15)

T-117/118/099/119/120/115/110 (STOP)/116, T-121a goldfish pre-filter, T-121b placement score; forge-nightly 47715230944 analysis in docs/optimiser-notes.md.

## In flight

forge-nightly run 47735635229 (dispatched 2026-12-07 02:26Z, ~1h40m): Pantlaza, --structural --only lands-2,lands+2, 2400 games. Goldfish: lands+2 delta -0.45 (rank 1), lands-2 +0.15. Fetch results from `data` branch (forge/optimise-*.json.gz) and add a "Structural run" section to docs/optimiser-notes.md comparing goldfish rank vs Forge rank.

## Next

1. Real run: forge-nightly with `--structural --only lands-2,lands+2` on a deck other than Edgar Markov (dispatch via JSON file + gh api); record goldfish rank vs Forge rank in docs/optimiser-notes.md. Phase 8 cards are otherwise done; check docs/PLAN.md for P6 polish/hardening gate (weekly audit) next.
2. Optional: Optimiser page uses group variants (T-121c nits: guard in groupSwaps for shared in/out card; 60k request-size test on --groups path; docs sentence on sequential upgrader scoring).
3. Backlog: nits from T-121 reviews (decidedBy hardcodes alpha 0.05 in model.ts; no screenshot of a score-decided card), T-110 clock-rule threshold nit; T-095 nits; flaky e2e pod.spec 390 light; rank perf test flake; Mishra's Bauble/Coiling Oracle/Mystic Confluence models; T-100 nits; tune.test.mjs does not assert policy options; optimise-gate imports apps/web optimise/model.ts (keep type-only imports there).

## Needs you (owner)

F6 live Cardmarket Wants import; Lutri override source URL; T-029 sample CSVs; (secret CLAUDE_CODE_OAUTH_TOKEN is now set).

## Auto-handoff

At ~180k context (between tasks, no builders in flight): update this file (<40 lines), STATE.md, TASKS.md, release lock, biome format, commit, push. No session-start tool exists: say so in the final message so the owner starts the next session.

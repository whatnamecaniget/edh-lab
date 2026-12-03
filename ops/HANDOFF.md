# Handoff (local orchestrator, 2026-12-03) — read this first, then ops/STATE.md, ops/TASKS.md

Local session rules: repo cloned at D:\Claude\edh-lab; no add_repo/fire_trigger; max 3 builder/reviewer agents; models/effort per ORCHESTRATOR §5; owner checks in daily. Windows quirks: `pnpm check` is red locally (CRLF + Biome 2.6 vs 2.0 config) — Linux CI is the truth; Playwright webServer fails on `BASE_PATH=` — build with `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`, run `vite preview --port 4173` in apps/web, then `PW_CHANNEL=chrome pnpm --filter web exec playwright test`; a stale vite preview (node, port 4173) may still be running — stop it. Worktrees live in .claude/worktrees (gitignored).

## Done (on main)
T-031 JSONL bulk fix, T-013 data loader, T-019 design system (+T-020, T-026), T-033 weekly data fixes (+T-027), T-032 Lighthouse perf (local 99; Windows lighthouse script fixed).
Live: data-nightly and data-weekly green; `data` branch has cards/prints/combos(10k)/roles(14 tags)/overrides/rules/metas; site serves /data/.

## In flight
- T-015 (collection store/import/backup): branch `t/T-015`, APPROVED by reviewer (avg 7.9). Builder agent a1ffc25b50cf3f3e7 is making two small fixes (centre Dialog.svelte; DataGate error state styling) then reports a hash. Then: integrator (haiku/low) merges `--no-ff`, runs checks, pushes. Mark T-015 done.
- CI run for the T-032 merge (42c6133): check `git fetch origin ci-status --depth 1; git show origin/ci-status:latest.json` — expect ok:true (perf ≥ 90). If still red, T-008 is not done.

## Next 3 actions
1. Finish T-015 merge; verify CI ok:true; then close T-008 (record Phase 0 gate: preview URL live with data, CI green) in STATE.md.
2. T-016 (collection browser) and T-018 (deck check) — cards in TASKS.md, deps now met (T-015, T-019, T-013). They touch disjoint paths: run both builders in parallel; wrap pages in <DataGate>; reviewers must do the visual review (screens avg ≥ 8, none < 7).
3. Follow-ups T-021..T-030 (T-020, T-026, T-027 done): T-021 haiku (playwright CHROME_PATH, ci.yml scope contents:write), T-022 haiku (47+ Biome warnings), T-023 (reversible_card: 92 printings dropped; new layouts front_card/prepare/host), T-024, T-025, T-028, T-029, T-030 (partly done in T-033). Add: T-034 DataGate/Dialog polish if not done in T-015; 'Gate P1' F1–F3 check after T-016/T-018.

## Notes
- Integrator agents sometimes rebase away merge commits; instruct `git pull --no-rebase`.
- Reviewer follow-up not yet tasked: add test for HTTP-date Retry-After (data); weekly combos cap MAX_COMBOS=10k.
- Update STATE.md "Needs you": nothing blocking; mention Node 20 action deprecation warnings (non-blocking).

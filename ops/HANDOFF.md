# Handoff (local orchestrator, 2026-12-04, session 2 → 3) — read this first, then ops/STATE.md, ops/TASKS.md

Local session rules: repo at D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; worktrees in .claude/worktrees (gitignored); a different agent reviews every task (opus/high for rules fidelity); UI tasks need visual review (avg ≥ 8, none < 7). Owner feedback (memory): ALWAYS auto-handoff at large context (~180k), unprompted — see Auto-handoff below.
Windows: `pnpm check` is green locally (.gitattributes eol=lf; if files are CRLF run `git rm --cached -r -q . && git reset --hard`). Build with `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: `vite preview --port <PORT> --strictPort` in apps/web then `PW_PORT=<PORT> PW_CHANNEL=chrome pnpm --filter web exec playwright test` (distinct port per agent). Integrator agents (haiku/low): `git pull --no-rebase`, check exit codes (pipefail), run `pnpm install && pnpm check && pnpm test && node --test "scripts/**/*.test.mjs" && build`, push. Run `pnpm exec biome format --write ops` before pushing ops/*.md (CI check fails on unformatted ops files).
CI gotcha: every push to main cancels the in-progress CI run; batch ops pushes and wait for `ci-status` latest.json sha == HEAD (background until-loop on `git fetch origin ci-status --depth 1`) before judging. CI ok:true (perf 100, a11y 100) since 65e2db5.

## Done on main

Phase 0 gate passed (T-008). Phase 1: T-010..T-019, T-021, T-023..T-025, T-028, T-030..T-036, T-040 (EDHREC weekly cache; real weekly run OK, edhrec.json.gz 2.57 MB on data).

## In flight

- t/T-037 Gate P1 verification: builder FINISHED, commit 726c3dc on branch t/T-037 (not merged, not reviewed). Report: F1–F3 all PASS; 77 reference queries, 68 identical, 9 data-limited diffs (back-face pow/tou/loy, flavor names, per-printing price/set, r:mythic/is:reprint); search fixes in packages/core/src/search (o: ignores reminder text, ~ forms, DFC colour/m:, is:vanilla etc.); docs/gate-p1.md; env-gated reference.test.ts + scripts/gate/*. NEXT: spawn a different reviewer (sonnet/medium, verify search fixes did not regress and the suite is hermetic), then integrator, then record "Gate P1 passed" in STATE.md. Follow-ups: add pow/tou/loy to CardFace (data schema bump); per-printing set/rarity/price search; confirm e2e windowing + Lighthouse/axe on ci-status after merge.

## Next

1. T-037 → Gate P1 → Phase 2 (cards T-040..T-047 in TASKS.md): T-041 ranker (opus/high, deps T-040 ✓) and T-043 deck builder (opus/high) can start in parallel (disjoint paths packages/core/src/rank vs build — but T-043 depends on T-041; start T-041 first, T-042 UI after); T-047 pod (sonnet) is independent (dep T-018 ✓) — start alongside T-041.
2. Skipped: T-022 (4 css warnings left), T-029 needs owner CSV exports.

## Notes

- Needs you (STATE.md): Lutri override `source` URL; T-029 sample CSV exports.
- Reviewer follow-ups not tasked: HTTP-date Retry-After test; weekly retries may be 429s (T-030 logs them in the next weekly log); bracketTag letters (E/S/R/O/P/C) undocumented; 903.11a name-clash companion check not implemented; optional data-weekly.yml hardening (step timeout 50 + publish `!cancelled()`) if weekly runtime grows.

## Auto-handoff (owner request — ALWAYS do it)

When context nears ~180k tokens (and no agent is mid-merge): update this file (<40 lines), STATE.md, TASKS.md, release lock (ops/LOCK.json heartbeat "released"), format ops (biome), commit + push; then start the next orchestrator with `mcp__ccd_session__start_session` (ToolSearch `select:mcp__ccd_session__start_session`): initiation "user_asked", context "fresh", cwd = this repo, brief = "You are the EDH Lab orchestrator (local). Read CLAUDE.md, ops/HANDOFF.md, ops/STATE.md, ops/TASKS.md, ops/ORCHESTRATOR.md and continue per HANDOFF.md. Same local rules: max 3 agents, §5 model table, worktrees, work autonomously, auto-handoff at ~180k context by repeating this procedure." Then end your session.

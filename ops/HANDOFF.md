# Handoff (local orchestrator, 2026-12-03, session 2) — read this first, then ops/STATE.md, ops/TASKS.md

Local session rules: repo at D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; worktrees in .claude/worktrees (gitignored); a different agent reviews every task (opus/high for rules fidelity); UI tasks need visual review (avg ≥ 8, none < 7).
Windows: `pnpm check` is green locally (.gitattributes eol=lf; if files are CRLF run `git rm --cached -r -q . && git reset --hard`). Build with `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: `vite preview --port <PORT> --strictPort` in apps/web then `PW_PORT=<PORT> PW_CHANNEL=chrome pnpm --filter web exec playwright test` (use distinct ports per agent). Integrator agents: `git pull --no-rebase`, check exit codes, don't pipe through tail.
CI gotcha: every push to main cancels the in-progress CI run; batch doc pushes and wait for `ci-status` latest.json sha == HEAD (poll with a background until-loop) before judging. CI is ok:true (perf 100, a11y 100) since 65e2db5; publish job (T-021) verified.

## Done on main this session

T-034, T-018, T-016, T-028, T-023, T-035, T-024, T-021, T-025, T-030; T-008 closed (Phase 0 gate passed). Data nightly re-run confirmed real data: 35,129 cards, no front_card.

## In flight (builders on branches, not yet reviewed/merged)

- t/T-037 Gate P1 F1–F3 verification + 50 reference-query suite (docs/gate-p1.md) — sonnet
- t/T-040 EDHREC weekly cache (data) — sonnet
- t/T-036 re-cite CR 100.6 legality labels (core) — sonnet
  Each: take hand-back, spawn a different reviewer (T-036 → opus/high), then haiku integrator merges, then mark done in TASKS.md/STATE.md.

## Next

1. After T-037 passes: record Gate P1 PASS in STATE.md (Phase 2 cards are already in TASKS.md: T-040..T-047).
2. Phase 2 order: T-040 → T-041 (ranker, opus/high) → T-042 UI; T-043 (builder, opus/high) → T-044 UI → T-045/T-046; T-047 pod. After Phase 2 write Phase 3 (goldfish F7) cards from docs/PLAN.md.
3. Skipped: T-022 (only 4 Biome css warnings left; do if idle), T-029 needs owner exports (listed under Needs you).

## Notes

- Reviewer follow-ups not tasked: HTTP-date Retry-After test (data); weekly retries may be 429s — next weekly run logs them (T-030) → check logs, maybe raise Scryfall gap; bracketTag letters (E/S/R/O/P/C) meaning undocumented.
- Needs you (STATE.md): Lutri override `source` URL; T-029 sample CSV exports.

## Auto-handoff (owner request)

When context nears ~180k tokens (and no agent is mid-merge): update this file (<40 lines), STATE.md, TASKS.md, release lock (ops/LOCK.json heartbeat "released"), commit + push; then start the next orchestrator with `mcp__ccd_session__start_session` (ToolSearch `select:mcp__ccd_session__start_session`): initiation "user_asked", context "fresh", cwd = this repo, brief = "You are the EDH Lab orchestrator (local). Read CLAUDE.md, ops/HANDOFF.md, ops/STATE.md, ops/TASKS.md, ops/ORCHESTRATOR.md and continue per HANDOFF.md. Same local rules: max 3 agents, §5 model table, worktrees, work autonomously, auto-handoff at ~180k context by repeating this procedure." Then end your session.

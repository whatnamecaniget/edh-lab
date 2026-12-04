# Handoff (local orchestrator, 2026-12-04, session 3 → 4) — read this first, then ops/STATE.md, ops/TASKS.md

Local session rules: repo at D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; worktrees in .claude/worktrees (gitignored); a different agent reviews every task (opus/high for rules/ranking logic); UI tasks need visual review (avg ≥ 8, none < 7). Owner feedback (memory): ALWAYS auto-handoff at large context (~180k), unprompted — see Auto-handoff below.
Windows: `pnpm check` green locally. Build with `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: start `vite preview --port <PORT> --strictPort` in apps/web AFTER the build (it caches its file list — restart after every rebuild), then `PW_PORT=<PORT> PW_CHANNEL=chrome pnpm --filter web exec playwright test --workers=2` (distinct port per agent; 4322 has a stale leftover server). Always run the WHOLE e2e suite (neighbouring specs broke CI once). Integrator agents (haiku/low): `git pull --no-rebase`, pnpm install + check + test + `node --test "scripts/**/*.test.mjs"` + build (+ full e2e for UI), push. Run `pnpm exec biome format --write ops` before pushing ops/*.md. No python on this machine (use node scripts for edits).
CI gotcha: every push to main cancels the in-progress CI run; batch pushes, then wait for `ci-status` latest.json sha == HEAD (background until-loop on `git fetch origin ci-status --depth 1`). CI ok:true (perf 100, a11y 100, axe 0) at a0e2bd1.

## Done on main (this session)

T-037 Gate P1 passed; T-041 ranker; T-042 commanders page; T-043 deck builder core; T-044 deck builder page (adds @observablehq/plot); T-045 upgrader core; T-047 pod mode; T-048 search warning tests; pod e2e CI fix; roles.json now shipped to site. HEAD ≈ a66a811 (T-044 merge ac52d3b + ops). CI for ac52d3b not yet judged.

## In flight (both agents died on the 5-hour usage limit, nothing committed)

- T-046 upgrader page (sonnet/medium + visual review): partial UNCOMMITTED work in worktree .claude/worktrees/agent-ad66dff35366e3fe9 (only apps/web/src/lib/upgrade/ so far). Card in TASKS.md. Restart a builder (fresh worktree is fine; reuse the partial files if useful). UI must show the "Cardmarket Wants format is unverified" caveat.
- T-049 polish/nits (sonnet/medium): partial UNCOMMITTED edits in .claude/worktrees/agent-a83edb90ba94becbf (deckbuild export.ts + test, core upgrade export.ts/upgrade.ts + test). Card items 1–7 in TASKS.md (price guard, CRLF CSV, Moxfield blank line after commander, collapsible groups/compact view on deck builder page, ranker combo ties 0.57, BUILDER_READY=true, dialog header at 390px, loader dedupe). Take over those worktrees or restart; then review (sonnet; opus/high for the ranker part) and integrate. T-046 and T-049 both touch routes/decks (tiny link edit) → trivial merge.

## Next

1. Finish T-046 + T-049 (build → review incl. visual → integrator with full e2e). Then wait for ci-status on the final HEAD; fix red first.
2. Phase 2 gate (plan §Roadmap F4–F6, F8): verify done-when checks with evidence in docs/gate-p2.md (reviewer sonnet/medium), visual avg ≥ 8 on new screens, then write Phase 3 cards (goldfish sim etc., see docs/PLAN.md) with the writing-plans skill.
3. Skipped: T-022 (4 css warnings), T-029 needs owner CSV exports (Needs you in STATE.md).

## Notes

- Needs you (STATE.md): Lutri override `source` URL; T-029 sample CSV exports. Unverified external formats: Cardmarket Wants, Archidekt export bracket syntax.
- Follow-ups not tasked: pow/tou/loy in CardFace + per-printing set/rarity/price search (data schema bump); partner pairs not ranked (CR 903.3c); 903.11a name-clash check; HTTP-date Retry-After test; optional data-weekly.yml hardening.

## Auto-handoff (owner request — ALWAYS do it)

When context nears ~180k tokens (and no agent is mid-merge): update this file (<40 lines), STATE.md, TASKS.md, release lock (ops/LOCK.json heartbeat "released"), format ops (biome), commit + push; then start the next orchestrator with `mcp__ccd_session__start_session` (ToolSearch `select:mcp__ccd_session__start_session`): initiation "user_asked", context "fresh", cwd = this repo, brief = "You are the EDH Lab orchestrator (local). Read CLAUDE.md, ops/HANDOFF.md, ops/STATE.md, ops/TASKS.md, ops/ORCHESTRATOR.md and continue per HANDOFF.md. Same local rules: max 3 agents, §5 model table, worktrees, work autonomously, auto-handoff at ~180k context by repeating this procedure." Then end your session.

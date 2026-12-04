# Handoff (local orchestrator, 2026-12-04, session 4 → 5) — read this first, then ops/STATE.md, ops/TASKS.md

Local session rules: repo at D:\Claude\edh-lab; max 3 builder/reviewer agents (integrators don't count); models/effort per ORCHESTRATOR §5; agents use `isolation: "worktree"` (a PreToolUse hook blocks Edit/Write inside OTHER sessions' worktrees — never reuse old worktrees; give a fresh builder a patch if you need to carry partial work); a different agent reviews every task (opus/high for rules/ranking/data logic); UI tasks need visual review (avg ≥ 8, none < 7). Owner feedback (memory): ALWAYS auto-handoff at large context (~180k), unprompted.
Windows: build `MSYS_NO_PATHCONV=1 BASE_PATH=/edh-lab pnpm build`; Playwright: `vite preview --port <PORT> --strictPort` in apps/web AFTER the build (restart after every rebuild), `PW_PORT=<PORT> PW_CHANNEL=chrome pnpm --filter web exec playwright test --workers=2`; always the WHOLE e2e suite; distinct port per agent (4331–4341 used; kill stale servers with Get-NetTCPConnection + Stop-Process on the pid). Delete apps/web/test-results before `pnpm check` (biome now ignores it too). Integrator = haiku/low (merge --no-ff, install+check+test+scripts tests+build (+full e2e if apps/web changed), push). `pnpm exec biome format --write ops` before committing ops. No python.

## !! PUSH BLOCKED

Active gh account flipped to Syberialist → `git push` 403. Do NOT switch accounts yourself; check `gh auth status` first (the owner may have switched back); if still wrong, keep working locally and keep "Needs you" in STATE.md. Local main is ahead of origin/main by ≥ 4 commits (T-064 merge f69588e + ops). Once the account is right: `git push origin main`, then wait for ci-status latest.json sha == HEAD (CI last judged green at 21e185c: perf 100, a11y 100, axe 0) and fix red first.

## Done this session (all on main, ≤ f69588e)

T-046 upgrader page, T-049 polish/nits, T-061 partner-pair EDHREC data (listing "A // B" entries → pair keys), T-062 ranker colour coverage + price cap (floor 0.1), T-063 role counts (lands separate), T-064 partner pairs in UI. Gate P2 evidence in docs/gate-p2.md (F5/F8 pass; F4 failed → fixed by T-062; F6 partial: Cardmarket Wants format unverified).

## In flight

- T-065 (colour coverage UI): built on branch t/T-065 (af778ef, based on local main, e2e 240/240, builder visual ≈ 8). NEEDS: sonnet/medium review incl. visual (screenshots in D:\Temp\claude\s\656146030784\scratchpad\shots\commanders-coverage-*), then integrator. Note: pair coverage counts the pair's other owned cards but not its own commanders.

## Next

1. Review + merge T-065 (above). 2. Re-run Gate P2 verification quickly (re-run `p2-real` real-data test with EDH_DATA_DIR from `git fetch origin data --depth 1`; update docs/gate-p2.md: F4 PASS after T-062 with an opus re-review verdict; F6 remains partial, Wants format needs one live import by the owner → Needs you). Gate passed → move docs/phase3-cards-draft.md (T-050..T-060, goldfish sim; wave plan inside) into ops/TASKS.md (check no id clash: T-061..T-065 are taken, Phase 3 uses T-050..T-060) and start wave 1 (T-050, T-053, opus/high). 3. After merge, wait for CI on the final HEAD (once pushed).

## Notes

- Needs you (STATE.md): gh account/push; Lutri override `source` URL; T-029 sample CSV exports; unverified external formats (Cardmarket Wants, Archidekt bracket syntax, Moxfield blank-line rule).
- Follow-ups not tasked: pow/tou/loy + per-printing set/rarity/price search (data schema bump); 903.11a name-clash check; free-swaps e2e fixture on upgrader page (T-046 nit); owned-commander weighting (F4 gap 1 in gate-p2); pair+companion in builder; optional data-weekly.yml hardening. The first weekly data run after T-061 should be checked for `pairsFromListing` ≈ 10 in the log.

## Auto-handoff (owner request — ALWAYS do it)

When context nears ~180k tokens (and no agent is mid-merge): update this file (<40 lines), STATE.md, TASKS.md, release lock (ops/LOCK.json heartbeat "released"), biome format ops, commit + push; then start the next orchestrator with `mcp__ccd_session__start_session` (ToolSearch `select:mcp__ccd_session__start_session`): initiation "user_asked", context "fresh", cwd = this repo, brief = "You are the EDH Lab orchestrator (local). Read CLAUDE.md, ops/HANDOFF.md, ops/STATE.md, ops/TASKS.md, ops/ORCHESTRATOR.md and continue per HANDOFF.md. Same local rules: max 3 agents, §5 model table, worktrees, work autonomously, auto-handoff at ~180k context by repeating this procedure. Take the lock in ops/LOCK.json. The active gh account must be whatnamecaniget; if a push returns 403, tell the user instead of switching accounts yourself." Then end your session.

# Handoff (swarm session, 2026-12-15 morning; owner asleep)

All of Phase 8b is on main (see the Phase 8b list in ops/TASKS.md). No agents are running. Worktrees of finished agents remain in .claude/worktrees (safe to remove).

What exists: rules-enforced Commander table: packages/core/src/engine (+ rules/*, table/), bots (engine.bots), session layer (apps/web/src/lib/table/session, engine adapter apps/web/src/lib/table/engine), UI at /lab/table. Brackets updated (T-170), builder fixes (T-173), validation (T-178).

Check first next session: 1) CI on main after the last push (c3acb24b: includes the new /lab/table route in screenshots/axe/Lighthouse: perf >= 90, a11y >= 95 are required); 2) data-nightly/weekly runs dispatched 2026-12-15 finished (Game Changers 59, Spellbook requirements); 3) visual re-review of /lab/table (open T-181).

Next, in order: T-181 visual re-review and fixes; T-182 engine gaps B/C; T-184 dedicated scry/search/may screens; real playtest with the owner's group, then collect gaps; T-183 effects coverage; T-185 spectators/host transfer; T-186 Forge cross-check.

Gotchas: shallow clone; run `pnpm exec biome check --write` before pushing (docs/ops/test files are format-checked; rules/index.ts exports sorted); Windows Playwright: PW_CHANNEL=chrome and a hand-started preview (BASE_PATH=/edh-lab vite preview --port N), stop it by PID; rules numbers: use the current CR text (builders used D:\Temp\claude\s\683042612673\scratchpad\cr\cr.txt: mana emptying is 500.5 there); an independent reviewer for every module caught real bugs each time (leaks, hostile input, wrong automation): keep doing that.

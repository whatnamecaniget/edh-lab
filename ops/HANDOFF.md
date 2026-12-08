# Handoff (local orchestrator, session 22 -> 23, 2026-12-08)

Local rules: as in the session 18 handoff (git show 65db881:ops/HANDOFF.md). The PC is the owner's: no artificial load, one heavy agent at a time.

Done: T-153 merged 92e6275 and data published (run 48173121363). T-144 done. CI green on 09ecf7d (perf 98, a11y 100, axe 0). No agents running.

Next:

1. T-154 (opus/high builder, opus/high review): the builder buys expensive cards that make the deck better. Large: card in TASKS.md, includes Forge games in Actions. Start with it alone.
2. Then T-147, T-152 (T-154 may cover part of it), T-150.
3. T-141..T-143 stay blocked. The owner's mobile data test failed (no TURN relay). They asked what a relay account is and have not chosen: free relay account (recommended), send game data over the public Nostr relays (no account), or Wi-Fi only. A friend in another home is also untested.

Gotchas:

- The local clone is shallow: ancestry and "merged" checks lie. Use GIT_SHALLOW_FILE=<empty file> for read-only checks.
- Long synchronous test files fail on CI with 'Timeout calling "onTaskUpdate"' although all tests pass: yield in afterEach (see packages/core/test/upgrade/budget.test.ts).
- In a REPL script, sleep() counts against the 30 s script limit; wait for runs with a shell loop and a long .timeout().
- Kept worktrees: one with uncommitted edits (t/T-049) and five with a commit that is not in main.

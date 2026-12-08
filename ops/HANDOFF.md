# Handoff (local orchestrator, session 21 -> 22, 2026-12-08)

Local rules: as in the session 18 handoff (git show 65db881:ops/HANDOFF.md). The PC is the owner's: no artificial load, one heavy agent at a time.

Done: T-149 merged 2191d4b (follow-ups: T-152). Old agent worktrees removed (owner agreed). No agents running.

Next:

1. Check CI on main in ci-status:latest.json (T-149 changes the builder and upgrader; Lighthouse and screenshots).
2. NEW owner feedback (expensive high-value cards): T-153 (data), then T-154 (builder). While T-153's data run is going, T-144 (small). Then T-147, T-152, T-150.
3. T-141..T-143 stay blocked. The owner's mobile data test failed (no TURN relay). They asked what a relay account is and have not chosen: free relay account (recommended), send game data over the public Nostr relays (no account), or Wi-Fi only. A friend in another home is also untested.

Gotchas:

- The local clone is shallow: ancestry and "merged" checks lie. Use GIT_SHALLOW_FILE=<empty file> for read-only checks.
- Long synchronous test files fail on CI with 'Timeout calling "onTaskUpdate"' although all tests pass: yield in afterEach (see packages/core/test/upgrade/budget.test.ts).
- Kept worktrees: one with uncommitted edits (t/T-049) and five with a commit that is not in main.

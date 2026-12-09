# Handoff (local orchestrator, session 23 -> 24, 2026-12-09)

Local rules: as in the session 18 handoff (git show 65db881:ops/HANDOFF.md). The PC is the owner's: no artificial load, one heavy agent at a time.

Done in session 23: T-155 (pod table relay) merged bc8d685; the owner connected both ways over mobile data through their Metered relay. T-154 (builder buys expensive cards) merged 2c9cee8, CI green (perf 98, a11y 100, axe 0). No agents running.

The owner has read the summary of the T-154 report (docs/upgrade-budget-report.md; Forge: Edgar 25/28/42/33/36 %, Atraxa 22/33/40/26/31 %, Krenko 6/13/13/16/18 % at 0/200/500/1000/2000 EUR; 1000 does worse than 500 for Edgar and Atraxa). They decided: keep the weight near 500 EUR (T-157).

Next:

0. T-157 first (owner chose to hold the expensive weight near its 500 EUR level; it also tests fast mana in Forge; needs T-156 first or its own result files). Owner asked why fast mana does not raise win rate: answered, the T-154 decks have almost none below 2000 EUR.
1. T-141 (opus/high builder, opus/high review), then T-142 (also fixes the relay button wording: the Metered dashboard has "Copy configuration snippet", not an "ICE" button), then T-143 (includes the relay data limit and the host-impersonation guard).
2. T-156 (small: experiment runs overwrote the night's Forge results; check the Forge page after the 04:23 UTC nightly).
3. T-147, T-152 (re-read it against the T-154 report: some points may be covered), T-150.
4. Assist layer, targeting, card scripts (docs/future-pod-table.md; the owner confirmed the list): cards after T-143 and a real game.

Open question to the owner, unanswered: a "Keep this relay" button so a friend who joined can host (would go in T-143).

Gotchas:

- The local clone is shallow: ancestry and "merged" checks lie. Use GIT_SHALLOW_FILE=<empty file> for read-only checks.
- Long synchronous test files fail on CI with 'Timeout calling "onTaskUpdate"' although all tests pass: yield in afterEach (see packages/core/test/upgrade/budget.test.ts).
- In a REPL script, sleep() counts against the 30 s script limit; wait for runs with a shell loop and a long .timeout().
- Do not push ops commits in quick succession: each push cancels the running CI.
- Kept worktrees: one with uncommitted edits (t/T-049) and several with a commit that is not in main (including the finished t/T-154 and t/T-155 worktrees, safe to remove).

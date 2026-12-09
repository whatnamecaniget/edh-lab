# Handoff (local orchestrator, session 23 -> 24, 2026-12-09) — provisional until T-154 closes

Local rules: as in the session 18 handoff (git show 65db881:ops/HANDOFF.md). The PC is the owner's: no artificial load, one heavy agent at a time.

Owner, 2026-12-09: context is big, hand off right after the current task (T-154). Start nothing else in session 23.

Done: T-155 (pod table relay) merged bc8d685, live; the owner connected both ways over mobile data.

In flight: T-154 builder (opus/high), branch t/T-154, worktree .claude/worktrees/agent-aa890f4c9b3f26365.
If the session ended before it reported: check that worktree and the branch, finish with a new builder, do not start over.
Then: opus/high review, merge, and give the owner the report (docs/upgrade-budget-report.md on the branch).
The card holds the owner's points. Also asked of the builder: the report describes the made-up 0 EUR collection.

Next after T-154:

1. T-141, T-142 (also fixes the relay button wording), T-143.
2. Then T-147, T-152 (T-154 may cover part of it), T-150.
3. Assist layer, targeting, card scripts (docs/future-pod-table.md; the owner confirmed the list is complete): cards after T-143 and a real game.

Open question to the owner, unanswered: a "Keep this relay" button so a friend who joined can host (would go in T-143).

Gotchas:

- The local clone is shallow: ancestry and "merged" checks lie. Use GIT_SHALLOW_FILE=<empty file> for read-only checks.
- Long synchronous test files fail on CI with 'Timeout calling "onTaskUpdate"' although all tests pass: yield in afterEach (see packages/core/test/upgrade/budget.test.ts).
- In a REPL script, sleep() counts against the 30 s script limit; wait for runs with a shell loop and a long .timeout().
- Kept worktrees: one with uncommitted edits (t/T-049) and five with a commit that is not in main.

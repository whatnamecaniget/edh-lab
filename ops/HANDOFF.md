# Handoff (swarm session, 2026-12-15 ~05:40; usage limit reached, owner asleep)

Goal: shared pod table plays like a real Commander game with rules enforcement (manual fallback only for unparsed text); also improve builder/rank content. No visuals in this run.

## On main (reviewed by a separate agent each)

T-141 table state; rules modules (namespace `rules`, docs/rules/*.md): combat T-160, turn T-161, mana T-162, sba T-163, setup T-164, targeting T-165, effects parser+interpreter T-166 (45% of top-3000 cards fully parsed; Manual fallback); T-147 combos "Ready" accuracy; T-170 bracket model (docs/bracket-model.md); T-143 session layer (apps/web/src/lib/table/session: host/guest, seat tokens, host-key proof, caps, byte budget; the Playwright table.spec.ts waits for T-142); T-152 big-budget fixes (3 of 60 budget pairs still slower; builds ~200 ms); audits docs/audit/{rules-currency,deck-quality}.md. Data nightly + weekly were dispatched to refresh Game Changers (59) and Spellbook requirements: check they finished.

## Branches/agents still running when the limit hit (may be cut off; their commits are on the branches)

- t/T-171 rules engine (packages/core/src/engine): 2 commits so far (state, intents, setup, turns, casting, combat, SBA, views, trigger runtime stub, scenarios). Needs: fuzz harness, review (opus/high adversarial), merge. Do not merge unreviewed.
- t/T-166b effects coverage push (target >=65% cards, zero mis-parses in self-audit).
- t/T-173 builder fixes from the deck-quality audit (lands after budget, fetchlands, Karsten basics/land count, role minimums, bracket option).
- t/T-150 (branch worktree-agent-abe89db4e8b2fc7c0): review said CHANGES: tab close never prompts (drop the !nav.to guard so type "leave" cancels), add tests for tab close/back, handle external links; rebase on main.

## Next

1. Re-run review on engine, merge; wire effects into the engine runtime (AbilityRuntime) = T-172.
2. Bots (random-legal then heuristic) to fill seats; engine+session 4-player fake-transport test.
3. T-142 table screen (phone first; screenshots/axe) on engine views.
4. Rules-currency audit leftovers: 903.5e deck-construction commander abilities, 903.11a companion check.
5. Update ops/TASKS.md with cards T-160..T-173 (not done: only this file records them) and ops/STATE.md.

Gotchas: shallow clone; run `pnpm exec biome check --write` before pushing (docs/ops files are format-checked; rules/index.ts exports must stay sorted); Windows Playwright needs PW_CHANNEL=chrome and a hand-started preview server (stop it by PID); agents' worktrees are in .claude/worktrees.

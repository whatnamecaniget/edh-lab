# Handoff (swarm session, 2026-12-15 night; owner asleep, wants autonomous work)

Goal (owner): the shared pod table plays as close to a real Commander game as possible, with rules enforcement and a manual fallback only for unparsed text; improve content (rank, builder, brackets); use as much of the budget as needed. Visuals are NOT part of this run.

Merged to main (each reviewed by a separate agent): T-141 table state (packages/core/src/table), rules modules under packages/core/src/rules/<m> exported as the `rules` namespace: combat T-160, turn T-161, mana T-162, sba T-163, setup T-164, targeting T-165; T-147 combos ready-to-play; T-170 bracket model (names, GC limits, fast mana; docs/bracket-model.md). Docs for each: docs/rules/*.md. CR text for citations: any session can download the current Comprehensive Rules; builders used D:\Temp\claude\s\683042612673\scratchpad\cr\cr.txt.

In flight (agents, branches not merged unless listed above):

- T-171 rules engine (packages/core/src/engine, branch t/T-171): ties table + turn + mana + targeting + combat + sba + setup together, ruleMode strict/assist/off, manual-resolution window for unparsed effects, fuzz harness. NEXT: review (opus/high, adversarial), merge, wire effects.
- T-166 oracle-text effect parser + interpreter (rules/effects, branch t/T-166): 45.6% of top-3000 cards parse fully; in review for false positives. After merge: plug into engine runtime (AbilityRuntime) and push coverage up (follow-up builder on top unparsed phrases).
- T-143 session layer (apps/web/src/lib/table/session, branch t/T-143): host/guest protocol, seats+tokens, reconnect, relay byte budget, chat, undo consent.
- T-152 big-budget deck follow-ups (branch t/T-152), T-150 unsaved deck guard (worktree branch worktree-agent-abe89db4e8b2fc7c0, e2e unrun locally; CI runs them).

Next actions after those: T-172 effect runtime into engine; T-173 bot seats (random-legal + heuristic) to fill pods; T-142 table screen on top of engine views (phone first, screenshots/axe per CLAUDE.md); engine+session e2e with 4 FakeTransport players; deck-quality audit of builder output; Forge-vs-engine rules cross-check (log replay); T-166b coverage push.

Gotchas: local clone is shallow; CI on main must stay green (pnpm check includes biome format on docs/ops files: run `pnpm exec biome check --write` before pushing); data nightly dispatched 2026-12-15 to refresh Game Changers (59); rules module exports need biome-sorted order in packages/core/src/rules/index.ts.

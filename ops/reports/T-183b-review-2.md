# T-183b review round 2 (independent, narrow) — APPROVE

Scope: diff 263d9bcd..5323530c (fix round, plus a1a0cdd6 review commit) against ops/reports/T-183b-review.md 1-7.
Scratch worktrees (removed): t183b2 @ 5323530c, t183b2main @ 95e895a6 (branch base; origin/main 738e722f differs only in ops/HANDOFF.md).
Probes: own vitest files through submit() (helpers.ts board/attack/activate), real cards (corpus fixtures plus Soaring Lightbringer,
Karazikar, Long-Range Sensor, Ordruun Mentor, Inalla, Prodigal Sorcerer, Isamaru, Thalia added from data-branch cards.v2.json.gz in the
scratch copy only), 4 seats, controller in seat 0 and seat 2. Probe files kept in the scratchpad (zz-review2*.test.ts).

## Blockers 1-3: fixed

1. Horizon Explorer (seat 0 and 2): attacking 1 / 2 / 3 players -> 1/2/3 triggers, 1/2/3 Landers, no reminder, no manual window.
   Planeswalker only -> 0; planeswalker + one player -> 1. Another player attacking the controller and a third player -> 0, no reminder.
   Soaring Lightbringer (seat 0, 2; attacks 2 players) -> 2 triggers (resolution: manual window for "tapped and attacking that
   player", acceptable). Long-Range Sensor alongside -> 2 triggers, 2 charge counters.
   "that player": Karazikar (seat 0, 2) and Seifer (seat 2) attacking two players -> 2 triggers, each instance's target candidates are
   exactly that player's creatures ([Raging Goblin@1], [Raging Goblin@3] etc.). Ordruun Mentor: 2 triggers, manual window (fine).
2. Amazing Alliance (seat 0, 2): Sigarda+Bears +1, Sigarda+Isamaru +2, Sigarda+Isamaru+Thalia +3 (attackers split over two players:
   one trigger), only Bears: no trigger. No manual window.
3. Culling Dais 3 charge (seat 0, 2): draws 3, no window. With Lightning Bolt killing another creature in response (a second leave
   while the Dais ability waits): the Dais record is kept (lastKnown = Grizzly Bears + Culling Dais), draws 3.
   Private Research 2 page (Bolt on enchanted creature): draws 2. Icatian Moneychanger 3 credit (seat 2): +3 life.
   Fallback (lastKnown removed) -> manual window: builder's test, read and confirmed by code (runtime-effects.ts sourceUnknown).

## Minor 4-7

4. Opponent's Rampant Growth with Horizon Explorer: owner/caster (1,3), (3,1) -> no window; own (0,0), (2,2) -> window stays. Fixed.
   5, 6. Filed in docs/rules/engine-gaps.md (Triggers B, Mana and costs B). OK.
5. doublesCertainly guard: Inalla, Archmage Ritualist in the command zone + Panharmonicon + Prodigal Sorcerer entering -> one Inalla on
   the stack, no automated copy (guard works); on the battlefield -> two automated copies (correct, CR 603.2d).

## GameState.lastKnown

- Set in core.ts rememberLeaving on every battlefield leave batch; pruned to what turn.stack / pendingTriggers / g.stack still reference,
  plus the new batch. Bounded: max 22 entries in any triggersFor call over 60 owner games (one wrath batch).
- JSON: round-trip equal mid-stack; resolving the original and the JSON copy gives byte-identical states (Culling Dais, seats 0 and 2).
- Hidden info: not in viewForSeat (view JSON for another seat has no "lastKnown"); the full state goes only to the host's own save
  (apps/web engine-game.ts restore). Records are of permanents (public); face-down ones are read face-down by wobject.
- Determinism: audit:decks --seed 5 --games 3 and --seed 6 --games 1 (twice): seed 6 identical (1322 moves, 2 sightings, 41 automatic),
  ledger.json identical but date/seconds.
- Nit (not blocking): the last leave batch stays in lastKnown after the stack empties, until the next leave (Grizzly Bears after a plain
  Bolt; Culling Dais after its ability resolved). types.ts doc says "kept while ... comes from them". Harmless (ids are never reused,
  lookups only for d.card off the battlefield), but prune on resolution or reword the comment.
- Nit: sourceUnknown matches JSON.stringify(ability) against '"kind":"CountersOn","what":{"kind":"Self"}' (key-order dependent).
- Nit: with the guard, Panharmonicon + Inalla in the command zone now opens a Panharmonicon "may change this" window instead of no
  window at all (CR 603.2d: it can't apply to a non-permanent). Was worse before (automated copy); follow-up only.

## Differential, owner's two decks, seeds 1-60, basic bots

Lockstep: every triggersFor call of the branch game also run through main's (95e895a6) triggersFor on the same state; 0 errors.
Main-only instances (branch silent), all with the T-196a oracle verdict:

- Horizon Explorer, attacks, main reminder, oracle silent: 177 (other players' attacks) — correct.
- The Ozolith, beginning of combat, main automatic, Ozolith had no counters: 103 — correct (intervening if, CR 603.4).
- The Ozolith, leaves, leaving creature had no counters: 18 (samples checked: counters {}) — correct.
- Sokka, Lateral Strategist, attacks, main reminder, oracle silent: 5 — correct.
  No main trigger the oracle calls "fires" is missing on the branch. Branch-only: Sokka (16), Masked Vandal (1), Turntimber Ranger (1)
  extra copies under a certain doubler, oracle "fires" (T-183b doublers, reviewed in round 1).
  Separate runs: main 3175 automatic / 306 reminders (179 false) / 1398 manual / 377 reminder windows; branch 3465 / 0 / 823 / 67;
  0 violations, 0 errors, 0 stuck both.

## Commands (scratch worktree, one heavy process at a time)

- pnpm check: exit 0.
- core vitest --exclude perf --maxWorkers=1: 141 files passed, 3645 passed, 105 skipped.
- audit:cards --jobs 1 --check: "audit check passed" (fires-wrong 0, window-wrong 346, silent-wrong 179, no-event 68, fallback 2177).
- ENGINE_FUZZ=100: 100 passed. EFFECTS_FUZZ=30: 30 passed, 3040 resolutions, 2832 automated (93.2%).
- pnpm build: exit 0.

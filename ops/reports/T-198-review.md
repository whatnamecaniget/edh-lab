# T-198 review (independent): CHANGES

Branch t/T-198 at 64e4e185, on top of 58874d45. origin/main has since moved to 10be07c8 (T-196b + ops); `git merge-tree origin/main 64e4e185` is clean.
Scratch worktrees (branch, main 58874d45, and a merge of origin/main + T-198) were created under the scratchpad and removed afterwards.

## Verification run (one heavy process at a time)

- pnpm check: exit 0 (6 warnings and 8 infos, none in T-198 files; typechecks clean).
- core tests alone, `vitest run --maxWorkers=1`: 144 files passed, 8 skipped; 3596 tests passed, 105 skipped; exit 0.
- pnpm build: exit 0.
- ENGINE_FUZZ=100: 100/100 passed (refusals 0, turn cap 100).
- EFFECTS_FUZZ=30: 30/30 passed (refusals 0).
- audit:decks (on origin/main merged with T-198; the command arrived with T-196b): `--games 20 --decks test/engine/fixtures/decks.json`: exit 0, 0 violations, 0 refusals, 0 errors.
- audit:cards `--check` (T-196a command): "audit check passed", 114 s; fires-wrong 0, window-wrong 400, silent-wrong 179, no-event 68 (same as the report). baseline.json not touched by the diff.
- No .skip, .todo or .only was added or removed in the test diff.

## My probes (submit(), real cards, 4 seats, payer in seat 0 and seat 2; probe file in the scratchpad: zz-probe.test.ts, zz-probe5.test.ts)

| Probe                                                                                                       | Result                                                                                                                                                                             |
| ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Ambulatory Edifice, 40 life                                                                                 | "pay" prompt "pay 2 life?", payable true, 40 -> 38                                                                                                                                 |
| Edifice, 2 life                                                                                             | payable true, 2 -> 0 (CR 119.4: allowed at exactly the amount)                                                                                                                     |
| Edifice, 1 life                                                                                             | yes refused (code cost, cr 119.4); no: life 1, no reflexive                                                                                                                        |
| Cyclops Superconductor, 3 energy                                                                            | "pay {E}{E}{E}", energy 3 -> 0, reflexive opens its manual window (PowerOf)                                                                                                        |
| Cyclops, 2 energy                                                                                           | payable false, yes refused (118.3), no: energy 2, no manual window                                                                                                                 |
| Smothering Tithe (payer = the opponent who draws)                                                           | "pay {2}" prompt to seat 1; the controller answering gets not-yours; yes taps 2 of seat 1's Forests and none of the controller's; no Treasure. 0 lands: payable false, yes refused |
| Rhystic Study (unless {1})                                                                                  | prompt to the caster, mana from the caster's lands                                                                                                                                 |
| Excavating Anurid, declined with lands                                                                      | no draw, lands kept                                                                                                                                                                |
| Keldon Raider, declined with a card                                                                         | no discard, no draw                                                                                                                                                                |
| Aegis Sculptor (exile two from your graveyard)                                                              | 1 card: payable false, refused; 3 cards: choose min 2 / max 2, choosing 1 refused, counter added                                                                                   |
| Raff, Weatherlight Stalwart (tap two untapped creatures)                                                    | only Raff: refused; Raff + Bears: both tapped, card drawn                                                                                                                          |
| Sun Droplet, declined with counters                                                                         | counters 2, life 40                                                                                                                                                                |
| Primordial Ooze, 2 counters                                                                                 | pays {X} as X = 0: no mana, no tap, no damage (finding 2)                                                                                                                          |
| Flameblast Dragon                                                                                           | pays {0}{R}, 0 damage (documented gap)                                                                                                                                             |
| Academy Rector, Arena Rector, Rooting Kavu, Greenwarden of Murasa, Undead Butler (dies: "you may exile it") | **yes refused**, payable false (finding 1). On main: yes accepted                                                                                                                  |
| Nightmare Shepherd ("exile it" = the creature that died)                                                    | fine: exiled, then a manual window for the copy                                                                                                                                    |

CR numbers cited in the new test titles (118.12, 118.12a, 118.3, 118.3a, 119.4, 107.14, 603.12, 605.1b, 605.3, 701.21a, 701.9a, 701.26a, 406.2) match the rules text on the data branch.
The changed tests are legitimate: Cyclops now pays its energy and stays manual for "its power" (the reason string changed); Smothering Tithe shows one "pay" prompt instead of "optional" then "pay". Both follow from the design.

## Findings

1. BLOCKER: packages/core/src/rules/effects/interpret.ts:953 (costPayable, Exile with what Self). When the interpreter can't find the source, it returns false (`if (!o) return false;`). For a dies trigger the interpreter never finds the card (engine-effects.md says so for the whitelist). So "When ~ dies, you may exile it. If you do, ..." is now always unpayable, and yes is refused by runtime-effects.ts:1253.
   - Input: Murder on Academy Rector (also Arena Rector, Rooting Kavu, Greenwarden of Murasa, Undead Butler) in seat 0 or 2.
   - Expected: CR 400.7e says the ability finds the card in the graveyard, so the cost can be paid. Yes should exile it and then search.
   - Actual: payable false, yes refused with "You can't pay this cost now." (cr 118.3). The ability can never be used.
   - On main, yes was accepted (wrongly, the card was not exiled, but the search ran).
   - About 18 cards have this shape: Academy Rector, Arena Rector, Greenwarden, Cavalier of Thorns, Gamekeeper, Rooting Kavu, Creeping Chill, Sandbender Scavengers, Doombot Harbinger, Iname, The Balrog of Moria, and others.
   - Fix: when the Self object isn't found, return undefined (no check, as before). Better: find it in the graveyard, exile it, and record "done". Add a CR 400.7e / 118.12 test with Academy Rector.
2. minor (docs): docs/rules/engine-gaps.md:183 files two things under C (C means a manual window covers it), but both are silent wrong results (A by the legend at line 10):
   - "You may pay {X} pays X = 0". Primordial Ooze with 2 counters pays nothing and avoids both the tap and the damage. Flameblast Dragon pays {0}{R}. This is on main too.
   - "A discard with a card type lets any card be chosen".
     Either refile them as A, or send an unbound {X} (and a typed discard) to a Manual decision.
3. minor (docs): docs/rules/engine-gaps.md:10, the legend still says "except the two found in T-193 (life and energy payments; can't block): open". Life and energy payments are now closed.
4. minor: packages/core/src/engine/runtime-effects.ts:1246 cites 119.4 whenever the cost has a life part, even when the shortfall is energy or mana. It should be 119.4 only when the life is what's short.
5. follow-up (on main too, not blocking):
   - Smothering Tithe still opens a "confirm" ("the player doesn't") for the controller after the opponent has paid. Pay now records "did" exactly, so this could be automated.
   - During a pay or unless prompt a player can't activate mana abilities (refused "not-now"), so resolution payments are auto-pay only. CR 605.3a allows activating them here. Worth a line in engine-gaps.

## Verdict

CHANGES: finding 1 is a blocker (a regression that refuses a legal payment on popular cards). Findings 2 to 4 are minor; finding 5 is for the board.

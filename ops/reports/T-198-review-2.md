# T-198 review round 2 (independent, narrow): CHANGES

Diff 64e4e185..40b4e36f, checked against findings 1-5 of ops/reports/T-198-review.md. Scratch detached worktree at 40b4e36f
(pnpm install --frozen-lockfile), removed afterwards. Probes through submit() in throwaway test files, seats 0 and 2, real
cards from origin/data cards.json.gz added to a scratch copy of the corpus fixture (restored before the runs below).

## Verification (one heavy process at a time)

- pnpm check: exit 0 (6 warnings, 8 infos; typecheck clean).
- core alone, vitest --exclude perf --maxWorkers=1: 138 files passed / 8 skipped; 3595 passed / 105 skipped; exit 0
  (includes resolution-costs: Edifice, Sangrophage, Thriving Rats, Cyclops, Smothering Tithe, Subway Train, both seats).
- audit:cards --cards cards.v2.json.gz --jobs 3 --check: "audit check passed", 124 s; fires-wrong 0, window-wrong 400,
  silent-wrong 179, no-event 68 (unchanged).
- ENGINE_FUZZ=100: 100/100. EFFECTS_FUZZ=30: 30/30.
- pnpm build: exit 0.

## Probes

| Probe (seats 0 and 2)                                                            | Result                                                                                                                                                |
| -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Murder on Academy Rector, yes                                                    | optional payable true; Rector graveyard -> exile once; search; Glorious Anthem onto the battlefield. OK                                               |
| Academy Rector, no                                                               | stays in graveyard, no search. OK                                                                                                                     |
| Arena Rector yes / no                                                            | exiled then search prompt / stays, nothing. OK                                                                                                        |
| Greenwarden of Murasa yes / no                                                   | exiled, Llanowar Elves returned to hand / stays, nothing. OK                                                                                          |
| Cavalier of Thorns yes / no                                                      | exiled, graveyard shuffled in / stays. OK                                                                                                             |
| Gamekeeper yes / no                                                              | exiled then manual window for the reveal / stays. OK ("no" still opens a manual window for "Put that card onto the battlefield…", pre-existing parse) |
| Creeping Chill milled by Stitcher's Supplier                                     | never triggers, no reminder (pre-existing, trigger not in the T-198 diff; follow-up)                                                                  |
| Academy Rector, Tormod's Crypt exiles my graveyard with the trigger on the stack | no crash, no double exile; BUT prompt payable undefined, "yes" accepted and the search runs (finding A)                                               |
| Greenwarden, same response                                                       | trigger fizzles (its target is gone): correct                                                                                                         |
| Flameblast Dragon attacks                                                        | manual "You may pay {X}{R}: choose X…", no pay prompt, no land tapped. OK                                                                             |
| Primordial Ooze upkeep (seat 2; seat 0 harness hit the must-attack rule)         | manual "You may pay {X}: choose X…", nothing tapped, life unchanged. OK                                                                               |

CR numbers checked against rules.txt on origin/data: 107.3 (X chosen), 107.14 (energy), 118.3 (can't pay without resources),
118.12 / 118.12a (resolution cost / unless), 119.4 (life), 400.7e (zone-change trigger finds the new object in a public zone):
the refusals (shortRule) and new test titles use them correctly. Findings 2, 3, 4 and 5: fixed / filed as described.

## Finding

A. packages/core/src/rules/effects/interpret.ts:977 and :1212 (with :290 and :590). When the dead card left the graveyard
before the trigger resolves (Murder on Academy Rector, then Tormod's Crypt on your own graveyard in response):

- costPayable: sourceFoundAgain is undefined (the card got a new id in exile, correct), so it returns undefined: no check;
  the prompt shows no payable flag and "yes" is accepted.
- Exile step: again is undefined, so objectsOf(Self) falls back to the LKI id (line 290), move() of a missing object
  returns the id unchanged (line 590), done(1, …, true) records the cost as paid, and "If you do" runs: the search opens.
- Expected (CR 400.7, 400.7e, 118.3): the card can't be found, the cost can't be paid: payable false and "yes" refused
  (or at least nothing done and the "If you do" part skipped). Gatherer rulings on Academy Rector / Gamekeeper say the same.
- Actual: yes accepted, nothing exiled, the search for an enchantment runs anyway.
- Same on main (pre-existing), but it is the case this round's fix is about and it is one condition away: when
  run.ctx.sourceLki and run.ctx.triggerObject are set and the source isn't found again, return false in costPayable
  and exile nothing (done(0)) for Self in the Exile step. Add a CR 400.7e test (Tormod's Crypt in response, both seats).

## Follow-ups (not blocking)

- Creeping Chill ("put into your graveyard from your library") never triggers and opens no reminder (pre-existing B).

## Verdict

CHANGES (A). Everything else in the round is correct and green.

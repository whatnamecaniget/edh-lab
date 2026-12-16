# T-193 review, round 3 (independent)

Reviewer: an agent that wrote neither T-193 nor reviews 1 and 2. Branch `t/T-193` at d1524bf8 (over main ac05c3ac; main
f22b7280 has no package changes since), checked out detached at `D:/Temp/claude/s/297212223250/scratchpad/rev3`, with main at `D:/Temp/claude/s/297212223250/scratchpad/rev3main` to compare.
Card data: `origin/data:cards.json.gz`, fetched 2026-12-16. Probes (not committed) are in
`D:/Temp/claude/s/297212223250/scratchpad/rv3/probes/` (`p/*.test.ts`; `o1/` and `o2/` are reviews 1 and 2's probes re-run; `p/cards.json` is the
fixture plus the probe cards). Run one process at a time.

## Verdict: CHANGES (1 required, 2 should-fix)

The whitelist does what the report says. The 8 cards from review 2 and the cards from review 1 are manual again, and
33 split cards resolve right through `submit()`. One closed kind is not closed: **"can't block" / "can't be blocked"
(`CombatRestriction`) is stored but never enforced by combat**. Six split cards that opened a manual window on main
now resolve with no window, and the restriction does nothing.

## Checks run

| Check                                                                                                             | Result                                                                              |
| ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `pnpm check`                                                                                                      | pass (biome: warnings that were already there only; tsc and svelte-check: 0 errors) |
| `pnpm build`                                                                                                      | pass                                                                                |
| core `pnpm --filter @edh-lab/core test`                                                                           | 125 files, 3129 passed, 104 skipped; perf 6 files, 11 tests; no timeouts            |
| web `pnpm --filter web test`                                                                                      | 49 files, 585 passed                                                                |
| `ENGINE_FUZZ=100`                                                                                                 | 100/100                                                                             |
| `EFFECTS_FUZZ=30`                                                                                                 | 30/30                                                                               |
| `EARTHBEND_FUZZ=10`                                                                                               | 11/11                                                                               |
| Review 1 probes (`o1/`, 16) and review 2 probes (`o2/`, 16)                                                       | all as expected (details below)                                                     |
| 30 owner-deck bot games (Toph and Katara x2, 4 seats, 20-turn cap, same seeds and the same harness on both trees) | no refusal, deadlock or invariant break on either tree                              |

Owner-deck games, branch vs main (30 games, about 630 turns each):

| Count                                                            | Branch | Main  |
| ---------------------------------------------------------------- | ------ | ----- |
| Manual windows, all                                              | 6505   | 6741  |
| "Resolve by hand" windows                                        | 101    | 515   |
| "Check whether this triggers" reminders                          | 175    | 241   |
| Enters windows (lands)                                           | 142    | 141   |
| Reflexive windows                                                | 0      | 1     |
| "(when you do)" triggers                                         | 1      | 0     |
| Earthbends / earthbend returns                                   | 16 / 3 | 0 / 0 |
| Cost windows (a bot loop on Sylvan Safekeeper, the same on both) | 5570   | 5301  |

Nothing that was automated on main became manual. The drop in "Resolve by hand" windows comes from the owner's
Earthbend cards.

## (1) The 8 cards from review 2 and the cards from review 1

- **Manual again:** Ziatora, Heart-Piercer Manticore, Spined Tyrranax, Evereth, Inti, Wildborn Preserver, Minsc & Boo −2,
  Tip the Scales and Back for More open "Do by hand: a reflexive triggered ability" or "Resolve by hand" windows. No
  "(when you do)" trigger. Life is unchanged until the players act. Bolg, Behemoth, Cyclops, Leyline Tyrant and
  Hypothesizzle are not split (scan, and the builder's tests).
- **Done by hand:** the manual window lets the player make the change themselves, and it is logged as an override.
  Nothing in the window is done twice.
- **Leyline Tyrant:** not split.
- **Earth Rumble:** can be cast with no opposing creature. Its fight targets are asked once. A cast-time fight target
  is refused (`no target "t1"`), as intended.
- **Faebloom Trick:** a cast-time target is refused. The target is asked after the Faeries are made.
- **Grist −2:** no target on activation. The probe sacrificed Bears and Hill Giant was destroyed.
- **Eden:** no target on activation. The sacrificed Eden is not offered, and Hill Giant returns.

## (2) The 51 split cards

My own scan of all 410 data-branch "when you do" cards finds exactly the 51 listed in `docs/rules/engine-effects.md`.
I read each parsed reflexive against its oracle text. The parses are faithful: targets, "another" and "up to two",
the filters, "tapped", and Count at resolution (Eastfarthing Farmer).

Played through `submit()` with the effects runtime: Ty Lee, Labyrinth Adversary, Unscrupulous Contractor (Ben draws 2,
loses 2), Glorifier of Suffering (2 targets), Icewrought Sentry, Killmonger, Nevinyrral, Cornered Crook, Eastfarthing
Farmer, Selfcraft Mechan, Riveteers Overlook, Earth Rumble, Smoke Bomb, Sorin +1, Felothar, Pyroclastic Hellion (3
players), Sutina, Terra, Matt Murdock, Ant-Man, Skyfisher Spider, Undercity Eliminator, General Traag, Flaxen Intruder,
Tether Technician, Dahar Master, Thousand Moons Crackshot, Shrapnel Slinger, Boilerbilges Ripper, Terror Ballista,
Grist, Slinza and Awaken the Honored Dead. That is 33 cards.

All resolve right except the combat restrictions (required change 1). Edge cases that were right:

- **"Do" not done:**
  - Killmonger, "yes" with no other creature: no reflexive.
  - Riveteers Overlook bounced with its trigger on the stack: no search, no life.
  - Ty Lee with no mana: "yes" is refused.
- **The source leaves after the reflexive is on the stack:** Slinza Murdered with its "(when you do)" on the stack. No
  fight, and Hill Giant takes no damage (CR 701.14b). The new source LKI doesn't make a creature that left fight.
- **Source LKI:**
  - Shrapnel Slinger and Selfcraft Mechan sacrifice themselves and the reflexive still resolves.
  - Nevinyrral's dies trigger destroys everything except the indestructible Darksteel Relic.
- **Earth Rumble:** the land it just earthbended (2/2) can be the "creature you control" that fights. Both die, and the
  land returns tapped (CR 603.12 and 701.66a together).

## (3) The other changes in this round

- **Source LKI, defending player, event amount:** the runtime reads them. No split card uses defending player or event
  amount: "defending" is in `PARENT_WORDS`.
- **"Counters put":** right in `interpret.ts` (put only when k > 0). The builder's Ascension-destroyed test passes.
- **Inti parser change:** Inti and Tyrranax keep trample inside the reflexive and stay manual (o2 probes).
- **A source moved by the resolution:** Eden checked, and Fireblade Artist (the builder's test).
- **Regression hunt:** the fuzz runs and the owner games above found no regression.

## (4) Earthbend, haste, Airbend, Waterbend, permissions

I re-ran review 1's `eb-probe`, `ww`, `fv` and `ctx-probe`, and the results are the same as in review 1:

- Threaten then Murder returns the land under the earthbender's control.
- Rest in Peace and Murder: the land returns tapped.
- Rockalanche X=0 with Hardened Scales dies and returns.
- Two Earthbending Lessons give 1 return trigger and 2 Aang triggers.
- With Fervor, Elves cast this turn tap for mana and attack.
- Airbend: only the owner can cast from exile, for {2}, at sorcery timing.
- Water Whip opens a manual "waterbend {5}" window.

## Required changes

1. **"Can't block" / "can't be blocked" are on the whitelist but never enforced.** Six split cards now resolve wrong
   with no window.
   - **Where:** `packages/core/src/engine/effects/triggers.ts:99` puts `"CombatRestriction"` in `CLOSED_KINDS`. The
     interpreter stores it (`rules/effects/interpret.ts:1398` → `runtimeData.objects[id].restrictions`,
     `engine/effects/data.ts:16`). Nothing in `packages/core/src/engine` reads `restrictions` when attackers or
     blockers are declared: no code outside data.ts mentions `CantBlock` or `CantBeBlocked`.
   - **Why it matters:** CR 509.1b says a creature that "can't block" can't be declared as a blocker. On main these
     reflexives opened a manual window, so the players knew to enforce it. Now the trigger resolves silently, and the
     engine accepts the block.
   - **Probes** (`p/d.test.ts`, run on both trees):
     - Ty Lee attacks, pays {1} and targets Hill Giant. Then `declareBlockers` with Hill Giant blocking Ty Lee: branch
       `ok: true` with no window; main had the reflexive manual window.
     - Labyrinth Adversary: the same.
     - Smoke Bomb: the target Bears "can't be blocked", and Hill Giant's block is accepted.
     - Renegade Tactics (not a reflexive) is accepted on main too, so the enforcement gap itself is old. T-193 only
       stops warning about it for these cards.
   - **Affected:** Labyrinth Adversary, Ty Lee, Artful Acrobat, Taeko, the Patient Avalanche, Shriek, Treblemaker, Smoke
     Bomb, Passenger Ferry.
   - **Fix:** take `CombatRestriction` out of `CLOSED_KINDS`, so these 6 stay manual. Or enforce runtime restrictions
     in attacker and blocker declaration (CR 509.1b, 509.1a) with CR-titled tests. Then update
     `docs/rules/engine-effects.md:76` (it lists "can't block / be blocked" as closed), the list at :98-110 and the
     generic fixture test.

## Should fix

2. **A split reflexive feeds the card's own unparsed trigger, with no reminder.**
   - **Ant-Man, Colony Commander:** "Whenever you put a +1/+1 counter on a creature, create a 1/1 Insect" is a Manual
     trigger. The split reflexive puts the counter, and no Insect appears and no "Check whether this triggers"
     reminder opens (probe 23).
   - **Icewrought Sentry:** the same with "Whenever you tap an untapped creature an opponent controls … +2/+1"
     (probe 05: the Giant is tapped, the Sentry gets +0/+0).
   - On main the manual window made the player do the action by hand, next to the card's own text. Other automated
     counters or taps had the same gap on main, so this is minor. Fix it by not splitting when the same face has a
     partial Manual trigger, or by having the reminder cover these events.
3. **Docs accuracy:**
   - Awaken the Honored Dead (III), Kardur's Vicious Return (I) and The Restoration of Eiganjo (II) are Saga chapters.
     Chapter abilities resolve in a manual window as a whole ("Awaken the Honored Dead: chapter III", probe 12), so
     their split never happens in play. Say so in the "Split off (51)" list.
   - Shriek's "At the beginning of your first main phase" trigger did not fire at all in my probes (11, 11b). I did not
     compare this with main. It is probably an old step-trigger gap, worth a line in engine-gaps.md.

## Numbers

- Split cards scanned: 51 of 410, matching the docs. Read against oracle text: 51. Played through `submit()`: 33.
  Wrong: 6 (fix 1).
- Review 2's 8 cards and review 1's 9 cards: all manual or right as described.
- Suites: core 3129 passed, web 585, ENGINE_FUZZ 100/100, EFFECTS_FUZZ 30/30, EARTHBEND_FUZZ 11/11. Owner games 30/30
  on both trees, 0 refusals.

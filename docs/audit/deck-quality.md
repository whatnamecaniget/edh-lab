# Audit: deck builder and upgrader quality (A-deck-quality, 2026-12-15)

Report only, no code changed. Data: `data` branch as of 2026-12-15 (cards, EDHREC normal + expensive, Spellbook, roles).
Method: `buildDeck` (packages/core/src/build/build.ts) as `apps/web/src/lib/deckbuild/session.ts` calls it (seed 1, combos +
expensive view), 11 commanders x {50, 200, 500 EUR} x {empty collection, T-154 stand-in: seeded half of the page's cards
under 3 EUR, 60-110 cards}: 66 decks. Upgrader: `planUpgrades` with the Upgrader.svelte options (lands, power, combos,
expensive) on a precon-like Edgar list (C17 "Vampiric Bloodlust" style, 38 lands). Karsten 99-card source targets used:
1 pip {1}{C} about 19, {C}{C} 28-30, {C}{C}{C} 31-36. "Sources" = lands, as `deck.stats.colourSources` reports them.
Every deck: 100 cards, 0 validation errors, 0 banned, 0 off-identity, 0 duplicates; `buys.totalEur` equals the sum of
bought `eur` and never exceeds the budget. Scripts: scratchpad only (gen.mjs, gen2.mjs, gen3.mjs), not committed.

## Verdicts (5 lines per commander, all six builds)

**Edgar Markov (WBR)**

- Mana: 50 EUR empty is 41 basics (25 Swamp / 9 Plains / 7 Mountain), no Command Tower (0.19 EUR, 92 %), W 9 / R 7 sources against about 19 needed.
- 200-500: 29-33 nonbasics, W 17-21, R 16-19: fine. From 200 every basic is a Swamp (0 Plains, 0 Mountain) next to Arid Mesa / Marsh Flats.
- Shape: avg MV 2.9-3.05, ramp 10, draw 10-12, removal 8-11, wipes 2-3. Interaction is at the floor but acceptable.
- Theme: 32-38 Vampires, 35-43 cards with synergy of 0.2 or more. Strong. Odd pick: Ruinous Ultimatum (RRWWWBB) in the 50 EUR deck.
- Price and bracket: correct sums. B2 at 50, B4 from 200 because of Vito + Blood Tribute, which the builder added as a combo nobody asked for.

**Atraxa, Praetors' Voice (WUBG)**

- Mana: 50 EUR empty: 35 basics, W 8 / U 12 / B 8 / G 11, no Command Tower or Exotic Orchard. A four-colour deck that can't cast its spells.
- 200-500: W 14-18, B 16-18 against 22-30 needed. Five fetchlands are reported as colourless (sources understated).
- Shape: avg 2.6-2.8, ramp 12, draw 13-15, removal 10-11, wipes 2-3. Good.
- Theme: 41-49 counter/proliferate cards. EDHREC synergy is flat for Atraxa (5 cards at 0.2 or more), so the builder relies on inclusion here. Fine.
- Bracket: B3 at 50 (Farewell, Narset GC), 6 Game Changers at 500 = top of B4; upgrades add off-page Flawless Maneuver, Worldly Tutor, Deadly Rollick.

**Krenko, Mob Boss (R)**

- Mana: 37 Mountains at 50, then 24-28 basics plus utility lands. R 33. Fine. Castle Embereth (0.29 EUR, 40 %) missing at 50.
- Lands: avg MV 2.5-2.65 with 10 ramp and 37 lands. Karsten's formula gives about 34, so 3 spell slots are wasted.
- Theme: 33-42 goblin cards. On plan.
- Upgrades at 500: Ancient Tomb (105.59 EUR, gain 0.50), Nykthos, Cavern, Phyrexian Altar, Mana Echoes. Real cards, but Tomb gives poor value per euro.
- Bracket: B4 from the mid-collection 50 EUR deck onward (Howlsquad Heavy + Staff of Domination). Plausible for the list, but nobody chose it.

**The Ur-Dragon (WUBRG)**

- Mana: 50 EUR empty is the worst deck of the audit: 41 basics, 6 W / 6 U / 6 B sources, no Command Tower (93 %) or Haven of the Spirit Dragon (66 %), 4 spell slots lost.
- 200-500: 23-27 nonbasics but still W/U/B 13-15. No basic Forest or Island at all, and 5 fetches count as colourless.
- Shape: ramp 16-18 (right for 7-drops), removal 8-14, avg MV 3.9-4.2. At 500: 0 four-drops and 11 cards at 7+.
- Theme: 24-27 Dragons. Thin for Dragon tribal (30+ is usual).
- Bracket: B2 up to 200, B4 at 500 (two combos). Plausible.

**Zethi, Arcane Blademaster (WU)**

- Mana: 50 EUR empty: 49 lands (27 Island / 22 Plains), only 50 of 62 spells, no Command Tower.
- Missing at 50 (all 1.84 EUR or less, 49-71 %): Swiftfoot Boots, Brainstorm, High Tide, Shadow Rift, Sentinel Tower.
- 200+: W 23-26 / U 23-30, 33-34 instants/sorceries, draw 16, removal 13-14, avg 2.4-2.6. On plan.
- Utility lands at the cap: Reliquary Tower, Rogue's Passage, Command Beacon, Sanctum of Eternity plus fetches.
- Bracket: B4 even at 50 (Zethi + Teferi's Protection "lock"). B5 at 500 with 8-10 Game Changers: a 500 EUR budget is not a request for cEDH.

**Korvold, Fae-Cursed King (BRG)**

- Mana: 50 EUR empty: 41 basics, no Command Tower, R 10 / B 15 / G 16 against 28 needed for its double-pip costs. 4 slots lost.
- 200-500: R 16-21, B 19-26, G 19-23. Acceptable. Fetches and Emergence Zone counted as colourless.
- Shape: avg 2.6-3.1, ramp 12-16, removal 10-13, draw 10-12.
- Theme: 25-30 sac/Treasure/Food cards. Crop Rotation, Lotus Field and Emergence Zone at 500 are good picks.
- Bracket: B4 at every budget (Szarel + Viscera Seer, Crop Rotation). Plausible for Korvold, but no choice offered.

**Meren of Clan Nel Toth (BG)**

- Mana: G 17-22 at every budget against 28 needed for GG.
- At 200/500 empty: 0 basic Forests while Windswept Heath (3 targets) and Verdant Catacombs are in.
- Shape: avg 2.7-3.0, ramp 11-16, draw 11-16, removal 14. Solid.
- Theme: 35-40 creatures. Right for Meren. Assassin's Trophy (53 %, 1.49 EUR) missing at mid-50.
- Bracket: B2/B3 up to 200, B4 at 500 (4-5 GC). Plausible.

**Yuriko, the Tiger's Shadow (UB)**

- Mana: U 26-30 / B 19-23. Fine, but mid-500 has 9 Islands and 0 Swamps with Bloodstained Mire (2 targets).
- Shape: ramp 9 of 10 at 50 ("not enough in your collection", though the budget was the limit). Avg 3.0-3.3 from 6-9 Yuriko payoffs at 7+: correct.
- Theme: 18-24 ninja/ninjutsu cards, 42-49 synergy cards. Good.
- Upgrades at 500 swap out both wipes (Devastation Tide, Rags // Riches) for Deadly Rollick and Sink into Stupor. The deck ends at 0 of 2 wipes.
- They also add Thassa's Oracle + Demonic Consultation, a two-card win, without asking. B2 at 50, B4 from 200.

**Thrasios + Tymna (WUBG, partners)**

- Broken: 50 EUR empty = 69 lands, 29 spells. Mid-50 = 55 lands. 200 EUR empty = 47 basics, 51 spells.
- Cause: the role step spends 142 EUR on 31 cards (Cyclonic Rift 24.28, Thassa's Oracle 14.10, Kinnan 12.56, ...). The page's cheap cards fall under the 10 % buy floor.
- No Command Tower (97 %) or Exotic Orchard at 50/200. W 6-14 / B 6-15 sources.
- Role filler at 50: Nyota Uhura, Communications and Peace in Our Time (0 % inclusion).
- Bracket: B4 at 50 (Devoted Druid + Swift Reconfiguration) with a deck that cannot function. B5 at 500 (8-10 GC) fits the pair.

**Ghave, Guru of Spores (WBG)**

- Mana: the best multicolour mana of the audit: 23-32 nonbasics, G 27-29, W 18-23. B 17-21 is low for BB/BBB.
- Shape: avg 2.8-3.0, ramp 10, draw 9-10 (mid-500 ends 9 of 10 after upgrades), removal 8-11.
- Theme: 36-43 counter/token/sac cards. Good.
- Missing at mid-50 (44-49 %, about 1 EUR): Zulaport Cutthroat, Sadistic Pilgrim, Path to Exile.
- Upgrades add Necropotence (BBB) to a green-based deck with 19-21 B sources. B4 even at 50 (Rosie Cotton + Basking Broodscale).

**Omnath, Locus of Creation (WURG)**

- Mana: 50 EUR empty: 44 basics (21 Forest), W 7 / U 8 / R 8, no Command Tower. 7 spell slots lost.
- 200+: W 10-19 / U 10-18 / R 11-15 in a four-colour deck. 6-8 fetches are counted as colourless.
- Shape: ramp 17-24, flagged "over". Arcane Signet (0.36 EUR, 48 %) and Kodama's Reach (0.86 EUR, 43 %) are still left out.
- Theme: 25-33 landfall cards. Decent.
- Bracket: B4 at every budget (Ruin Ghost + Retreat to Coralhelm; Crop Rotation, Farewell).

**Upgrader on a precon-like Edgar list (before: ramp 9, removal 15, draw 10, wipes 3, R 18 sources, B2)**

- 25 EUR buys 43 swaps, 48 at 50 EUR, 56 at 200 EUR. That rewrites most of the deck, where a player would expect 10-15 upgrades.
- The early buys are right: Arcane Signet, Cordial Vampire, Legion Lieutenant, Swords, Path, Skullclamp, cheap duals.
- Late swaps add little (gain 0.11-0.26): Vindicate -> Marauding Blight-Priest, Night's Whisper -> Dusk Legion Zealot, Mind Stone -> Talisman.
- Removal goes 15 -> 10 -> 9 and protection 4 -> 2. R sources go 18 -> 15 -> 13 as Mountains are swapped for W/B duals (Edgar needs R on turn 4).
- At 200 EUR the deck becomes B4 (Farewell + Vito/Blood Tribute + Exquisite Blood/Sanguine Bond) with no warning. Prices sum correctly.

## The 15 most valuable fixes (ranked)

1. **Bug.** build.ts `buildDeck` / `affordable`: the foundation spends the whole budget on spells before `pickLands` runs. Fix: reserve money for the open slots (open slots x about 0.15 EUR) and run a cheap-fixing land pass (Command Tower, duals under 1 EUR) before `pickFill` for 2+ colours. Effect: no 41-69 land decks, and Command Tower in every 50 EUR multicolour deck.
2. **Bug.** build.ts `pickRoles` / `pickCombos`: no per-card price ceiling in the foundation (Thrasios/Tymna 200 EUR ends with 47 basics). Fix: cap a foundation buy at about 3 x (budget left / slots left); premium cards are what `upgradeDeck` is for.
3. **Bug.** stats.ts `landColours` counts fetchlands as colourless; `landMakes` (upgrade/swaps.ts) does not. So `stats.colourSources` is understated, `pickBasics` nets fetches as 0, and fetches use up `MAX_COLOURLESS_LANDS` in `pickLands`. Fix: use `landMakes` for sources and the colourless cap.
4. **Bug/tuning.** build.ts `pickBasics` splits basics by pip share (15 % floor). Fix: give each basic to the colour with the lowest sources/need ratio, need being Karsten's 99-card value for its most demanding cards (commander included). Effect: Edgar 50 goes from W 9 / R 7 to about 14 / 13; 5-colour decks stop running 6 sources per colour.
5. **Bug.** upgrade/swaps.ts `worthwhile` / `applySwap` (via build/upgrades.ts): a swap may drop a role below its minimum (Yuriko 500 ends at 0 of 2 wipes; precon removal 15 -> 9). Fix: reject a swap that takes a role below its min unless the incoming card fills that role.
6. **Tuning.** Add `BuildOptions.bracket` and an upgrader `bracket` option (default 3); skip `pickCombos`, Game Changer power boosts and swaps past `BRACKET_LIMITS`. Effect: 50 EUR decks stop landing in B4, 500 EUR decks stop reaching B5 by accident, and the precon stays B2/B3.
7. **Tuning.** targets.ts `DEFAULT_LANDS = 37`: use lands = 31.42 + 3.13 x avg MV - 0.28 x (cheap ramp + cheap draw), clamped to 32-40. Effect: Krenko about 34, Thrasios/Tymna about 31, Ur-Dragon 37.
8. **Bug.** build.ts `pickLands`: the foundation can drop to 4-5 basics (Edgar mid-200: 4 Swamps with Evolving Wilds, Terramorphic Expanse and a fetchland) while the upgrader keeps `MIN_BASICS` 10. Fix: share one basic floor; require 4+ targets per fetch and at least 2 basics of each type a fetch or Cultivate can find.
9. **Tuning.** upgrade.ts `planUpgrades`: 43 swaps for 25 EUR. Fix: raise `minGain` for spell-for-spell swaps to about 0.2 at small budgets and offer a "top N" cap (default 15). Effect: keeps Vindicate and Night's Whisper, and the plan reads like an upgrade guide.
10. **Tuning.** Castability check in `collectCandidates` (and the upgrader's power-card offers): multiply the score by min(1, sources/need). Effect: no Ruinous Ultimatum on 9 W sources, no Necropotence on 19 B sources.
11. **Tuning.** swaps.ts land swaps: the colour floor is pip-proportional, so R falls to 13 in the Edgar precon. Use the Karsten need from fix 4 as the floor.
12. **Bug.** stats.ts:178 and the nonland shortfall: "not enough in your collection" appears when the budget, a role cap or the upgrade stage was the cause. Fix: report the actual cause ("budget used up", "swapped out by an upgrade").
13. **Tuning.** build.ts `pickRoles`: buys have no inclusion floor, so 0 % cards (Nyota Uhura, Peace in Our Time) fill roles. Apply a floor of 1-2 % of decks and otherwise prefer well-ranked off-page tagged cards.
14. **Tuning.** build.ts `pickFill`: `FULL_BUCKET_FACTOR` 0.6 is too soft to hold the curve (Ur-Dragon 500: 0 four-drops, 11 at 7+). Fix: lower it to about 0.4, or penalise per card over the bucket; also let the cap-lift pass prefer listed ramp (Omnath: 24 ramp "over" but no Arcane Signet).
15. **Tuning.** combos.ts `bracketCombos`: counts any 2-card Spellbook line with "lock"/"infinite", including cards that must be in hand or exile with counters (Zethi + Teferi's Protection, Ruin Ghost + Retreat). Fix: weigh Spellbook's `bracketTag` (R/S vs E/O/C), so the B4 jumps at 50 EUR are real.

## After T-173 (2026-12-15)

Rebuilt with the same 66 builds on t/T-173 (see docs/upgrade-budget-report.md, "T-173"). Fixes 1-8 and 12-13 are in.
Per build: lands, basics, Command Tower, sources/need per colour (fetch-aware), min ratio, bracket, Game Changers.

| Build                            | Lands   | Basics  | Command Tower | Sources / Karsten need                                                  | Min ratio   | Bracket | GC    |
| -------------------------------- | ------- | ------- | ------------- | ----------------------------------------------------------------------- | ----------- | ------- | ----- |
| Edgar Markov empty 50            | 41 → 37 | 40 → 19 | no → yes      | W10/19 B26/28 R7/16 → W17/19 B26/28 R16/18                              | 0.44 → 0.89 | B2 → B2 | 0 → 0 |
| Edgar Markov empty 200           | 37 → 38 | 8 → 10  | yes → yes     | W21/19 B32/28 R19/16 → W22/19 B32/28 R19/16                             | 1.11 → 1.14 | B4 → B3 | 1 → 2 |
| Edgar Markov empty 500           | 37 → 38 | 7 → 10  | yes → yes     | W21/19 B31/29 R21/16 → W22/19 B32/29 R20/16                             | 1.07 → 1.1  | B4 → B3 | 2 → 3 |
| Edgar Markov mid 50              | 37 → 38 | 10 → 10 | yes → yes     | W18/19 B30/28 R16/16 → W19/19 B29/28 R16/16                             | 0.95 → 1    | B2 → B2 | 0 → 0 |
| Edgar Markov mid 200             | 37 → 38 | 4 → 10  | yes → yes     | W22/19 B31/28 R21/16 → W21/19 B31/28 R18/16                             | 1.11 → 1.11 | B4 → B3 | 1 → 2 |
| Edgar Markov mid 500             | 37 → 38 | 4 → 10  | yes → yes     | W22/19 B30/30 R21/16 → W21/19 B30/29 R19/16                             | 1 → 1.03    | B4 → B3 | 3 → 3 |
| Atraxa empty 50                  | 37 → 37 | 35 → 25 | no → yes      | W9/23 U13/28 B9/19 G12/19 → W16/23 U20/28 B15/19 G10/19                 | 0.39 → 0.53 | B3 → B3 | 2 → 2 |
| Atraxa empty 200                 | 37 → 37 | 10 → 10 | yes → yes     | W18/23 U23/28 B17/19 G21/19 → W21/19 U23/26 B17/19 G22/19               | 0.78 → 0.88 | B4 → B3 | 2 → 2 |
| Atraxa empty 500                 | 37 → 37 | 10 → 10 | yes → yes     | W19/19 U23/28 B18/23 G21/19 → W21/19 U21/28 B21/23 G22/19               | 0.78 → 0.75 | B4 → B3 | 6 → 3 |
| Atraxa mid 50                    | 37 → 38 | 10 → 10 | yes → yes     | W19/19 U18/26 B17/19 G15/19 → W17/19 U19/26 B21/19 G17/19               | 0.69 → 0.73 | B3 → B3 | 1 → 1 |
| Atraxa mid 200                   | 37 → 38 | 8 → 10  | yes → yes     | W19/19 U22/28 B20/23 G22/19 → W21/19 U19/26 B20/23 G24/19               | 0.79 → 0.73 | B4 → B3 | 2 → 3 |
| Atraxa mid 500                   | 37 → 37 | 8 → 10  | yes → yes     | W19/19 U22/28 B21/18 G21/19 → W20/19 U17/28 B22/23 G23/19               | 0.79 → 0.61 | B4 → B3 | 6 → 3 |
| Krenko empty 50                  | 37 → 37 | 37 → 35 | no → no       | R37/30 → R37/30                                                         | 1.23 → 1.23 | B2 → B2 | 0 → 0 |
| Krenko empty 200                 | 37 → 37 | 28 → 29 | no → no       | R33/30 → R34/30                                                         | 1.1 → 1.13  | B4 → B2 | 0 → 0 |
| Krenko empty 500                 | 37 → 37 | 26 → 26 | no → no       | R33/28 → R33/30                                                         | 1.18 → 1.1  | B4 → B2 | 1 → 0 |
| Krenko mid 50                    | 37 → 36 | 24 → 23 | yes → yes     | R33/30 → R32/30                                                         | 1.1 → 1.07  | B2 → B2 | 0 → 0 |
| Krenko mid 200                   | 37 → 36 | 23 → 22 | yes → yes     | R33/30 → R32/30                                                         | 1.1 → 1.07  | B4 → B2 | 0 → 0 |
| Krenko mid 500                   | 37 → 37 | 21 → 21 | yes → yes     | R33/30 → R33/30                                                         | 1.1 → 1.1   | B4 → B2 | 1 → 0 |
| The Ur-Dragon empty 50           | 41 → 40 | 41 → 34 | no → yes      | W6/19 U6/18 B6/23 R14/26 G9/18 → W11/19 U10/18 B13/23 R16/28 G10/18     | 0.26 → 0.56 | B2 → B2 | 0 → 0 |
| The Ur-Dragon empty 200          | 37 → 40 | 14 → 10 | yes → yes     | W14/19 U13/18 B14/23 R21/26 G12/18 → W17/19 U15/16 B17/23 R19/26 G19/18 | 0.61 → 0.73 | B3 → B3 | 1 → 1 |
| The Ur-Dragon empty 500          | 37 → 40 | 10 → 13 | yes → yes     | W17/23 U16/16 B17/16 R21/24 G15/18 → W16/19 U17/16 B19/16 R20/24 G19/18 | 0.74 → 0.83 | B4 → B3 | 1 → 1 |
| The Ur-Dragon mid 50             | 37 → 40 | 12 → 10 | yes → yes     | W17/19 U13/18 B13/23 R15/28 G13/18 → W19/19 U17/16 B19/23 R14/28 G15/18 | 0.54 → 0.5  | B2 → B2 | 0 → 0 |
| The Ur-Dragon mid 200            | 37 → 40 | 10 → 10 | yes → yes     | W16/19 U16/18 B15/23 R21/28 G15/18 → W17/19 U16/16 B19/23 R19/28 G18/18 | 0.65 → 0.68 | B3 → B2 | 1 → 0 |
| The Ur-Dragon mid 500            | 37 → 40 | 10 → 10 | yes → yes     | W17/23 U15/16 B15/16 R24/24 G15/18 → W17/19 U19/18 B17/16 R19/24 G19/18 | 0.74 → 0.79 | B4 → B3 | 1 → 1 |
| Zethi empty 50                   | 49 → 34 | 49 → 16 | no → yes      | W22/19 U27/26 → W22/19 U25/26                                           | 1.04 → 0.96 | B4 → B2 | 1 → 0 |
| Zethi empty 200                  | 37 → 35 | 10 → 10 | yes → yes     | W28/19 U27/26 → W26/19 U24/26                                           | 1.04 → 0.92 | B4 → B3 | 3 → 3 |
| Zethi empty 500                  | 37 → 35 | 10 → 10 | yes → yes     | W27/19 U26/26 → W26/23 U24/26                                           | 1 → 0.92    | B5 → B3 | 8 → 3 |
| Zethi mid 50                     | 37 → 35 | 18 → 10 | yes → yes     | W22/24 U30/26 → W27/19 U27/26                                           | 0.92 → 1.04 | B4 → B2 | 1 → 0 |
| Zethi mid 200                    | 37 → 35 | 10 → 10 | yes → yes     | W25/19 U30/26 → W24/19 U31/26                                           | 1.15 → 1.19 | B4 → B3 | 5 → 3 |
| Zethi mid 500                    | 37 → 35 | 10 → 10 | yes → yes     | W26/19 U30/26 → W27/19 U29/26                                           | 1.15 → 1.12 | B5 → B3 | 8 → 3 |
| Korvold empty 50                 | 41 → 38 | 41 → 23 | no → yes      | B15/19 R10/19 G16/19 → B21/19 R20/19 G20/19                             | 0.53 → 1.05 | B4 → B2 | 1 → 0 |
| Korvold empty 200                | 37 → 38 | 10 → 11 | yes → yes     | B27/19 R21/19 G25/19 → B25/19 R25/19 G24/19                             | 1.11 → 1.26 | B4 → B3 | 3 → 3 |
| Korvold empty 500                | 37 → 38 | 10 → 12 | yes → yes     | B24/19 R19/19 G26/19 → B28/19 R21/19 G22/19                             | 1 → 1.11    | B4 → B3 | 6 → 3 |
| Korvold mid 50                   | 37 → 37 | 10 → 10 | yes → yes     | B25/19 R19/19 G22/19 → B23/19 R19/19 G19/19                             | 1 → 1       | B4 → B3 | 0 → 1 |
| Korvold mid 200                  | 37 → 38 | 10 → 11 | yes → yes     | B25/19 R20/18 G24/19 → B24/19 R23/19 G22/19                             | 1.11 → 1.16 | B4 → B3 | 4 → 3 |
| Korvold mid 500                  | 37 → 38 | 9 → 10  | yes → yes     | B24/19 R18/19 G24/19 → B24/19 R25/19 G22/19                             | 0.95 → 1.16 | B4 → B3 | 5 → 3 |
| Meren of Clan Nel Toth empty 50  | 37 → 35 | 32 → 25 | yes → yes     | B25/26 G17/28 → B21/24 G24/28                                           | 0.61 → 0.86 | B2 → B2 | 0 → 0 |
| Meren of Clan Nel Toth empty 200 | 37 → 37 | 14 → 14 | yes → yes     | B35/28 G20/26 → B30/28 G25/26                                           | 0.77 → 0.96 | B3 → B3 | 2 → 2 |
| Meren of Clan Nel Toth empty 500 | 37 → 37 | 10 → 10 | yes → yes     | B33/29 G22/26 → B31/28 G24/23                                           | 0.85 → 1.04 | B4 → B3 | 4 → 3 |
| Meren of Clan Nel Toth mid 50    | 37 → 37 | 15 → 15 | yes → yes     | B33/26 G24/28 → B28/26 G29/28                                           | 0.86 → 1.04 | B2 → B2 | 0 → 0 |
| Meren of Clan Nel Toth mid 200   | 37 → 36 | 10 → 10 | yes → yes     | B35/28 G24/28 → B32/28 G25/23                                           | 0.86 → 1.09 | B4 → B3 | 1 → 3 |
| Meren of Clan Nel Toth mid 500   | 37 → 36 | 10 → 10 | yes → yes     | B33/29 G23/23 → B30/28 G24/19                                           | 1 → 1.07    | B4 → B3 | 6 → 3 |
| Yuriko empty 50                  | 37 → 38 | 18 → 20 | yes → yes     | U26/28 B21/23 → U25/28 B25/23                                           | 0.91 → 0.89 | B2 → B2 | 0 → 0 |
| Yuriko empty 200                 | 37 → 39 | 12 → 12 | yes → yes     | U30/29 B23/24 → U28/29 B30/23                                           | 0.96 → 0.97 | B4 → B2 | 1 → 0 |
| Yuriko empty 500                 | 37 → 39 | 10 → 10 | yes → yes     | U30/29 B25/26 → U27/29 B30/26                                           | 0.96 → 0.93 | B4 → B3 | 5 → 2 |
| Yuriko mid 50                    | 37 → 38 | 10 → 10 | yes → yes     | U28/29 B23/23 → U27/29 B26/23                                           | 0.97 → 0.93 | B2 → B2 | 0 → 0 |
| Yuriko mid 200                   | 37 → 38 | 10 → 10 | yes → yes     | U32/29 B22/23 → U29/28 B26/23                                           | 0.96 → 1.04 | B4 → B3 | 1 → 1 |
| Yuriko mid 500                   | 37 → 39 | 9 → 10  | yes → yes     | U33/28 B22/26 → U30/29 B27/26                                           | 0.85 → 1.03 | B4 → B3 | 4 → 2 |
| Thrasios empty 50                | 69 → 54 | 68 → 52 | yes → yes     | W14/16 U21/19 B14/16 G23/19 → W13/18 U14/19 B13/18 G20/28               | 0.88 → 0.71 | B4 → B3 | 0 → 1 |
| Thrasios empty 200               | 47 → 33 | 47 → 28 | no → yes      | W8/19 U15/26 B8/19 G16/28 → W11/19 U14/28 B9/19 G10/28                  | 0.42 → 0.36 | B4 → B3 | 5 → 3 |
| Thrasios empty 500               | 37 → 33 | 21 → 19 | yes → yes     | W16/19 U22/19 B13/19 G18/28 → W14/19 U18/26 B13/19 G17/28               | 0.64 → 0.61 | B5 → B3 | 9 → 3 |
| Thrasios mid 50                  | 55 → 38 | 53 → 36 | yes → yes     | W11/18 U21/26 B11/18 G18/19 → W9/18 U13/26 B9/18 G13/28                 | 0.61 → 0.46 | B4 → B3 | 3 → 2 |
| Thrasios mid 200                 | 37 → 33 | 29 → 13 | yes → yes     | W12/19 U19/26 B9/19 G11/28 → W20/19 U15/26 B14/19 G10/28                | 0.39 → 0.36 | B4 → B3 | 6 → 3 |
| Thrasios mid 500                 | 37 → 34 | 10 → 10 | yes → yes     | W20/19 U27/26 B16/19 G17/28 → W21/26 U21/23 B17/19 G17/28               | 0.61 → 0.61 | B5 → B3 | 9 → 3 |
| Ghave empty 50                   | 37 → 39 | 14 → 12 | yes → yes     | W20/19 B19/18 G29/26 → W25/23 B23/18 G27/24                             | 1.05 → 1.09 | B4 → B2 | 1 → 0 |
| Ghave empty 200                  | 37 → 38 | 7 → 10  | yes → yes     | W24/24 B20/19 G30/19 → W24/24 B20/18 G30/19                             | 1 → 1       | B4 → B3 | 1 → 2 |
| Ghave empty 500                  | 37 → 38 | 6 → 10  | yes → yes     | W24/19 B22/19 G31/19 → W26/24 B19/18 G28/19                             | 1.16 → 1.06 | B4 → B3 | 4 → 3 |
| Ghave mid 50                     | 37 → 38 | 6 → 10  | yes → yes     | W21/18 B19/19 G30/28 → W20/23 B19/18 G30/28                             | 1 → 0.87    | B4 → B3 | 0 → 1 |
| Ghave mid 200                    | 37 → 38 | 5 → 10  | yes → yes     | W23/23 B21/18 G30/26 → W21/23 B21/18 G33/26                             | 1 → 0.91    | B4 → B3 | 2 → 3 |
| Ghave mid 500                    | 37 → 38 | 5 → 10  | yes → yes     | W24/19 B22/26 G30/19 → W22/24 B22/18 G31/24                             | 0.85 → 0.92 | B4 → B3 | 3 → 3 |
| Omnath empty 50                  | 43 → 39 | 43 → 26 | no → yes      | W7/23 U7/18 R8/18 G21/28 → W16/19 U16/18 R14/18 G22/28                  | 0.3 → 0.78  | B4 → B2 | 2 → 0 |
| Omnath empty 200                 | 37 → 39 | 10 → 16 | yes → yes     | W20/23 U18/19 R17/18 G22/28 → W21/23 U18/19 R16/18 G24/28               | 0.79 → 0.86 | B4 → B3 | 3 → 2 |
| Omnath empty 500                 | 37 → 39 | 13 → 16 | yes → yes     | W16/23 U18/19 R19/18 G24/24 → W21/23 U20/19 R20/18 G21/24               | 0.7 → 0.88  | B4 → B3 | 5 → 3 |
| Omnath mid 50                    | 37 → 40 | 16 → 15 | yes → yes     | W13/23 U12/18 R14/18 G26/28 → W22/23 U18/18 R16/18 G20/28               | 0.57 → 0.71 | B4 → B3 | 1 → 1 |
| Omnath mid 200                   | 37 → 40 | 14 → 16 | yes → yes     | W14/23 U12/18 R15/16 G28/24 → W19/23 U16/16 R15/16 G25/26               | 0.61 → 0.83 | B4 → B3 | 2 → 2 |
| Omnath mid 500                   | 37 → 39 | 14 → 16 | yes → yes     | W14/23 U15/19 R16/16 G27/24 → W20/23 U18/19 R17/16 G22/24               | 0.61 → 0.87 | B5 → B3 | 7 → 3 |

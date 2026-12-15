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

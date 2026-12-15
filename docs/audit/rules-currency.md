# Rules currency audit (2026-12-15)

Sources: Wizards 2026-12-14 Brackets Beta Update and Banned/Restricted posts, 2026-02-09 post, commanderbrackets.com changelog, local CR (effective 2026-11-06). Data branch built 2026-12-14T17:27Z.

## 1. Banned list (no list in code; `leg.commander` comes from Scryfall)

- Official changes since the data was built: Griselbrand and Sylvan Primordial unbanned 2026-12-14. Data still shows both banned (cards.v2 `leg` first letter "b"). Fix: nightly data run after Scryfall catches up; no code change. Sev: medium, self-heals.
- Earlier: Biorhythm unbanned 2026-02-09 (already in data as legal+gc); Lutri companion-only ban matches `deck.ts:213` and `overrides.ts:39-50`. Iona, Sundering Titan, Jeweled Lotus still banned (match).
- `deck.ts:206-208` comment says Scryfall reports Lutri "banned"; data now says commander legal. Behaviour is right, comment stale. Sev: low.

## 2. Game Changers and brackets (big change 2026-12-14; code is the pre-change model)

- GC list: data has 53 (Feb 2026). Official is now 59: added Griselbrand, Sylvan Primordial, Entomb, Demonic Consultation, Tainted Pact, Displacer Kitten, Mana Drain, Mox Opal, Mox Amber, Gemstone Caverns; removed Biorhythm, Coalition Victory, Consecrated Sphinx, Panoptic Mirror. Source is `is:gamechanger`, so it follows Scryfall; verify gc count = 59 after next run. Sev: medium, self-heals.
- `bracket.ts:16-22` names wrong: now 1 Exhibition, 2 Battlecruiser, 3 Clash, 4 High-Power, 5 Unlimited (cEDH is a subset of 5). Also `bracket.ts:2-4` comment. Sev: high (user-facing).
- `bracket.ts:133` starts at 2, never returns 1 or 5. New: B1/B2 allow 0 GC; B3 up to 3 GC and none of the 12 Permanent Fast Mana GCs; B4 up to 6 GC, up to 3 fast mana; B5 no limits. Fix: 0 GC -> 1/2 (need intent flag, or report "1-2"), 1-3 GC no fast mana -> 3, 4-6 or fast mana (<=3) -> 4, >6 GC or >3 fast mana or MLD -> 5. Current `:138-139` (gc>3 -> 4) is off by one tier and has no tier above 4. Sev: high.
- Fast mana category missing entirely. Official 12: Ancient Tomb, Chrome Mox, Gaea's Cradle, Gemstone Caverns, Grim Monolith, Lion's Eye Diamond, Mana Vault, Mishra's Workshop, Mox Amber, Mox Diamond, Mox Opal, Serra's Sanctum. Add a name list in bracket.ts. Sev: high.
- `bracket.ts:140` mass land denial -> 4 is wrong: MLD is now barred in brackets 1-4, so MLD -> 5. Sev: high.
- `bracket.ts:141-142` extra turns: rule is now intent, rule of thumb at most one extra-turn card in B1-3. One card should not force B3; use >=2 -> 4 (allowed in B4), 1 -> no change. Sev: medium.
- `bracket.ts:143-144` tutors raise bracket: tutor limits were removed from B1-3 on 2025-10-21 and none exist now. Keep tutors in the power score only. Sev: medium.
- `bracket.ts:145-147` combos: B1-3 allow no two-card combos (the "before turn six" wording is gone); B4+ allow them. Any known two-card combo -> 4 (not >=3 -> 4, 1-2 -> 3). `power.ts:144-157` counts two-card combos, which is correct input. Sev: high.
- `bracket.ts:27-47` MLD list: could not verify against Wizards' example list (not in the fetched pages). Winter Orb, Stasis, Hokori are stax, not MLD by the official wording. Review. Sev: low. Regex at `:100` misses "sacrifice/return all lands". Sev: low.
- `pod.test.ts:75-76` encodes the old tiers (1-3 GC -> 3); update with the fix.

## 3. Deck validation (commander.ts, deck.ts): no wrong behaviour found

- Correct: 903.3 incl. Vehicle and Spacecraft-with-P/T (`commander.ts:51-61`), "can be your commander" (:37), partner/with/friends forever/Partner-text, Choose a Background, Doctor's companion with 702.124f/g/k/m, 903.5a-d, basic-land-type split 903.5d, singleton plus "any number"/"up to N" (`card-helpers.ts:139-148`: Relentless Rats, Shadowborn Apostles, Hare Apparent, Seven Dwarves, Nazgul), Lutri companion ban.
- Gap: CR 903.5e (commander ability that changes deck construction, e.g. "A deck with this commander can have ...") is not implemented; `deck.ts:174-203` would flag legal cards. Sev: low (few cards).
- Gap: 903.11a same-name check for companion, acknowledged at `deck.ts:270`. Sev: low. Other companions only warn (`:290-297`). Sev: low.
- `deck.ts:108`: more than two commanders cites 702.124a; the rule is 702.124g. `deck.ts:121`: message says "legendary creature" but Vehicles, Spacecraft and "can be" cards also qualify. Sev: low.
- 903.5b says cards with interchangeable names (CR 201.3) count as one; `deck.ts:89` keys on Scryfall name only. Sev: low.

## 4. CR 903 (2026-11-06) vs app

Nothing in 903.1-903.11 conflicts. 903.4b (commander colour choice) and 903.5e unhandled (above). Hybrid colour identity change was shelved by Wizards in Feb 2026, so `ci` use is right.

## Resolved (T-178, 2026-12-15)

- CR 903.5e: `deckConstruction()` in `commander.ts` reads the commander's Rulebreaker-style abilities (Seluma, Maular, Grizzlegom, Tolabow, Valko Indorian, The Everforger, The Unluckiest Planeswalker, The Paradise Bird, The Waffle Restaurant, Whtz, The Covert Blue Mage) and `validateCommanderDeck` applies them: colour identity and basic-land-type exceptions, Tolabow's one extra colour for instants and sorceries, no maximum size (still minimum 100). Abilities it cannot check from card data (The Generational Historian's year, Byode's Universes Beyond) give a `CONSTRUCTION_UNVERIFIED` warning citing 903.5e. Banned and legality checks are unchanged (113.6n). Copy limits ("any number of", "up to N") were already correct and now have real-card tests.
- CR 903.11a: a companion with the same name as any starting-deck card (commander included) is an error (`COMPANION_IN_DECK`); its colour identity is checked against the commander's own identity (a Rulebreaker ability does not widen it). Conditions are now verified for Gyruda, Kaheera, Lurrus, Obosh, Umori, Keruga, Yorion (needs 120 cards, so only a no-maximum commander can use it), Jegantha and Lutri. Zirda (activated abilities), Treizeci (nostalgic) and Lutri, Pauper Otter (expansion symbols) stay "not verified" warnings.
- Citations: more than two commanders now cites 702.124g; the invalid-commander message lists Vehicle, Spacecraft and "can be your commander".
- Review fixes: Jegantha reads the front face only, except split cards, which use both halves (CR 712.6a, 709.4b); Umori and Lurrus use both halves' types for split cards (709.4c). CR 903.4b: Clara Oswald, The Prismatic Piper and Faceless One have an empty `ci` because their colour is chosen before the game; `chosenColours` (by commander name) on the validator input adds it to the deck's colour identity, and with no choice the identity is not checked and a `COLOUR_CHOICE` warning says so. `chosenExtraColour` fixes Tolabow's extra colour instead of guessing it.
- Still open: 903.5b interchangeable names (CR 201.3) are not merged (low).

# Bracket model

How EDH Lab estimates a deck's Commander bracket (`packages/core/src/pod/bracket.ts`). The brackets are
table guidelines, not rules; the estimate is a starting point for the pre-game talk.

## Sources (checked 2026-12-15)

- Wizards of the Coast, "Commander Brackets Beta Update", 2026-12-14:
  https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026
- Wizards of the Coast, "Introducing Commander Brackets Beta", 2025-02-11 (mass land denial definition):
  https://magic.wizards.com/en/news/announcements/introducing-commander-brackets-beta

## The five brackets

| #   | Name                      | Game Changers | Of those, fast mana | Extra turns                                               | Two-card combos | Mass land denial |
| --- | ------------------------- | ------------- | ------------------- | --------------------------------------------------------- | --------------- | ---------------- |
| 1   | Exhibition                | 0             | 0                   | no intent to take several (rule of thumb: at most 1 card) | no              | no               |
| 2   | Battlecruiser             | 0             | 0                   | same                                                      | no              | no               |
| 3   | Clash                     | up to 3       | 0                   | same                                                      | no              | no               |
| 4   | High-Power                | up to 6       | up to 3             | allowed                                                   | allowed         | no               |
| 5   | Unlimited (includes cEDH) | any           | any                 | allowed                                                   | allowed         | allowed          |

Tutors have no limit of their own: the strong ones are Game Changers. They still raise the power score.

## How the estimate works

Each check finds the lowest bracket whose limit the deck meets; the deck's bracket is the highest of those.
The floor is 2. Bracket 1 differs from 2 by intent (theme first), which a card list cannot show, so it is
only returned when the caller passes `themeFirst: true` and nothing pushes the deck higher.

- Game Changers: the card's `gc` flag, from Scryfall's `game_changer` field (`is:gamechanger`), set in
  `packages/data/src/scryfall/compact.ts`. So the list follows Scryfall after the nightly data run.
- Permanent Fast Mana: Scryfall does not tag Game Changer categories, so the 12 cards are a name list in
  `GAME_CHANGER_FAST_MANA`: Ancient Tomb, Chrome Mox, Gaea's Cradle, Gemstone Caverns, Grim Monolith,
  Lion's Eye Diamond, Mana Vault, Mishra's Workshop, Mox Amber, Mox Diamond, Mox Opal, Serra's Sanctum.
  A listed card also counts as a Game Changer, so the estimate is right before the card data catches up.
- Mass land denial: a name list plus text (destroy, exile, sacrifice or return all lands). Wizards' definition
  covers cards that "regularly destroy, exile, and bounce other lands, keep lands tapped, or change what mana
  is produced by four or more lands per player without replacing them"; examples Armageddon, Ruination,
  Sunder, Winter Orb, Blood Moon. Winter Orb, Stasis and Hokori stay on the list (they keep lands tapped).
- Extra turns: cards whose text grants an extra turn. Two or more cards means bracket 4.
- Two-card combos: `comboCount`, from Commander Spellbook via `bracketCombos` (two cards, infinite, win or
  lock). Any one means bracket 4. Unknown when the caller has no combo data.

## What changed on 2026-12-14

- Names: Core, Upgraded, Optimized, cEDH became Battlecruiser, Clash, High-Power, Unlimited.
- Old brackets 4 and 5 merged into 5 (Unlimited); the new 4 caps Game Changers at 6.
- New Permanent Fast Mana category: none in bracket 3, up to 3 in bracket 4.
- Mass land denial is now barred up to bracket 4 (was allowed in 4).
- Two-card combos: none in brackets 1-3 (the "before turn six" wording is gone).
- Game Changers: +10 (Griselbrand, Sylvan Primordial, Entomb, Demonic Consultation, Tainted Pact, Displacer
  Kitten, Mana Drain, Mox Opal, Mox Amber, Gemstone Caverns), -4 (Biorhythm, Coalition Victory, Consecrated
  Sphinx, Panoptic Mirror); 59 in all. This comes through the data, not code.

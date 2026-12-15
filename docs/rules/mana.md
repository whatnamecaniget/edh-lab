# Rules module: mana, costs and payment (T-162)

`packages/core/src/rules/mana/` — pure, deterministic TypeScript; all state is plain JSON (pools, costs, plans
cross the relay and live in IndexedDB). It reuses the simulator's mana masks (`sim/types.ts` MANA) and mana cost
parser (`sim/cost.ts`), and the card helpers (`card-helpers.ts`).

## What is enforced

| Area                                                                                                                                                           | Rules                                 |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Mana symbols: generic, coloured, {C}, hybrid, {C/W}, two-brid {2/W}, Phyrexian and hybrid Phyrexian, snow, X                                                   | CR 107.3a, 107.4a–h, 202.3            |
| Total cost: increases, then reductions (generic floored at {0}, the rest off X; coloured reductions also hit hybrid/Phyrexian/two-brid symbols of that colour) | CR 601.2f, 118.7a–g, 107.4h           |
| Commander tax {2} per previous cast from the command zone                                                                                                      | CR 903.8                              |
| No mana cost is unpayable (and stays so when increased)                                                                                                        | CR 118.6, 118.6a                      |
| Additional costs: {T}, {Q}, pay life, sacrifice, discard, exile, remove counters                                                                               | CR 118.8, 107.5, 107.6, 119.4         |
| Kicker / multikicker; convoke, delve, improvise as ways to pay                                                                                                 | CR 702.33, 702.51a, 702.66a, 702.126a |
| Mana abilities from Oracle text and basic land types; spells and targeted abilities are not mana abilities                                                     | CR 605.1a, 605.5a–b, 305.6            |
| Predefined mana tokens: Treasure, Gold, Powerstone, Vibranium, Heartwood (+ Eldrazi Spawn/Scion); Food makes none                                              | CR 111.10                             |
| Commander colour identity mana (Command Tower, Arcane Signet, Path of Ancestry); none without a commander, none for a colourless identity                      | CR 903.4, 903.4f, 106.5               |
| "Could produce" mana (Exotic Orchard, Fellwar Stone, Reflecting Pool) from caller context                                                                      | CR 106.7                              |
| Tapped permanents can't tap; summoning-sick creatures can't use {T}/{Q}                                                                                        | CR 107.5, 302.6                       |
| Life payments only with enough life (Phyrexian, Mana Confluence, costs)                                                                                        | CR 119.4, 118.3                       |
| Snow mana only from snow sources (and snow mana in the pool)                                                                                                   | CR 107.4h                             |
| Mana pool: types, source, snow, restriction, "keep" flag; empties at step end, Birgi-style mana at turn end                                                    | CR 106.4, 106.4a, 500.5               |
| Spending restrictions: commander, artifact (Powerstone), creature, multicoloured, legendary; hook for others                                                   | CR 106.6                              |
| Activation order: a Signet or filter land is activated only with mana made before it                                                                           | CR 601.2g, 602.2b                     |

## How the solver works

`canPayCost` and `autoPay` match every demand (one per symbol; generic one at a time) to one mana a source can
make: a bipartite matching by augmenting paths, exact for a fixed choice of abilities. Sources whose abilities
each make one mana for no mana cost (lands, Talismans, Birds, Treasure) are merged into one mana of the union of
their types, which is exact because only one of them can be activated. Multi-mana or mana-cost abilities
(Gilded Lotus, Crystal Vein, Signets, filter lands) are enumerated (up to 4096 combinations). Abilities with a
mana cost add their cost as demands; a relaxed matching is checked for a cycle in "who paid whom" and, if there
is one, activation orders are searched (all orders up to 5 such abilities) so the plan can always be carried out.
Two-brid and Phyrexian choices (CR 601.2b) are enumerated, preferring mana for Phyrexian (or life with
`phyrexian: "prefer-life"`) and colour for two-brid; a choice is skipped at once when a colour, snow or amount
bound rules it out. Restricted mana (CR 106.6) is checked per use: mana may pay the cost (against `purpose`)
and/or a mana ability's own cost (as an ability), so Powerstone mana feeds a Signet but not a creature spell, and
Ancient Ziggurat mana pays a creature but not a Signet. Each call may try at most 3000 matchings (6000 for
autoPay); past that, canPayCost answers false and autoPay gives the reason "search" ("pay it by hand").

`autoPay` then removes sources from a payable set, most valuable first — sacrifice (10000), life or damage
(1000 per point), mana-cost abilities, flexible colours (10 per colour), colours no untapped source would still
make (40), `keepTypes` (200) — while the rest still pays, tries both "keep multi-mana sources" and "tap them
first", and keeps the cheapest plan (penalties + 30 per wasted mana − 5 per colour still available). So a Forest
pays generic before a Command Tower, Sol Ring pays {2} alone but not {1}, a Talisman's free {C} pays generic, and
a Treasure is sacrificed only when nothing else pays. Floating mana is spent first. Excess mana goes back into the
pool (with source, snow and restriction).

Tests prove soundness and completeness on random boards: simple boards against the simulator's exact Hall's
theorem check (`sim/mana.ts`), complex boards (filters, Signets, Lotus, Crystal Vein, Treasure, snow, pool mana,
life) against a brute force over every activation order and mana choice, and every plan is replayed step by step
by an independent checker (`test/rules/mana/helpers.ts`). `MANA_FUZZ=40` runs 26 000 cases locally.

Speed (shared dev machine, under load): `canPayCost` ≈ 25–45 µs per card on an 18-source Commander board (an
8-card hand in 0.2–0.4 ms); `autoPay` ≈ 0.7–1.5 ms per card; worst seen on 16 filter lands/Signets/Lotus: 9 ms
canPay, 27 ms autoPay; unpayable Reaper King or ten Phyrexian symbols against 12 Signets: under 7 ms.
`mana.perf.test.ts` holds loose budgets.

## Deliberately manual

- Mana in amounts the text counts: Cabal Coffers, Gaea's Cradle, Nykthos, Priest of Titania, Everflowing
  Chalice, storage lands, "X mana" — listed in `ManaSourceProfile.manual` for a "resolve manually" button.
- Fetch lands and other non-mana abilities (CR 605.1a: they search the library) — not mana sources at all.
- Abilities with other costs: sacrifice another permanent (Phyrexian Altar), discard (Lion's Eye Diamond),
  exile from hand (Spirit Guides) — parsed (`otherCosts`, `zone: "hand"`) but never activated by autoPay.
- "Activate only if …" (Tainted Field): used only when `conditionHolds` says so.
- Additional costs needing a choice (sacrifice a creature, discard a card, exile …) come back in
  `plan.choices`; alternative costs (Force of Will) are listed as text in `cardCosts().alternatives`; the engine reads the ones it
  pays itself (mana, life, cards exiled from the hand, evoke, overload) in `engine/cards.ts` `alternativeCosts` (T-182b).
- Spells that add mana (Dark Ritual) resolve on the stack (CR 605.5b): the engine adds their mana to the pool.

## Public API (`rules/mana/index.ts`)

- Costs: `parseManaRequirement`, `manaCost(symbols, {x, additional})`, `withX`, `resolveX`,
  `applyCostModifiers(cost, [CostModifier])`, `commanderTax(previousCasts)`, `cardCosts(card)` →
  `{cost, kicker?, alternatives}`, `withKicker`, `addCost`, `addRequirements`, `parseCostClause`,
  `requirementSize`, `formatRequirement`, `EMPTY_REQUIREMENT`.
- Sources: `parseManaSource(card, {face})` → `ManaSourceProfile` (abilities, manual lines, snow, entersTapped,
  noUntap, damageWhenTapped), `manaSourceState(id, profile, {tapped, sick, chosenColour, counters})`,
  `tokenManaSource(name)`, `TOKEN_MANA_TEXT`, `parseManaAbilityLine`, `parseProduction`, `parseRestriction`,
  `basicLandTypeAbilities`, `productionMask`.
- Paying: `canPayCost(cost, pool, sources, options)` → boolean; `autoPay(cost, sources, options)` →
  `PaymentResult` (`{ok: true, plan}` with ordered activations, spent mana, Phyrexian/two-brid announcements,
  convoke/improvise/delve, life, damage, sacrificed, choices, pool after) or `{ok: false, reasons}` (shortest list,
  plain sentences: "Needs 2 green mana, you can make 1."); `maxPayableX`; `restrictionAllows`.
- Pool: `EMPTY_MANA_POOL`, `addMana`, `removeFromPool`, `poolCounts`, `poolTotal`, `formatPool`,
  `emptyManaPool(pool, {endOfTurn})` → `{pool, lost}`.
- Masks: `MANA_TYPES`, `COLOURS_MASK`, `ANY_TYPE`, `GENERIC_ONLY`, `typeMask`, `maskTypes`, `maskSymbol`,
  `coloursMask`. Names avoid the simulator's `canPay`, `ManaPool` and `PayResult`, so the module can be
  re-exported from the package root.

Adapter notes for the engine: set `sick` only for creatures without haste (CR 702.10c); pass
`commanderIdentity` as the combined identity of all commanders (partners, backgrounds), `null` with none;
`handSize` after the spell left the hand (CR 601.2a); `exclude` the permanent whose {T} is in the cost.

## Known gaps

- Counting mana (above), affinity and other "costs {1} less for each …" reductions: the engine computes them and
  passes a `CostModifier`.
- Repeatable non-tap mana abilities (rare) are used at most once per payment.
- Mana abilities granted by other permanents (Chromatic Lantern's lands, Cryptolith Rite) are not read from the
  granting card: the engine adds them to the affected sources.
- "Kicker A and/or B" (two kicker costs) reads only the last one; half mana ({HW}) and Un-symbols are ignored.
- Triggered mana abilities (Mana Reflection, Utopia Sprawl, Wild Growth) and replacement effects on mana.
- autoPay's choice of sources is heuristic (minimal and usually what a player would tap), not a global optimum;
  feasibility is exact up to the caps (4096 ability combinations, 3000 matchings per call, activation orders
  for at most 5 mana-cost abilities in a cycle, else index and reverse order; autoPay scores at most 24 payable
  combinations).
- Restriction codes beyond the five built in go through the `canSpend` hook (default: not spendable).

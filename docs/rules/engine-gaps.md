# Rules engine: known gaps (T-180 scenario corpus)

The scenario corpus (`packages/core/test/engine/corpus/`, 148 scenarios with real cards from the data branch,
each named with its Comprehensive Rules number) plays well-known Commander interactions through the engine with
the oracle-text effects runtime. Every bug it found was fixed (below) or is listed here.

Priorities:

- **A**: the engine gives a wrong result silently. None are left open: every A found was fixed or turned into a
  manual window or reminder.
- **B**: the players need a manual window or reminder, and none opens.
- **C**: not automated, but a manual window, reminder or "resolve manually" (`requestManual`) covers it.

## Fixed in T-180 (were A unless noted)

| Area        | Bug                                                                                                                                                                                                                      | Fix                                                                                                                                                                |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Stack       | Spells whose first paragraph is a rule about the spell ("This spell can't be countered.", "Split second", an alternative cost) had no targets: Dovin's Veto, Krosan Grip, Force of Will, Fierce Guardianship (CR 601.2c) | `cards.ts` `spellAbility` takes the spell paragraph that has targets or modes                                                                                      |
| Stack       | Stifle, Tale's End: a manual window that can't take an ability off the stack (B)                                                                                                                                         | `runtime-effects.ts` counters the targeted stack objects (CR 701.6a)                                                                                               |
| Stack       | Swan Song: "its controller" of the countered spell got no Bird (CR 608.2h)                                                                                                                                               | the runtime binds `ControllerOf(target)` of stack targets before the effect runs                                                                                   |
| Combat      | Fog, Holy Day, Spore Frog resolved, then combat damage was dealt anyway (CR 615.1)                                                                                                                                       | the runtime keeps the turn; `ContinuousMods.preventCombatDamage` reaches combat                                                                                    |
| Combat      | "Whenever ~ blocks / becomes blocked" never triggered (Pride Guardian, Razorclaw Bear; CR 509.1i, 509.3c)                                                                                                                | new `blocks` trigger event                                                                                                                                         |
| SBA         | A planeswalker that lost its last loyalty counter never died (the table drops a counter kind at 0; CR 704.5i)                                                                                                            | `PermanentInfo.hadLoyalty`; SBA reads missing loyalty as 0                                                                                                         |
| SBA         | Platinum Angel's controller lost at 0 life (CR 101.2); after the first fix the skipped loss kept SBAs "changing" forever (review)                                                                                        | `SbaPlayer.cantLose`: the SBA module reports no loss at all                                                                                                        |
| Continuous  | Pumps were appended again on every later resolution: Giant Growth became +12/+12 after two more spells (CR 613.4c)                                                                                                       | `effects/commit.ts` keeps only the pumps/restrictions a resolution added; expired ones are dropped                                                                 |
| Control     | Act of Treason's control never went back (CR 514.2)                                                                                                                                                                      | `controlRevertsTo` + optional `AbilityRuntime.endOfTurn` hook, run in cleanup; a later control change without a duration (Agent of Treachery) clears it (CR 613.7) |
| Control     | Control Magic changed nothing; Clone entered as a 0/0 and died (CR 613.1b, 707.2)                                                                                                                                        | both open an entering manual window (now C)                                                                                                                        |
| Mana        | Every mana ability was also offered as a stack ability (CR 605.3b)                                                                                                                                                       | `runtime.ts` reads the whole "cost: effect" line                                                                                                                   |
| Mana        | Auto-pass passed a player who had just made mana: it emptied unused (CR 106.4)                                                                                                                                           | a seat with floating mana that empties this step isn't auto-passed while it can still spend it (CR 500.5)                                                          |
| Mana        | "Green spells you cast cost {1} less" (Emerald Medallion) wasn't applied, so legal casts were refused (B)                                                                                                                | colour filters on cost modifiers (`CostModData.colours`)                                                                                                           |
| Triggers    | "Whenever you gain / an opponent loses life" never triggered (Ajani's Pridemate; CR 119.9, 603.2)                                                                                                                        | new `life` trigger event from effects, combat damage, lifelink and life payments                                                                                   |
| Triggers    | Sacrificed, put into a graveyard, tokens created, plays a land, is dealt damage (only the permanent dealt it), becomes the target: never triggered                                                                       | a "check whether this triggers" reminder when an event plausibly matches (now C)                                                                                   |
| Triggers    | Discards, searches, tapped/untapped, tapped for mana, cycled, counters put, class level: never triggered                                                                                                                 | a reminder when the permanent enters (B; engine events in T-182a, below)                                                                                           |
| Triggers    | A move made by hand in a manual window (a sacrifice paid by hand, a reanimation by hand) fired no leaves/enters triggers (Viscera Seer + Blood Artist; CR 603.6)                                                         | `core.ts` `triggersAround` for manual actions                                                                                                                      |
| Multiplayer | The monarch was stored but never drew (CR 726.2)                                                                                                                                                                         | an end-step reminder on the stack (C; automated in T-182a)                                                                                                         |
| Control     | Control Magic leaving: nothing said its control effect ended (B)                                                                                                                                                         | a reminder on the stack (now C)                                                                                                                                    |

Verification (2026-12-15): `ENGINE_FUZZ=100` green; `EFFECTS_FUZZ=30` green after the review fixes, 29 027 steps, 4 677 resolutions,
**58.3% automated** (37.1% before: most of the difference is mana abilities no longer offered as stack abilities).

Engine hooks added (all additive): `PermanentInfo.hadLoyalty`, `CostModData.colours`,
`ContinuousMods.preventCombatDamage`, `TriggerEvent` kinds `life` and `blocks`, `AbilityRuntime.endOfTurn`,
`core.triggersAround`.

## Fixed in T-182a (engine events for the B trigger items)

| Area        | Gap                                                                                                                                   | Fix                                                                                                                                                                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Triggers    | Discards had no engine event (B): Megrim, Liliana's Caress, Waste Not got a reminder on entering                                      | `discard` event (CR 701.9a) from effects, the cleanup discard (514.1) and a hand-to-graveyard move in a manual window; once per card (603.2c), filters read the card ("discards a creature card")                                                                            |
| Triggers    | Searches (B): Archivist of Oghma                                                                                                      | `search` event (CR 701.23a) when an effect's search is answered, or a whole library is looked at in a manual window ("Search library"); only a search of the player's own library ("their library"); the look closes with the manual window                                  |
| Triggers    | Tapped / untapped (B): Chrome Companion, Oreskos Sun Guide                                                                            | `tap` event (CR 701.26) from every engine, effect and manual tap or untap (attacking, costs, mana, the untap step); entering tapped isn't one (603.2e), nor tapping a permanent in its own "enters" window (a shockland not paid for)                                        |
| Triggers    | Tapped for mana (B): Wild Growth, Crypt Ghast                                                                                         | `tappedForMana` event (CR 605.1b) from mana abilities and auto-pay; a trigger that only adds mana is a mana ability, resolved at once without the stack (`TriggerInstance.manaAbility`, 605.4a); triggers set off while paying for a spell wait until it is cast (CR 601.2i) |
| Triggers    | Counters put (B): Fathom Mage, Herd Baloth                                                                                            | `counters` event (CR 122.6, entering with counters included); "a +1/+1 counter" triggers per counter, "one or more" once (603.2c)                                                                                                                                            |
| Triggers    | Class level (B): "When this Class becomes level N"                                                                                    | the effects runtime does "Level N" itself (no manual window), keeps the level (`ObjectState.classLevel`) and fires `classLevel` (CR 717.2a)                                                                                                                                  |
| Triggers    | Cycled (B): "When you cycle ~" (Krosan Tusker)                                                                                        | cycling is a manual action: a card with cycling discarded by hand gets a "check whether this triggers" reminder for its cycle trigger (CR 702.29c; now C)                                                                                                                    |
| Triggers    | The "reminder when it enters" for these trigger kinds                                                                                 | removed: every one of them now has an engine event (or the cycling reminder above)                                                                                                                                                                                           |
| Class       | Abilities under a higher class level bar worked at level 1 (Wizard Class's level 3 draw trigger; A)                                   | triggers, statics and replacements of a Class count only up to its level (CR 717.2a, 717.2d)                                                                                                                                                                                 |
| Class       | "Level N" was an instant-speed ability that could be activated at any level (A)                                                       | sorcery speed; refused unless the Class is level N-1 (`AbilityRuntime.activationProblem`, CR 717.2a)                                                                                                                                                                         |
| Effects     | "Target player discards two cards" (Mind Rot) on another player: the table refused the caster's move and the cards stayed in hand (A) | `effects/commit.ts` moves a card out of a hand as its owner's                                                                                                                                                                                                                |
| Multiplayer | The monarch passing by combat damage didn't change the runtime's record (B)                                                           | CR 726.2's inherent trigger (controlled by the monarch, no source) resolves and makes the creature's controller the monarch; the end-step draw is automated too (by hand when a draw replacement is in play)                                                                 |

Verification (2026-12-15): `ENGINE_FUZZ=100` green; `EFFECTS_FUZZ=30` green, 29 027 steps, 4 677 resolutions, **58.3%
automated** (unchanged: the four fuzz decks have none of these triggers). A new fuzz with decks built from these cards
(`effects/events-fuzz.test.ts`, `EVENTS_FUZZ=20`) is green with every new event triggering abilities in play.

Engine hooks added (all additive): `TriggerEvent` kinds `discard`, `search`, `tap`, `tappedForMana`, `counters`,
`classLevel`; `TriggerInstance.manaAbility`; `AbilityRuntime.activationProblem`; `core.tbl` options (`entering`,
`discard`).

## Open gaps

### Stack and priority

| Pri | Gap                                                                                                                                                                        | Scenario / note                  |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| C   | Alternative costs (Force of Will, Fierce Guardianship, Mulldrifter's evoke, Cyclonic Rift's overload) are refused with `not-automated`; the player uses "resolve manually" | `stack.test.ts`, `cards.test.ts` |
| C   | Copying a spell (Fork) opens a manual window naming the copy; the table has no copy action                                                                                 | `table.test.ts`                  |
| C   | "Counter unless" with unusual costs: by hand (Tale's End on a legendary spell, a commander included, is automated)                                                         |                                  |

### Combat

| Pri | Gap                                                                                                                          | Scenario / note    |
| --- | ---------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| C   | Additional combat phases (Relentless Assault) open a manual window; the engine doesn't add the phase                         | `combat.test.ts`   |
| C   | Triggered abilities with unparsed effects (Hellrider's 1 damage) resolve by hand                                             | `triggers.test.ts` |
| C   | Prevention other than "all combat damage this turn" (protection from a colour by Mother of Runes, damage shields) is by hand |                    |

### Commander

| Pri | Gap                                                                                                                  | Scenario / note                     |
| --- | -------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| C   | Asking a commander-identity mana source for an off-identity colour quietly gives a legal colour instead of a refusal | `commander.test.ts` (Command Tower) |

### Mana and costs

| Pri | Gap                                                                                                            | Scenario / note                                    |
| --- | -------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| C   | Convoke and delve aren't paid by the engine: the cast is refused for cost (`requestManual` covers it)          | `mana.test.ts` (Chord of Calling, Treasure Cruise) |
| C   | Auto-pay may tap a mana creature (Llanowar Elves) before an untapped land; `payment.sources` picks the sources | `mana.test.ts` (Birds of Paradise)                 |

### Triggers

| Pri | Gap                                                                                                                                                                                                                                                                                                    | Scenario / note                                |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| C   | Panharmonicon, Torpor Orb, Hushbringer: the trigger becomes a "check this trigger" reminder                                                                                                                                                                                                            | `triggers.test.ts`                             |
| C   | Sacrificed / put into a graveyard / tokens created / plays a land / dealt damage / becomes the target: reminders, not automated                                                                                                                                                                        |                                                |
| C   | Delayed and reflexive triggers, "first time each turn", "Nth card drawn", batched "one or more" damage triggers: manual or reminders (T-172)                                                                                                                                                           |                                                |
| C   | Cycling is done by hand: a card with cycling discarded in a manual window gets a "check whether this triggers" reminder for "When you cycle ~" (CR 702.29c)                                                                                                                                            | `events.test.ts` (Krosan Tusker)               |
| C   | A triggered mana ability that needs a choice (Fertile Ground: any colour) goes on the stack (its prompt adds the mana); only triggers that just add mana count as mana abilities (CR 605.1b "could add mana" is wider); auto-pay doesn't count mana a triggered mana ability adds, so that mana floats | `events.test.ts` (Fertile Ground, Crypt Ghast) |
| C   | A search done by hand counts only when the whole library is looked at ("Search library" in the manual window), once per library per window                                                                                                                                                             | `events.test.ts`                               |
| C   | A triggered mana ability whose colour was chosen by hand as it entered (Utopia Sprawl): the choice isn't recorded, so it goes on the stack and resolves in a manual window                                                                                                                             | `events.test.ts` (Utopia Sprawl)               |
| B   | A discarded card put into exile instead of the graveyard (Rest in Peace, Leyline of the Void) isn't seen as discarded: Waste Not, Megrim and the like don't trigger                                                                                                                                    |                                                |

### Copy and control

| Pri | Gap                                                                                                                                               | Scenario / note |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| C   | Control Magic: the control change is made by hand in its entering window; when it leaves, a reminder on the stack says to give the permanent back | `table.test.ts` |
| C   | Clone and other "enter as a copy" permanents: an entering window; the table can't make a card a copy, so players track it by hand                 | `table.test.ts` |

### Multiplayer

| Pri | Gap                                                                                                                     | Scenario / note |
| --- | ----------------------------------------------------------------------------------------------------------------------- | --------------- |
| B   | The monarch leaving the game (CR 726.4): the active player doesn't become the monarch; the game goes on with no monarch |                 |
| C   | Initiative, day/night, dungeons: no engine support (table actions only)                                                 |                 |

### Test-harness notes

- Auto-pass resolves a stack where nobody has anything to do, so scenarios that watch intermediate states turn
  auto-pass off for the seats involved (`SeatSpec.autoPass`).
- Damage, loyalty and counters set directly by a test (`setCounters`, `permanents[id].damage`) need any intent
  afterwards (the helpers send `setAutoPass`) for the engine to check state-based actions.

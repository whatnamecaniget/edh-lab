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
| Triggers    | Discards, searches, tapped/untapped, tapped for mana, cycled, counters put, class level: never triggered                                                                                                                 | a reminder when the permanent enters (now B, see below)                                                                                                            |
| Triggers    | A move made by hand in a manual window (a sacrifice paid by hand, a reanimation by hand) fired no leaves/enters triggers (Viscera Seer + Blood Artist; CR 603.6)                                                         | `core.ts` `triggersAround` for manual actions                                                                                                                      |
| Multiplayer | The monarch was stored but never drew (CR 726.2)                                                                                                                                                                         | an end-step reminder on the stack (now C)                                                                                                                          |
| Control     | Control Magic leaving: nothing said its control effect ended (B)                                                                                                                                                         | a reminder on the stack (now C)                                                                                                                                    |

Verification (2026-12-15): `ENGINE_FUZZ=100` green; `EFFECTS_FUZZ=30` green after the review fixes, 29 027 steps, 4 677 resolutions,
**58.3% automated** (37.1% before: most of the difference is mana abilities no longer offered as stack abilities).

Engine hooks added (all additive): `PermanentInfo.hadLoyalty`, `CostModData.colours`,
`ContinuousMods.preventCombatDamage`, `TriggerEvent` kinds `life` and `blocks`, `AbilityRuntime.endOfTurn`,
`core.triggersAround`.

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

| Pri | Gap                                                                                                                                                                                        | Scenario / note                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- |
| B   | Discards, searches, tapped/untapped, tapped for mana, cycled, counters put, class level: no engine event. A reminder appears when the permanent enters, not when the trigger event happens | `triggers.test.ts` (Archivist of Oghma) |
| C   | Panharmonicon, Torpor Orb, Hushbringer: the trigger becomes a "check this trigger" reminder                                                                                                | `triggers.test.ts`                      |
| C   | Sacrificed / put into a graveyard / tokens created / plays a land / dealt damage / becomes the target: reminders, not automated                                                            |                                         |
| C   | Delayed and reflexive triggers, "first time each turn", "Nth card drawn", batched "one or more" damage triggers: manual or reminders (T-172)                                               |                                         |

### Copy and control

| Pri | Gap                                                                                                                                               | Scenario / note |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| C   | Control Magic: the control change is made by hand in its entering window; when it leaves, a reminder on the stack says to give the permanent back | `table.test.ts` |
| C   | Clone and other "enter as a copy" permanents: an entering window; the table can't make a card a copy, so players track it by hand                 | `table.test.ts` |

### Multiplayer

| Pri | Gap                                                                                                                                                                                   | Scenario / note |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| B   | The monarch passing by combat damage (CR 726.2): a reminder appears when it happens, but the runtime's record doesn't change, so later end-step reminders still go to the old monarch | `table.test.ts` |
| C   | Initiative, day/night, dungeons: no engine support (table actions only)                                                                                                               |                 |

### Test-harness notes

- Auto-pass resolves a stack where nobody has anything to do, so scenarios that watch intermediate states turn
  auto-pass off for the seats involved (`SeatSpec.autoPass`).
- Damage, loyalty and counters set directly by a test (`setCounters`, `permanents[id].damage`) need any intent
  afterwards (the helpers send `setAutoPass`) for the engine to check state-based actions.

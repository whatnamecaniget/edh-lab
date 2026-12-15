# State-based actions and zone-change rules (T-163)

Module: `packages/core/src/rules/sba/` · tests: `packages/core/test/rules/sba/` · CR checked against the
Comprehensive Rules effective 6 November 2026.

Pure TypeScript over a small structural view (`SbaView`: players in turn order, permanents, objects in other
zones, monarch, initiative, result). No DOM, no network, no randomness; every value is plain JSON. The engine
layer adapts the table state to the view, and maps events back.

## Public API

| Export                                                                      | What it does                                                                                                                                                                            |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `checkStateBasedActions(view)`                                              | Every SBA that applies, to be performed simultaneously (CR 704.3). Choices come back as choice actions.                                                                                 |
| `applySbaActions(view, actions, decisions?)`                                | Pure reducer: performs one batch. Missing decisions → nothing applied, `pending` lists the choices.                                                                                     |
| `runStateBasedActions(view, { decide?, recompute?, maxIterations? })`       | Check + apply until no SBA applies. `decide` returning `undefined` stops with `pending` (ask the player). `recompute` lets the engine refresh characteristics (anthems) between checks. |
| `autoDecide(choice, view)`                                                  | Default answer: keep the newest legend, next opponent as protector, commander back to the command zone.                                                                                 |
| `isValidDecision`, `markChecked`                                            | Decision validation; clear the "since the last check" flags after an empty check.                                                                                                       |
| `leaveGame(view, players)`, `concede(view, player)`                         | CR 800.4a / 104.3a, including monarch / initiative hand-over and the game result.                                                                                                       |
| `commanderTax`, `recordCommanderCast`                                       | CR 903.8 ledger, per player per commander (partners separate).                                                                                                                          |
| `commanderDestinationOptions`, `resolveCommanderDestination`                | CR 903.9b hand/library replacement.                                                                                                                                                     |
| `recordCommanderCombatDamage`                                               | CR 903.10a tally, per commander.                                                                                                                                                        |
| `sbaTraitsFromCard(card)`, `parseEnchant(line)`                             | Seed an `SbaPermanent` from a `CompactCard`: types, printed toughness/loyalty, enchant, umbra armor, counter limits, Saga chapters, start your engines!, legend-rule exemptions.        |
| `matchesFilter`, `canEnchantPermanent`, `canEnchantPlayer`, `protectedFrom` | Building blocks (also useful for Aura targeting).                                                                                                                                       |

Choices: `choose-legend` (704.5j), `choose-protector` (704.5x/y), `command-zone-option` (704.6d). Decisions are
keyed by the action's `id`. A choice belonging to a player who loses in the same batch is not required.

## Enforced

- Players: 704.5a life ≤ 0, 704.5b drew from empty library, 704.5c ten poison, 704.6c / 903.10a 21 commander
  combat damage from one commander (partners separate, 702.124d), 104.3a concession (beats "can't lose").
  `cantLose` (Platinum Angel) suppresses the losses.
- Objects: 704.5d tokens outside the battlefield, 704.5e copies outside the stack.
- Creatures: 704.5f toughness ≤ 0 (no regeneration), 704.5g lethal damage and 704.5h deathtouch (indestructible
  702.12b, regeneration shields 701.19a/c, umbra armor 702.89a; 704.7 one replacement for both).
- 704.5i planeswalkers, 704.5j legend rule (+ exemptions: Mirror Box, Mirror Gallery, Sakashima, The Master,
  Multiplied, Sliver Gravemother, Cadric…), 704.5k world rule incl. ties.
- Attachments: 704.5m Auras (missing/illegal object or player, enchant restrictions incl. controller and
  colour, protection 702.16c/j, self-attachment 303.4d, player left the game 303.4c), 704.5n Equipment /
  Fortification (301.5c, 301.6, 702.16d), 704.5p creatures, battles and others, 704.5z Roles.
- Counters: 704.5q +1/+1 vs -1/-1, 704.5r counter limits (Rasputin Dreamweaver).
- 704.5s Sagas (not while a chapter ability is pending; none without chapter abilities), 704.5t dungeons,
  704.5v/w battles at 0 defense, 704.5x/y protectors (Siege → opponent of controller; no type → controller),
  704.5aa speed.
- 704.6d / 903.9a commander in graveyard or exile since the last check: owner may move it to the command zone.
- 800.4a leaving: owned objects leave; control effects end (`defaultController`); abilities and copies on the
  stack cease to exist; other objects they still control are exiled. 726.4 / 727.4 monarch and initiative.
- 104.2a last player standing wins; 104.4a all remaining players losing together is a draw.
- 702.26b phased-out permanents are ignored.
- 702.103f bestow: a bestowed Aura that is unattached or illegally attached becomes unattached and stays as an
  enchantment creature (set `bestowed: true`).
- 800.4a also emits a `cards-left-game` event per leaver and zone (count + ids) for the table UI. Monarch and
  initiative count from `turnOwner` when there is no active player (726.4, 800.4j).

## Deliberately manual / out of scope

- Unknown is not zero: no `counters.loyalty` entry on a planeswalker or `counters.defense` on a battle skips
  704.5i/v/w; `attachedTo: undefined` skips the attachment checks (`null` means explicitly unattached, so an
  Aura goes to the graveyard); NaN life is ignored (`-Infinity` loses).

- Characteristics are inputs: the engine computes toughness, colours, types, indestructible and protection
  after continuous effects (layers) and passes them in. Unknown toughness (`undefined`) is never killed.
- 704.5u space sculptor (Un-set, not Commander legal), 704.6a/b (Two-Headed Giant), 704.6e/f (Archenemy,
  Planechase).
- Ordering of multiple replacement effects (616.1): umbra armor is used before regeneration, newest umbra first.
- 800.4c (control effect ending later while the default controller is gone) and 800.4j/k (turn without an
  active player) are engine concerns; `defaultController` is kept for them.
- Combat: attackers of a player who left keep attacking and deal no damage (800.4e) — combat module's job.
- Parser gaps (reported as `enchantUnparsed` / `legendRuleExemptionUnparsed`, so the UI can show
  "resolve manually"): "Enchant creature card in a graveyard" (Animate Dead), "without flying", "with power…",
  "two creatures", "noncommander", zone/library/hand Auras; conditional legend exemptions (Brothers
  Yamazaki, Syr Joshua and Syr Saxon, Hall of Echoes). Sweep on the data branch (35,129 cards): 1,250 / 1,271
  Auras parsed (98.3 %), 0 parser errors, all 236 Sagas get a final chapter.

## Known gaps

- Commander damage ledger is keyed by the id the engine gives a commander; it must stay stable across zone
  changes (CR 903.3 designation stays with the card).
- Merged / melded commanders (903.9c) are not modelled.
- Stack objects only matter for 800.4a; copies of spells on the stack are left alone.

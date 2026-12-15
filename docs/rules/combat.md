# Combat rules module (T-160)

`packages/core/src/rules/combat/` — pure functions for CR 506-511 (declare attackers, declare blockers, combat
damage) in a free-for-all Commander pod. No DOM, no network, no randomness; every input and output is plain
JSON so the engine can send it over the relay and keep it in IndexedDB. The engine adapts the table state to
the small structural types in `types.ts` (`CombatBoard`, `CombatDamageInput`, `CombatCreature`, ...).

## Public API (`rules/combat/index.ts`)

| Function                                                                      | What it does                                                                                                                                                                                                                                                                                                              |
| ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `validateAttackers(board, declarations)`                                      | Full attack check (508.1a-d, g). Returns `{ ok, errors[], defendingPlayers, tapped, attackTax, totalAttackTax }`.                                                                                                                                                                                                         |
| `attackRestrictions(board, creature)` / `legalAttackTargets(board, id)`       | UI hints: why a creature can't attack, and what it may attack.                                                                                                                                                                                                                                                            |
| `validateBlockers(board, attacks, blocks)`                                    | Full block check for all defending players at once (509.1a-c).                                                                                                                                                                                                                                                            |
| `canBlock(board, attacks, blockerId, attackerId)` / `blockableAttackers(...)` | UI hints for one blocker.                                                                                                                                                                                                                                                                                                 |
| `combatDamageSteps(input)`                                                    | `["regular"]` or `["first-strike", "regular"]` (510.4).                                                                                                                                                                                                                                                                   |
| `damageDealers(input, step)`                                                  | Creatures that deal damage in the step.                                                                                                                                                                                                                                                                                   |
| `defaultDamageAssignment(input, step, explicit?)`                             | Automatic division (lethal to each blocker in the preferred order, rest tramples over or piles on the first blocker), keeping any explicit choices. Use it to pre-fill the "assign damage" UI.                                                                                                                            |
| `validateDamageAssignment(input, step, map)`                                  | Checks a player's division (510.1a-d, 702.19b, 702.2c).                                                                                                                                                                                                                                                                   |
| `resolveCombatDamageStep(input, step, explicit?)`                             | Deals one step's damage at once, runs the state-based actions, returns events, log, losses and `next` (the input for the next step).                                                                                                                                                                                      |
| `resolveCombatDamage(input, choices?)`                                        | Runs every step and totals the results: `markedDamage`, `minusCounters`, `destroyed`, `lifeChanges`, `lifelinkGains`, `poisonAdded`, `commanderDamage` (per commander per player, with totals), `loyaltyLost`, `defenseLost`, `planeswalkersDied`, `battlesDefeated`, `losses`, final `players`, `log`, `errors`, `next`. |
| `combatProfileFromCard(card)` / `combatProfileFromText(text, name)`           | Reads a card's own combat abilities from oracle text; unknown combat text goes to `manual`.                                                                                                                                                                                                                               |
| `combatCreatureFromCard(card, id, controller, overrides)`                     | A `CombatCreature` from a `CompactCard` plus live state.                                                                                                                                                                                                                                                                  |

Every violation is `{ code, message, cr, objectId? }`: `code` for the UI, `message` in plain English, `cr` the rule.

## Enforced

- **Attacking (508):** untapped, active player's, summoning sickness (302.6) unless haste, defender (702.3b),
  "can't attack", one target per attacker: any opponent (802.2), a planeswalker an opponent controls, a battle the
  attacker doesn't protect (508.1b); "creatures can't attack you"; "no more than N creatures can attack"
  (Silent Arbiter); "can only attack alone"; requirements (508.1d): "attacks each combat if able" and goad
  (701.15b: must attack, and attack a _player_ other than the goader if able; 701.15c: several goaders), never
  forcing an attack cost; attack taxes (508.1h) totalled per taxing player: Ghostly Prison/Propaganda tax
  attacks on that player only, `attackTaxIncludesPlaneswalkers` adds their planeswalkers (Sphere of Safety);
  battles are never taxed; vigilance doesn't tap (702.20b).
- **Blocking (509):** untapped, controlled by the defending player of that attacker (multiplayer: only attackers
  attacking you, your planeswalkers or battles you protect), "can't block", flying/reach (702.9b), shadow both
  ways (702.28b), horsemanship (702.31b), intimidate (702.13b), fear (702.36b), skulk (702.118b), protection
  (702.16f), landwalk (702.14c), "can't be blocked", "... by creatures with power N or less", "... by Walls",
  menace and "except by N or more" (702.111b), "by more than one creature", blocking additional/any number of
  creatures, "no more than N creatures can block"; requirements (509.1c): Lure (incl. Lure + menace) and
  "blocks each combat if able".
- **Damage (510):** first-strike and regular steps (510.4) with SBAs between; double strike in both; 0 or less
  power deals nothing (510.1a); unblocked to player/planeswalker/battle; blocked creature with no blockers
  left deals nothing (510.1c) unless it has trample (702.19d: then it all goes to the attacked
  player/permanent); free division among blockers (510.1c, post-Foundations:
  no damage assignment order), validated when given; trample with lethal damage that counts marked damage and
  other attackers' assignments in the same step and ignores prevention (702.19b); deathtouch makes 1 lethal
  (702.2c), including deathtouch damage another source assigns to the same blocker (the automatic division
  assigns deathtouch sources first so tramplers can go over) and destroys (702.2b, 704.5h); lifelink (702.15b, not for prevented damage; one life-gain event per source in `lifelinkEvents`, 702.15e); infect (poison to
  players 702.90b, -1/-1 counters to creatures); wither (-1/-1 counters); indestructible (702.12b, but 0
  toughness still dies, 704.5f); protection prevents damage (702.16e) for creatures, players (Teferi's
  Protection), planeswalkers, battles; Fog (`preventAllCombatDamage`); loyalty (120.3c, also for infect, 704.5i)
  and defense (120.3h; 704.5v for Sieges via `siege: true`, 704.5w otherwise) removal; life (704.5a), poison (704.5c) and 21 commander damage (704.6c) losses.
- **Commander damage (903.10a):** a creature with `isCommander` deals commander damage to players only, keyed by
  `commanderId` (stable across zone changes; partners counted separately), including infect damage and both
  double-strike hits, never when prevented.
- **Multiplayer:** a player who loses in the first-strike step leaves before the regular step (800.4a):
  everything they own leaves (set `owner` on stolen/borrowed permanents; it defaults to the controller), and
  permanents they controlled but someone else owns return to their owner and are removed from combat (506.4;
  `removedFromCombat` in the next input, so a creature they blocked stays blocked, 509.1h). An attacker whose
  planeswalker or battle left deals no damage (506.4c, 510.1b; 702.19f with trample).

## Deliberately manual (the table shows "resolve manually")

- Anything in `CombatProfile.manual`: conditional evasion ("has haste as long as..."), Tromokratis-style
  restrictions, "combat damage can't be prevented", exotic protection ("from mana value 3 or greater"), trample
  over planeswalkers. Across the real card pool (data branch, 19,535 creature cards) 7,146 cards get combat
  keywords parsed and 1,001 have at least one manual combat line.
- Abilities granted by other permanents (anthems, equipment, "creatures you control have flying"): the engine
  passes the creature's current keywords; the parser only reads a card's own text.
- Triggered abilities ("whenever ... attacks", "deals combat damage to a player"): the `events` list is what the
  stack module triggers on.
- Replacement effects that change damage amounts (Gisela, damage doubling), banding, "assigns damage as though
  it weren't blocked", "assigns combat damage equal to its toughness", regeneration, damage redirection.
- Removal from combat and adding attackers (ninjutsu, "put onto the battlefield attacking"): the engine edits
  `attacks`/`blocks`/`creatures`/`removedFromCombat` between steps and calls `resolveCombatDamageStep` itself.
- Exports are prefixed (`CombatPlayerId`, `CombatObjectId`, `CombatViolation`, `CombatValidation`,
  `CombatDamageEvent`, ...) so they don't clash with other rules modules.

## Known gaps and uncertainties

- Requirements are checked per creature, not by the full "maximum number of requirements" search of 508.1d
  / 509.1c; this is exact for the common cards (Goblin Brigand, goad, Lure, must-block) but can miss exotic
  combinations with global caps.
- Goad: attacking a planeswalker of a non-goading player counts as not fulfilling "attacks a player other
  than..." (strict reading of the goad rule).
- All CR numbers were checked against the current Comprehensive Rules text.
- Trample over planeswalkers (702.19c, 702.19e) is not modelled; such cards land in `manual`.
- A battle whose protector leaves the game keeps its protector field; the engine re-chooses it (310.11).
- Teams (Two-Headed Giant) and range of influence are not modelled: every other player is an opponent.

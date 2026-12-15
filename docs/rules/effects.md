# Oracle text effect parser (T-166)

`packages/core/src/rules/effects/` turns a card's oracle text, type line and Scryfall `keywords` into typed
`Ability[]` data, and ships a small pure interpreter that resolves the effects it understands against a
structural world. Anything it cannot read becomes `{ kind: "Manual", text }`, and the ability is marked
`partial`. An engine resolves what it understands and asks a person for the rest.

Rule one: **a wrong parse is worse than Manual.** Every template has to consume the whole clause. Object
descriptions are checked word by word against the Comprehensive Rules subtype lists (CR 205.3g–m), which
`subtypes.ts` generates from the rules text on the data branch. Any unknown word makes the description fail.

## Public API (`rules/effects/index.ts`)

| Function                                                                                                                | What it does                                                                                                                                                          |
| ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parseCard(card)` → `ParsedCard`                                                                                        | Parses every face. Returns `faces[].abilities`, `partial` and `manual` (every Manual text). Accepts any `{ name, type, text, kw?, faces? }`, so a `CompactCard` fits. |
| `parseFace`, `parseParagraph`, `parseEffect(text, newCtx())`, `parseCost`, `parseFilter`, `parseMana`, `parseCondition` | The lower-level parsers, exported for engines and tests.                                                                                                              |
| `applyEffect(world, effect, ctx)` → `EffectResult`                                                                      | Pure: returns a new world plus `log`, `events` (zone changes, damage, life, draws, counters), `actions` (work the engine must do) and `pending` (a decision).         |
| `resolveDecision(world, pending, answer, ctx)`                                                                          | Applies a player's answer, then runs the rest of the effect.                                                                                                          |
| `resolveAbility(world, ability, ctx)`                                                                                   | Resolves a parsed ability. It checks an intervening "if" again first (CR 603.4); if it is false the ability does nothing.                                             |
| `canActivate(world, ability, ctx, state)`                                                                               | Checks activation limits: sorcery speed, once each turn, your turn, "only if" (CR 602.5b, 602.5d). `allowed: null` means a person has to judge a Manual limit.        |
| `conditionHolds(world, condition, ctx)`                                                                                 | Evaluates a condition. `null` means it is Manual.                                                                                                                     |
| `endTurnCleanup(world)`                                                                                                 | CR 514.2: removes damage and "until end of turn" pumps, restrictions and control changes.                                                                             |
| `matchesFilter`, `powerOf`, `toughnessOf`, `keywordsOf`, `apnapOrder`                                                   | World helpers.                                                                                                                                                        |
| `parserCoverage(cards, top)`                                                                                            | The coverage report used below.                                                                                                                                       |

All parsed data and all world state is plain JSON, so it can go over the relay and into IndexedDB.

### Ability kinds

- `Keyword` (CR 702): the keyword and its parameter (`Ward {2}`, `Equip {1}`), taken from the Scryfall keyword list.
- `Spell` (CR 113.3a): the effect of an instant or sorcery. Spree modes carry their costs (CR 702.172a).
- `Activated` (CR 602): cost (mana, {T}, {Q}, loyalty, sacrifice, pay life, discard, exile from graveyard,
  remove or put counters, tap untapped creatures, return to hand) and effect. Also carries its limits (sorcery
  speed, once each turn, your turn only, "only if"), `manaAbility` (CR 605.1a), `loyalty` (CR 606), and the
  zone it works from (graveyard or hand for channel and similar).
- `Triggered` (CR 603): the trigger as data: enters, dies, leaves, attacks, "you attack", blocks, deals
  (combat) damage, steps (upkeep, draw, main, combat, end; yours, each player's or each opponent's), cast
  (with a spell filter, "Nth spell each turn", "cast or copy"), draws, discards, life gained or lost,
  sacrifices, counters put, becomes tapped, cycling, Saga chapters (CR 715.2). Also carries an intervening "if"
  (CR 603.4) and "only once each turn". "~ or another creature" sets `orSelf`.
- `Static`: anthems (P/T, keywords, quoted granted abilities), no maximum hand size, cost reductions,
  self cost reductions, additional costs, can't block or be blocked, can't be countered, an additional land
  each turn, doesn't untap.
- `Replacement` (CR 614): enters tapped, with an "unless" condition, or pay-2-life for shock lands; enters
  with counters. Every other "If … would" or "As ~ enters" line is a flagged Manual replacement.

### Effect primitives

DealDamage (also divided damage and unions such as "each creature and each player"), Draw, Discard
(choose, random or whole hand), GainLife, LoseLife, Destroy (can't be regenerated), Exile (objects, a
player's graveyard, the top of a library), Bounce, PutIntoLibrary (top, bottom or shuffled in), Sacrifice
(fixed or chosen), Counter, CreateToken (name, P/T, colours, types, subtypes, keywords, quoted abilities,
tapped or attacking, "for each"; also the CR 111.10 predefined tokens), AddCounters and RemoveCounters
(including poison counters on players and doubling), Pump (until end of turn, until your next turn, or
permanent for keywords), Tap and Untap (also "up to N lands"), Scry, Surveil, Mill, SearchLibrary (to hand,
to battlefield tapped, to top, Cultivate split), Dig (look at or reveal the top N, take some, the rest to the
bottom, top or graveyard), Reveal or look, ReturnFromGraveyard (moves to hand or battlefield from any zone),
PutOntoBattlefield from hand, AddMana (fixed, one of, any colour, any combination, commander identity per
CR 903.4f, "for each", spending restriction), GainControl, Copy (spell or permanent), Fight, Proliferate,
Goad, Shuffle, Regenerate, CombatRestriction, Transform, BecomeMonarch, ExtraTurn, ExtraCombat,
PreventCombatDamage, ImpulseDraw, Pay, Delayed (CR 603.7), Reflexive (CR 603.12), AdditionalLandPlay,
GameResult.

Structure: Sequence (sentences in order, CR 608.2c, with the subject carried across "then" and "and"),
Conditional ("If …", "… instead", "Otherwise", a trailing "if", kicker, "If you do" per CR 118.12), Optional
("you may", with `ifDone` and `ifNotDone`), UnlessPays, Modal (CR 700.2) and Manual.

References (`Ref`) are targets with slots (CR 601.2c: the engine passes chosen ids per slot), `All` with a
filter, player groups (each player, opponents), trigger object and trigger player, controller or owner of,
defending player, attached, `Previous` (the objects an earlier step moved, CR 400.7), `Choose`
(non-targeted choice, CR 115.10), `ZoneOf` and `TopOfLibrary`. Amounts are numbers, X (or "where X is …"
bound per sentence, CR 107.3), counts, power, toughness or mana value of, devotion (CR 700.5), greatest
power, counters on, and "that much".

## Engine contract (inputs the interpreter needs)

- **Object ids (CR 400.7).** Every zone change makes a new object with a new id (`base#n`). The old id stops
  resolving, so a target that changed zones is illegal. The `ZoneChange` event carries `id` and `newId`, and
  the engine re-keys anything it tracks from them. `Previous` ("it", "those cards") refers to the new ids.
- **`ctx.eventAmount`.** The amount of the trigger event: life gained or lost, damage dealt, counters put.
  "that much" in the first step reads it (Sanguine Bond, Exquisite Blood, Brash Taunter).
- **`ctx.sourceLki`.** The source's last known information for leaves-the-battlefield triggers (CR 603.10a),
  e.g. "the number of counters on ~" when it dies.
- **`ctx.triggerObject` / `ctx.triggerPlayer`.** The current id of the object or player the event was about.
  For a dying creature, that is its id in the graveyard.
- **Prevention.** `preventDamage` on a permanent or player is an engine-set prevention shield (CR 615). Player
  `keywords` carry hexproof, shroud and protection.
- **Batch triggers.** `oneOrMore` on a trigger subject means it triggers once per event, however many objects
  took part (CR 603.2c). "it" has no single referent in those abilities, so it stays Manual.

## What the interpreter enforces

- Damage results per CR 120.3: life loss, poison from infect, -1/-1 counters from wither and infect,
  loyalty and defense counters removed, lifelink, and a deathtouch mark for the SBA check (CR 702.2b).
- Target legality on resolution (CR 608.2b). A target is dropped and logged if it changed zones (new id), no longer
  matches, has shroud, has hexproof against an opponent's source, or has protection from the source (CR 702.18a,
  702.11b, 702.16b).
- Protection prevents damage from sources of that quality (CR 702.16e). Engine prevention shields prevent all
  damage. The rest of CR 615 (partial and redirect prevention, "prevent the next N") is the engine's job or Manual.
- Last known information (CR 608.2h): Swords to Plowshares reads the exiled creature's power and controller.
- Zone changes make new objects (CR 400.7): counters, damage, pumps and attachments are cleared.
- Chosen modes are checked against the modal's min and max (CR 700.2a). Illegal choices are logged and the controller is asked again.
  "Choose one or more" allows every mode; escalate costs are kept (CR 702.120a).
- Optional actions by another player ("Its controller may search their library") act for that player. "each player may"
  stays Manual.
- X is never guessed. "where X is …" binds X for the sentence. {X} in an "unless" cost needs that binding. If the
  definition is unreadable (e.g. "the sacrificed creature's power"), or a filter compares with a bound X, the
  sentence stays Manual.
- Indestructible (CR 702.12b), regeneration shields (CR 701.19a), drawing from an empty library flagged for
  SBA (CR 704.5b), "can't be countered" (CR 101.2).
- Multiplayer: player groups go in APNAP order. "Each player sacrifices/discards" lets every player choose
  in APNAP order, then acts on all choices at once (CR 101.4). Players who left the game
  are skipped (CR 800.4a). "Target opponent" can't be the controller.
- Commander: bounce or tuck of a commander asks the owner whether it goes to the command zone (CR 903.9b).
  "Commander's color identity" mana gives no mana without a commander (CR 903.4f).
- Decisions (`pending`): Scry, Surveil, Search (may fail to find, CR 701.23b), Dig, ChooseObjects (sacrifice,
  discard, bounce, put onto battlefield, proliferate), ChooseMana, Optional, UnlessPays, Pay, Modal,
  CommanderZone, Confirm (for a condition the parser kept as Manual), and Manual (a person does it by hand,
  then the effect continues).
- An "unless … pays" with no payer left becomes a Manual decision; it never resolves silently.
- Engine actions (`actions`): Copy, Transform, ExtraTurn, ExtraCombat, Delayed, Reflexive,
  AdditionalLandPlay, GameResult.

## Deliberately manual / known gaps

- Replacement effects other than entering tapped or with counters (doublers, "if … would die", "as ~ enters,
  choose …") are flagged but not applied.
- The interpreter does not run state-based actions, the stack, priority, combat or triggers. It emits
  `events` for the trigger layer. Destroyed tokens go to the graveyard and the SBA module removes them
  (CR 704.5d).
- "Chosen" values (colour, creature type, name), Class levels, the Ring, dice, gifts, voting, emblems,
  "play from the top of the library", alternative costs ("rather than pay"), "cast without paying",
  spell/ability retargeting, layer-dependent effects (type changes, "becomes a copy") and "for each"
  amounts beyond simple counts stay Manual.
- "If you do" after an Optional treats an accepted optional as done, even if the action had nothing to act on.
- Mana spending restrictions are kept as data and logged. The mana pool does not track them.
- "When you do" (reflexive) and "Delayed" effects are returned as actions. The engine has to put them on the
  stack or schedule them.
- Trigger subjects with "~ or another …" assume the source matches the filter.

## Coverage on real data

Measured by `test/rules/effects/coverage.test.ts` (`EDH_DATA_DIR` = gunzipped `cards.json` from
`origin/data`). It covers the 3000 most-played Commander-legal cards by EDHREC rank, as of 2026-12-15:

- **Cards with zero Manual parts: 1354 / 3000 = 45.1%.** For the top 100 cards: 82%. For the top 500: 66.6%.
- **Abilities with zero Manual parts: 4103 / 6204 = 66.1%.** By kind: keyword 100%, activated 77%,
  replacement 67%, triggered 54%, spell 51%, static 34%.
- A full pass takes about 0.2 s. The test fails if card coverage drops below 43%.

Top 30 remaining Manual phrases (digits folded to N, mana symbols to {M}):

| #   | Phrase                                                                          | Example                      |
| --- | ------------------------------------------------------------------------------- | ---------------------------- |
| 24  | As ~ enters, choose a creature type.                                            | Cavern of Souls              |
| 16  | Level N                                                                         | Caretaker's Talent           |
| 16  | choose new targets for the copy                                                 | Return the Favor             |
| 10  | Choose one                                                                      | Jeska's Will                 |
| 10  | You may look at the top card of your library any time.                          | Bolas's Citadel              |
| 8   | Add {M} or one mana of the chosen color                                         | Thriving Isle                |
| 8   | Choose a creature type                                                          | Distant Melody               |
| 8   | Put the rest on the bottom of your library in a random order                    | Monumental Henge             |
| 7   | As ~ enters, choose a color.                                                    | Utopia Sprawl                |
| 7   | The Ring tempts you                                                             | Boromir, Warden of the Tower |
| 7   | choose both                                                                     | Jeska's Will                 |
| 7   | the gift was promised                                                           | Dawn's Truce                 |
| 7   | you control a commander as you cast ~                                           | Jeska's Will                 |
| 6   | Add one mana of the chosen color                                                | Heraldic Banner              |
| 6   | Do this only once each turn                                                     | Terrasymbiosis               |
| 6   | Roll a dN                                                                       | Ancient Copper Dragon        |
| 6   | X is N or more                                                                  | Finale of Devastation        |
| 6   | You may play lands from your graveyard.                                         | Ramunap Excavator            |
| 6   | an opponent controls more lands than you                                        | Land Tax                     |
| 5   | Add an additional {M}                                                           | Crypt Ghast                  |
| 5   | Choose a color                                                                  | Nykthos, Shrine to Nyx       |
| 5   | Earthbend N                                                                     | Badgermole Cub               |
| 5   | It's an enchantment                                                             | Enduring Vitality            |
| 5   | It's still a land                                                               | Destiny Spinner              |
| 5   | This ability costs {M} less to activate for each legendary creature you control | Boseiju, Who Endures         |
| 5   | Until end of turn, you don't lose this mana as steps and phases end             | Birgi, God of Storytelling   |
| 5   | cast ~ without paying its mana cost                                             | Deflecting Swat              |
| 5   | choose the same mode more than once                                             | Mystic Confluence            |
| 5   | it was a creature                                                               | Enduring Vitality            |
| 4   | Change the target of target spell or ability with a single target               | Untimely Malfunction         |

The tail is long: 988 of the partial cards have exactly one Manual phrase. The next most useful templates are
"chosen" values (choose a colour or creature type as the permanent enters), reveal or look-at-top statics,
alternative and free casting costs, and replacement doublers.

## Review and audit (2026-12-15)

A reviewer resolved 130 "fully parsed" cards and found about 11% wrong. Every finding is fixed and has a CR-named
test: Path to Exile's searcher, "one or more" modes, Gisa's X, Esper Sentinel's {X}, "that much", batch
triggers, new ids per zone change, protection and prevention, intervening-if re-checks, Frantic Search, and
"unless" with no payer.

An own audit of 200 more random fully parsed top-3000 cards (seeds 4242 and 777) found 9 more problems:

- Scourge of Fleets: a filter compared with a bound X.
- Kediss: "each other opponent".
- Sphere Grid / Max speed: a keyword-prefixed ability was swallowed as a keyword parameter.
- Danny Pink, Beledros: "this creature" inside quotes was rewritten.
- Gleeful Arsonist: "its power" bound to the spell.
- Kappa Cannoneer: "It" after "this creature".
- Zenith Chronicler: "each other player" after another player's trigger.
- Aerith Gainsborough: needs the source's last known information.

All are fixed: they are now Manual or correct. After the fixes the 200 cards show no remaining mis-parse.

## Correctness checks

- `parse.test.ts` (CR-named template tests, including no-false-positive cases), `interpret.test.ts` (a
  4-player world), `real-cards.test.ts` (about 150 real staples from the data branch in
  `fixtures/real-cards.json`, with a regression list of cards that must parse fully and end-to-end
  resolutions: Lightning Bolt, Gray Merchant, Krenko, Rhystic Study, Blood Artist, Wrath of God, Watery
  Grave), and `coverage.test.ts`.
- A sanity sweep over the 3000 cards: every fully parsed ability has as many target slots as its text has
  "target" words. It found no mismatches other than sentence-initial "Target".

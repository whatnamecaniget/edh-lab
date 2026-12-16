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
  sacrifices, counters put, becomes tapped, cycling, Saga chapters (CR 715.2), bending ("whenever you
  earthbend", CR 701.65b-701.67c; T-193). Also carries an intervening "if"
  (CR 603.4) and "only once each turn". "~ or another creature" sets `orSelf`. "… during your turn" / "during
  an opponent's turn" at the end of the condition sets `during` ("you" / "opponent", CR 603.2; T-195);
  "another player" reads as an opponent (CR 102.3). "You cast a spell from your graveyard" stays Manual (a filter
  can't say where a spell was cast from).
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
CR 903.4f, "for each", spending restriction), GainControl, Copy (spell or permanent), Fight, Proliferate, Earthbend (CR 701.66a; T-193),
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

- Replacement effects other than the ones listed under "T-166b data shapes" ("if … would die", draw
  replacements, "If an opponent would …") are flagged Manual replacements. The new replacement shapes are data
  only: the interpreter does not apply doublers or clones; the engine does.
- The interpreter does not run state-based actions, the stack, priority, combat or triggers. It emits
  `events` for the trigger layer. Destroyed tokens go to the graveyard and the SBA module removes them
  (CR 704.5d).
- Choices made while a spell resolves ("Choose a creature type. Destroy all creatures that aren't of the chosen
  type"), "choose one. If you control a commander … choose both", the Ring, dice, voting, "play from the top"
  with extra conditions, spell/ability retargeting and copying abilities, layer-dependent effects ("becomes a
  copy", "it's still a land", base P/T changes) and "for each" amounts beyond counts, totals and counters stay
  Manual.
- After a token copy ("create a token that's a copy of …") the parser has no referent for "it" / "that token"
  (the engine creates the token), so a following "Sacrifice it" / "That token gains haste" stays Manual
  (Kiki-Jiki, Molten Echoes). Before T-166b such "it" wrongly meant the original creature.
- "If you do" after an Optional treats an accepted optional as done, even if the action had nothing to act on.
- Mana spending restrictions are kept as data and logged. The mana pool does not track them.
- "When you do" (reflexive) and "Delayed" effects are returned as actions. The engine has to put them on the
  stack or schedule them.
- Trigger subjects with "~ or another …" assume the source matches the filter.

## T-166b data shapes (applied by the engine)

Everything below is plain data in `types.ts`; the parser only reads exact templates. Where the interpreter
can resolve it, it does; otherwise it is an engine action or a static/replacement the engine applies.

| Shape                                                                                                                                                                                                                                                                                                                                           | Example                                                                                                  | Who applies it                                                                        |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `Replacement.ChooseAsEnters` (colour, creature/card/basic land type, player, `except`, `options`)                                                                                                                                                                                                                                               | Cavern of Souls, Thriving Isle                                                                           | engine asks, stores `WObject.chosen`                                                  |
| `Filter.chosenType` / `chosenColour`, `ManaProduction.ChosenColour` (`plus`)                                                                                                                                                                                                                                                                    | Heraldic Banner, Coldsteel Heart                                                                         | interpreter (reads source's `chosen`)                                                 |
| `Static.IsChosenType`                                                                                                                                                                                                                                                                                                                           | Adaptive Automaton                                                                                       | engine (layer 4)                                                                      |
| `Replacement.Modify` (tokens, counters, lifeGain, damage; multiply / plusOne)                                                                                                                                                                                                                                                                   | Doubling Season, Hardened Scales, Fiery Emancipation                                                     | engine (CR 614.1a)                                                                    |
| `Replacement.EnterAsCopy` (`of`, `tapped`, `except`), `Copy.except` (`CopyExcept`)                                                                                                                                                                                                                                                              | Phyrexian Metamorph, Vesuva, Miirym                                                                      | engine (CR 707.9b)                                                                    |
| `Replacement.EntersTappedUnlessReveal`, `OthersEnterTapped`, `ShuffleInsteadOfGraveyard`, `EmptyLibraryDrawWins`                                                                                                                                                                                                                                | snarls, Authority of the Consuls, Blightsteel, Lab Man                                                   | engine                                                                                |
| `Static.Anthem.per` ("for each"), `Anthem.goaded`, `Static.condition` ("as long as")                                                                                                                                                                                                                                                            | Nettlecyst, Shiny Impetus, Serra Ascendant                                                               | engine (layer 7c; checks the condition with `conditionHolds`)                         |
| `Static.CharacteristicPT` (CR 604.3)                                                                                                                                                                                                                                                                                                            | Psychosis Crawler, Haughty Djinn                                                                         | engine (layer 7a)                                                                     |
| `Static.CostIncrease`, `CostReduction.who: "each"`, filters with power/MV/chosen type                                                                                                                                                                                                                                                           | Thalia, Helm of Awakening, Urza's Incubator                                                              | rules/mana `applyCostModifiers`: `{ kind: "increase" \| "reduce", mana: "{amount}" }` |
| `Activated.reducedBy`, `Static.ActivatedAbilities` (`reduce`, `cantActivate`)                                                                                                                                                                                                                                                                   | Otawara, Training Grounds, Linvala                                                                       | rules/mana / engine                                                                   |
| `Static.AlternativeCost` (`cost`, `condition`)                                                                                                                                                                                                                                                                                                  | Force of Will, Fierce Guardianship, Daze                                                                 | engine at casting (CR 118.9)                                                          |
| `Static.TriggerAdditional` (event + filter), `TriggerAdditionalFrom` (source)                                                                                                                                                                                                                                                                   | Panharmonicon, Teysa, Annie Joins Up                                                                     | trigger layer (CR 603.2d)                                                             |
| `Static` CastAsThoughFlash, CantCast (`orActivateOf`), PlayLandsFromGraveyard, PlayFromTop, TopCardRevealed, LookAtTopAnyTime, AttackTax, UntapDuringOthersUntap, ActivateAsThoughHaste, BeginGameOnBattlefield, CanBeCommander, CantGainLife, AttacksEachCombat, AddSubtypes, LoseKeyword, CantBeCountered (`spells`), AdditionalLand (`each`) | High Fae Trickster, Grand Abolisher, Crucible, Courser, Ghostly Prison, Seedborn Muse, Urborg            | engine                                                                                |
| Class levels: `Activated` with `GainClassLevel` (sorcery speed), `Trigger.ClassLevel`, `Ability.classLevel`                                                                                                                                                                                                                                     | Wizard Class                                                                                             | engine tracks the level (CR 717)                                                      |
| Triggers: `Discards.filter`, `Searches`, `PlaysLand`, `BecomesUntapped`, `TokensCreated`, `TappedForMana`, `Cast.from`, `Attacks.firstEachTurn`, `EntersBattlefield.untapped`, Step `PostcombatMain`                                                                                                                                            | Waste Not, Burgeoning, Crypt Ghast, Vega                                                                 | trigger layer                                                                         |
| Effects resolved by the interpreter: `Adapt`, `Attach`, per-object counter doubling, `ReturnFromGraveyard.types`, `AddMana.player`, amounts `Total` and `Sacrificed`                                                                                                                                                                            | Evolution Witness, Embercleave, Kalonian Hydra, Enduring Vitality, Wild Growth, Ghalta, Ghoulcaller Gisa | interpreter                                                                           |
| Engine actions: `FlashThisTurn`, `CantCastThisTurn`, `Discover`, `CreateEmblem`, `GainClassLevel`, `Populate`, `PhaseOut` (with ids), `Exile.until: "SourceLeaves"` (with ids)                                                                                                                                                                  | Borne Upon a Wind, Silence, Elspeth, Banishing Light                                                     | engine                                                                                |

T-183a (entering replacements, applied by `engine/entering.ts`, see engine-effects.md): `EntersTapped.when`
("If you control two or more other lands, ~ enters tapped", "~ enters tapped if it's not your turn"), "enters tapped
with N counters" and "enters tapped and doesn't untap" as two parts, `EntersWithCounters.condition` ("If ~ was
kicked, it enters with …", "… if you attacked this turn"; any number word, "on him/her"),
`EntersTappedUnlessReveal.orControl` (Temple of the Dragon Queen; behold, CR 701.4a), Multiversal Passage's choice
then payment, `OthersEnterTapped` lists (`or`: "Creatures and nonbasic lands your opponents control", "Creatures
enter tapped"), trigger `EntersBattlefield.tapped` (Amulet of Vigor); conditions `AnyPlayerLifeAtMost`,
`StartingPlayer`, `YourTurnNumberAtMost`, `All`; `amountValue` exported. Cards with no Manual part on the data
branch: 14 982 → 15 046 of 32 654 Commander-legal (top 3 000: 1 739 → 1 743, 58.1%); replacement abilities fully
read 69.2% → 73% (docs/rules/coverage-report.md).

Conditions added: `ThisTurn` (life gained, attacked, creature died, token created), `OpponentMoreLands`,
`OpponentsControlAtLeast`, `CityBlessing`, `FirstCombatPhase`, `SourceWas`, `GiftPromised`, `XAtLeast`,
`CardTypesInGraveyardAtLeast`, `SelfCountersAtLeast`, `HandSizeAtLeast`, `CardsInGraveyardAtLeast.filter`.

New engine inputs (`world.ts`): `WObject.chosen` (the answer to ChooseAsEnters), `EffectWorld.turn` (a
`TurnRecord`: life gained, attackers, creatures died, tokens created, combat phases; missing → the condition is
a Confirm decision), `WPlayer.cityBlessing`, `EffectContext.paidLki` (objects sacrificed for the cost, for "the
sacrificed creature's power") and `EffectContext.giftPromised`.

Gift spells ("If the gift was promised, instead …") are a Conditional with two target slots: slot 1 holds the targets
when the gift was promised, slot 0 otherwise; the engine asks only for the slot that applies (CR 702.174, 601.2c).

Text normalisation: a card's own name followed by a possessive and a lower-case word ("Krenko's power") is now
"~'s"; a capitalised word after it ("Koma's Coil", a token name) is left alone.

## Coverage on real data

Measured by `test/rules/effects/coverage.test.ts` (`EDH_DATA_DIR` = gunzipped `cards.json` from
`origin/data`). It covers the 3000 most-played Commander-legal cards by EDHREC rank, as of 2026-12-15:

| Measure (top 3000)                | T-166 (before)      | T-166b (after)          |
| --------------------------------- | ------------------- | ----------------------- |
| Cards with zero Manual parts      | 1354 = 45.1%        | **1731 = 57.7%**        |
| Top 100 / top 500 cards           | 82% / 66.6%         | 87% / 79.6%             |
| Abilities with zero Manual parts  | 4103 / 6204 = 66.1% | **4666 / 6212 = 75.1%** |
| Keyword / activated / replacement | 100% / 77% / 67%    | 100% / 83% / 87%        |
| Triggered / spell / static        | 54% / 51% / 34%     | 62% / 58% / 58%         |

The T-166b target (65% of cards, 82% of abilities) was not reached. The remaining partial cards are a long
tail: 742 of them have exactly one Manual phrase, and the most common phrase covers 15 cards. Templates were
added in order of cards unlocked; each further template now unlocks one to three cards. A full pass takes
about 0.5 s. The test fails if card coverage drops below 57%.

Top 30 remaining Manual phrases (digits folded to N, mana symbols to {M}):

| #   | Phrase                                                                        | Example                       |
| --- | ----------------------------------------------------------------------------- | ----------------------------- |
| 15  | choose new targets for the copy                                               | Return the Favor              |
| 10  | Choose one                                                                    | Jeska's Will                  |
| 8   | Choose a creature type                                                        | Distant Melody                |
| 7   | Sacrifice it                                                                  | The Fire Crystal              |
| 7   | The Ring tempts you                                                           | Boromir, Warden of the Tower  |
| 7   | choose both                                                                   | Jeska's Will                  |
| 7   | you control a commander as you cast ~                                         | Jeska's Will                  |
| 6   | Roll a dN                                                                     | Ancient Copper Dragon         |
| 5   | Choose a color                                                                | Nykthos, Shrine to Nyx        |
| 5   | Do this only once each turn                                                   | Terrasymbiosis                |
| 5   | It's still a land                                                             | Destiny Spinner               |
| 5   | Put the rest on the bottom of your library in a random order                  | Planar Genesis                |
| 5   | Until end of turn, you don't lose this mana as steps and phases end           | Birgi, God of Storytelling // |
| 5   | choose the same mode more than once                                           | Mystic Confluence             |
| 4   | Change the target of target spell or ability with a single target             | Untimely Malfunction          |
| 4   | N+                                                                            | Flying                        |
| 4   | Return it to the battlefield tapped and transformed under its owner's control | Ojer Taq, Deepest Foundation  |
| 4   | Reveal the top X cards of your library                                        | Genesis Wave                  |
| 4   | The flashback cost is equal to its mana cost                                  | Past in Flames                |
| 4   | this is the second time this ability has resolved this turn                   | Rumor Gatherer                |
| 4   | you cast a spell this way                                                     | Nashi, Moon Sage's Scion      |
| 3   | Add one mana of any type that a land you control could produce                | Reflecting Pool               |
| 3   | Add one mana of any type that land produced                                   | Mirari's Wake                 |
| 3   | Choose three                                                                  | Mystic Confluence             |
| 3   | Untap it                                                                      | Amulet of Vigor               |
| 3   | When ~ leaves the battlefield, that creature's controller sacrifices it       | Animate Dead                  |
| 3   | You don't lose unspent red mana as steps and phases end.                      | Electro, Assaulting Battery   |
| 3   | it's on the battlefield                                                       | Animate Dead                  |
| 3   | play that card for as long as it remains exiled                               | Valakut Exploration           |
| 3   | you search your library this way                                              | Finale of Devastation         |

T-193 (2026-12-16): Earthbend N (CR 701.66a) parses as an `Earthbend` effect with its "target land you control"
slot, and "Whenever you waterbend, earthbend, firebend, or airbend" as a `Bends` trigger. Top 3000: 1732 cards =
57.7% (one more card; "Earthbend N" is gone from the list above). Of the 37 data-branch cards with Earthbend, 15
now parse with no Manual part (0 before) and every "earthbend N" clause parses; the rest have other Manual parts
or an X the parser can't count (engine-effects.md).

## T-166b self-audit (2026-12-15)

204 of the 377 cards that became fully parsed were sampled at random (seeds 4242, 777, 99, 2026, 7, plus 18
picked by template) and every parsed ability was compared with the oracle text word by word: amounts,
recipients, conditions, optionality, timing and zones.

- One new mis-parse was found and fixed: Talon Gates of Madara's "{4}: Put this card from your hand onto the
  battlefield" was marked as a battlefield ability; it now works from the hand (CR 113.6).
- Two older mis-parses surfaced and are Manual now: The Fire Crystal and Molten Echoes read "it" after a token
  copy as the original creature, so "Sacrifice it" / "Exile it" would have hit the wrong object.
- An earlier review test (Ghoulcaller Gisa's X stays Manual) now expects the `Sacrificed` amount: the engine
  contract `EffectContext.paidLki` makes it exact rather than guessed.

After the fixes the 204 sampled cards show no remaining mis-parse. Every new template has a CR-named test on
its real card text in `test/rules/effects/templates-b.test.ts` (fixtures in `fixtures/templates-b.json`),
including near-miss wordings that must stay Manual.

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

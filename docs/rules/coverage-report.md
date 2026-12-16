# Rules coverage and trigger audit (T-196a)

Generated 2026-12-16 by `pnpm --filter @edh-lab/core audit:cards` from the data branch (35,132 cards, 32,654 Commander-legal, EDHREC lists built 2026-12-15), in 181 s. Summary only: the full lists (coverage.json, audit.json) are published on the data branch under `audit/` by the nightly workflow. Do not edit by hand.

## 1. Parser coverage (Commander-legal cards)

| Cards by EDHREC rank |  Cards | No Manual part | Share |
| -------------------- | -----: | -------------: | ----: |
| top 100              |    100 |             87 |   87% |
| top 500              |    500 |            400 |   80% |
| top 1,000            |  1,000 |            733 | 73.3% |
| top 3,000            |  3,000 |          1,749 | 58.3% |
| top 10,000           | 10,000 |          4,423 | 44.2% |
| all                  | 32,654 |         15,160 | 46.4% |

Weighted by play (estimated decks: EDHREC's 500 most-played commanders, decks times inclusion): **66.2%** of card slots are cards with no Manual part. Parse failures: 0.

| Ability kind | Abilities | With a Manual part | Fully parsed |
| ------------ | --------: | -----------------: | -----------: |
| Keyword      |    16,182 |                  0 |         100% |
| Triggered    |    15,875 |              8,031 |        49.4% |
| Activated    |    10,643 |              3,402 |          68% |
| Spell        |     8,387 |              4,288 |        48.9% |
| Static       |     8,276 |              4,777 |        42.3% |
| Replacement  |     1,872 |                505 |          73% |

## 2. How triggered abilities reach the runtime (Commander-legal)

| Route                                                                            | Abilities |  Cards | Estimated decks |
| -------------------------------------------------------------------------------- | --------: | -----: | --------------: |
| event: parsed, triggered from an engine event                                    |    12,469 | 11,307 |     120,569,848 |
| **words: condition not parsed, matched by its words (can ask the wrong player)** |     2,247 |  2,177 |      15,062,357 |
| reminder: parsed, no engine event, a reminder when an event plausibly fits       |       252 |    249 |       2,980,326 |
| never: parsed, the runtime never triggers it                                     |       288 |    280 |       3,812,760 |
| engine: Saga chapters (lore counters)                                            |       619 |    237 |       2,341,089 |

### Most played cards with a word-matched trigger (top 40 of 2,247 abilities)

| Card                                        | Rank | Trigger                                                                                                                                                |
| ------------------------------------------- | ---: | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mirkwood Bats                               |  233 | Whenever you create or sacrifice a token, each opponent loses 1 life.                                                                                  |
| Orcish Bowmasters                           |  269 | When ~ enters and whenever an opponent draws a card except the first one they draw in each of their draw steps, ~ deals 1 damage to any target. Then a |
| Goldspan Dragon                             |  361 | Whenever ~ attacks or becomes the target of a spell, create a Treasure token.                                                                          |
| Kutzil, Malamet Exemplar                    |  399 | Whenever one or more creatures you control each with power greater than its base power deals combat damage to a player, draw a card.                   |
| Pact of Negation                            |  374 | At the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game.                                                                  |
| The Gitrog Monster                          |  907 | Whenever one or more land cards are put into your graveyard from anywhere, draw a card.                                                                |
| Terrasymbiosis                              |  710 | Whenever you put one or more +1/+1 counters on a creature you control, you may draw that many cards. Do this only once each turn.                      |
| Bloodchief Ascension                        |  769 | Whenever a card is put into an opponent's graveyard from anywhere, if ~ has three or more quest counters on it, you may have that player lose 2 life.  |
| Charismatic Conqueror                       | 1082 | Whenever an artifact or creature an opponent controls enters untapped, they may tap that permanent. If they don't, you create a 1/1 white Vampire crea |
| Hedge Shredder                              | 1280 | Whenever one or more land cards are put into your graveyard from your library, put them onto the battlefield tapped.                                   |
| Exemplar of Light                           | 1069 | Whenever you put one or more +1/+1 counters on ~, draw a card. This ability triggers only once each turn.                                              |
| Archfiend of Ifnir                          | 1260 | Whenever you cycle or discard another card, put a -1/-1 counter on each creature your opponents control.                                               |
| Mesmeric Orb                                | 1098 | Whenever a permanent becomes untapped, that permanent's controller mills a card.                                                                       |
| Curse of Opulence                           |  689 | Whenever enchanted player is attacked, create a Gold token. Each opponent attacking that player does the same.                                         |
| Kaya's Ghostform                            |  767 | When enchanted permanent dies or is put into exile, return that card to the battlefield under your control.                                            |
| Mangara, the Diplomat                       |  610 | Whenever an opponent attacks with creatures, if two or more of those creatures are attacking you and/or planeswalkers you control, draw a card.        |
| Forsaken Monument                           |  841 | Whenever you tap a permanent for {C}, add an additional {C}.                                                                                           |
| Insidious Roots                             | 1499 | Whenever one or more creature cards leave your graveyard, create a 0/1 green Plant creature token, then put a +1/+1 counter on each Plant you control. |
| Kodama of the West Tree                     |  891 | Whenever a modified creature you control deals combat damage to a player, search your library for a basic land card, put it onto the battlefield tappe |
| Call of the Ring                            | 1438 | Whenever you choose a creature as your Ring-bearer, you may pay 2 life. If you do, draw a card.                                                        |
| All Will Be One                             | 1376 | Whenever you put one or more counters on a permanent or player, ~ deals that much damage to target opponent, creature an opponent controls, or planesw |
| Midnight Clock                              |  677 | When the twelfth hour counter is put on ~, shuffle your hand and graveyard into your library, then draw seven cards. Exile ~.                          |
| Up the Beanstalk                            | 1163 | When ~ enters and whenever you cast a spell with mana value 5 or greater, draw a card.                                                                 |
| Teval's Judgment                            | 1658 | Whenever one or more cards leave your graveyard, choose one that hasn't been chosen this turn — • Draw a card. • Create a Treasure token. • Create a 2 |
| Kinnan, Bonder Prodigy                      | 1370 | Whenever you tap a nonland permanent for mana, add one mana of any type that permanent produced.                                                       |
| Colossal Grave-Reaver                       | 1796 | Whenever one or more creature cards are put into your graveyard from your library, put one of them onto the battlefield.                               |
| Mikaeus, the Unhallowed                     | 1333 | Whenever a Human deals damage to you, destroy it.                                                                                                      |
| Scrap Trawler                               |  904 | Whenever ~ dies or another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveya |
| Pollywog Prodigy                            | 1334 | Whenever an opponent casts a noncreature spell with mana value less than ~'s power, draw a card.                                                       |
| Teval, the Balanced Scale                   | 2554 | Whenever one or more cards leave your graveyard, create a 2/2 black Zombie Druid creature token.                                                       |
| Magda, Brazen Outlaw                        | 1209 | Whenever a Dwarf you control becomes tapped, create a Treasure token.                                                                                  |
| Walk-In Closet // Forgotten Cellar          | 1953 | When you unlock this door, you may cast spells from your graveyard this turn, and if a card would be put into your graveyard from anywhere this turn,  |
| Full Throttle                               | 1259 | At the beginning of each combat this turn, untap all creatures that attacked this turn.                                                                |
| Valgavoth, Harrower of Souls                | 2385 | Whenever an opponent loses life for the first time during each of their turns, put a +1/+1 counter on ~ and draw a card.                               |
| Baral, Chief of Compliance                  | 1362 | Whenever a spell or ability you control counters a spell, you may draw a card. If you do, discard a card.                                              |
| Firebender Ascension                        | 2407 | Whenever a creature you control attacking causes a triggered ability of that creature to trigger, put a quest counter on ~. Then if it has four or mor |
| Dour Port-Mage                              | 1576 | Whenever one or more other creatures you control leave the battlefield without dying, draw a card.                                                     |
| Tergrid, God of Fright // Tergrid's Lantern | 1603 | Whenever an opponent sacrifices a nontoken permanent or discards a permanent card, you may put that card from a graveyard onto the battlefield under y |
| Laelia, the Blade Reforged                  | 1356 | Whenever one or more cards are put into exile from your library and/or your graveyard, put a +1/+1 counter on ~.                                       |
| Patrolling Peacemaker                       | 1889 | Whenever an opponent commits a crime, proliferate.                                                                                                     |

### Most played cards with a trigger that never triggers or only reminds (top 25)

| Card                                   | Rank | Route    | Kind          | Trigger                                                                                                                  |
| -------------------------------------- | ---: | -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Black Market Connections               |  126 | never    | Step          | At the beginning of your first main phase, choose one or more — • Sell Contraband — Create a Treasure token. You lose 1  |
| Professional Face-Breaker              |  200 | never    | DealsDamage   | Whenever one or more creatures you control deal combat damage to a player, create a Treasure token.                      |
| Faerie Mastermind                      |  281 | never    | Draws         | Whenever an opponent draws their second card each turn, you draw a card.                                                 |
| Gleaming Splendor                      | 1328 | never    | Draws         | Whenever an opponent draws their second card each turn, you create a Treasure token.                                     |
| Ripples of Undeath                     |  532 | never    | Step          | At the beginning of your first main phase, mill three cards. Then you may pay {1} and 3 life. If you do, put a card from |
| Mayhem Devil                           |  569 | reminder | Sacrificed    | Whenever a player sacrifices a permanent, ~ deals 1 damage to any target.                                                |
| Tireless Tracker                       |  669 | reminder | Sacrificed    | Whenever you sacrifice a Clue, put a +1/+1 counter on ~.                                                                 |
| Thopter Spy Network                    |  919 | never    | DealsDamage   | Whenever one or more artifact creatures you control deal combat damage to a player, draw a card.                         |
| Brash Taunter                          |  836 | reminder | DealtDamage   | Whenever ~ is dealt damage, it deals that much damage to target opponent.                                                |
| Black Market                           |  685 | never    | Step          | At the beginning of your first main phase, add {B} for each charge counter on ~.                                         |
| Burgeoning                             |  900 | reminder | PlaysLand     | Whenever an opponent plays a land, you may put a land card from your hand onto the battlefield.                          |
| Korvold, Fae-Cursed King               | 1801 | reminder | Sacrificed    | Whenever you sacrifice a permanent, put a +1/+1 counter on ~ and draw a card.                                            |
| Grim Hireling                          |  922 | never    | DealsDamage   | Whenever one or more creatures you control deal combat damage to a player, create two Treasure tokens.                   |
| Captain Lannery Storm                  | 1227 | reminder | Sacrificed    | Whenever you sacrifice a Treasure, ~ gets +1/+0 until end of turn.                                                       |
| Apex Altisaur                          | 1507 | reminder | DealtDamage   | Whenever ~ is dealt damage, it fights up to one target creature you don't control.                                       |
| Nuka-Cola Vending Machine              | 1294 | reminder | Sacrificed    | Whenever you sacrifice a Food, create a tapped Treasure token.                                                           |
| Shark Typhoon                          | 1221 | reminder | Cycled        | When you cycle ~, create an X/X blue Shark creature token with flying.                                                   |
| Mazirek, Kraul Death Priest            | 1540 | reminder | Sacrificed    | Whenever a player sacrifices another permanent, put a +1/+1 counter on each creature you control.                        |
| Crime Novelist                         | 1384 | reminder | Sacrificed    | Whenever you sacrifice an artifact, put a +1/+1 counter on ~ and add {R}.                                                |
| Rosie Cotton of South Lane             | 1298 | reminder | TokensCreated | Whenever you create a token, put a +1/+1 counter on target creature you control other than ~.                            |
| Quartzwood Crasher                     | 2024 | never    | DealsDamage   | Whenever one or more creatures you control with trample deal combat damage to a player, create an X/X green Dinosaur Bea |
| Juri, Master of the Revue              | 1847 | reminder | Sacrificed    | Whenever you sacrifice a permanent, put a +1/+1 counter on ~.                                                            |
| Hulking Raptor                         | 1912 | never    | Step          | At the beginning of your first main phase, add {G}{G}.                                                                   |
| Wrathful Raptors                       | 2663 | reminder | DealtDamage   | Whenever a Dinosaur you control is dealt damage, it deals that much damage to any target that isn't a Dinosaur.          |
| Scheming Silvertongue // Sign in Blood | 3090 | never    | Step          | At the beginning of your second main phase, if you gained 2 or more life this turn, ~ becomes prepared.                  |

## 3. Manual clause shapes (top 40 by estimated decks)

|     Decks | Cards | Phrase                                                                                                         | Most played example      |
| --------: | ----: | -------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 4,446,743 |     4 | Add one mana of any color that a land an opponent controls could produce                                       | Exotic Orchard           |
| 1,708,298 |     1 | When that mana is spent to cast a creature spell that shares a creature type with your commander, scry N       | Path of Ancestry         |
| 1,231,416 |    40 | Choose one                                                                                                     | Jeska's Will             |
| 1,082,386 |    27 | choose both                                                                                                    | Jeska's Will             |
| 1,049,455 |    14 | you control a commander as you cast ~                                                                          | Jeska's Will             |
| 1,014,514 |    91 | choose new targets for the copy                                                                                | Return the Favor         |
|   949,108 |     2 | they put it onto the battlefield                                                                               | Chaos Warp               |
|   948,527 |     1 | The owner of target permanent shuffles it into their library, then reveals the top card of their library       | Chaos Warp               |
|   948,527 |     1 | it's a permanent card                                                                                          | Chaos Warp               |
|   808,462 |    42 | The Ring tempts you                                                                                            | Fiery Inscription        |
|   775,479 |    29 | Choose a creature type                                                                                         | Distant Melody           |
|   755,936 |    25 | Choose a color                                                                                                 | Three Tree City          |
|   751,705 |     3 | the player doesn't                                                                                             | Smothering Tithe         |
|   731,770 |    34 | you cast it                                                                                                    | The One Ring             |
|   731,483 |     1 | draw up to two cards                                                                                           | Arcane Denial            |
|   689,775 |     1 | if you control four or more lands, untap that land                                                             | Fabled Passage           |
|   665,855 |    34 | Do this only once each turn                                                                                    | Terrasymbiosis           |
|   662,154 |     1 | choose new targets for target spell or ability                                                                 | Deflecting Swat          |
|   639,973 |     1 | Destroy target artifact, enchantment, or nonbasic land an opponent controls                                    | Boseiju, Who Endures     |
|   639,973 |     1 | That player may search their library for a land card with a basic land type, put it onto the battlefield, then | Boseiju, Who Endures     |
|   635,067 |     8 | Draw three cards, then put two cards from your hand on top of your library in any order                        | Brainstorm               |
|   619,428 |     1 | Search your library for up to two basic land cards that share a land type, put them onto the battlefield tappe | Myriad Landscape         |
|   602,594 |     5 | Change the target of target spell or ability with a single target                                              | Untimely Malfunction     |
|   595,222 |    67 | Put the rest on the bottom of your library in a random order                                                   | Jodah, the Unifier       |
|   562,189 |    37 | Roll a dN                                                                                                      | Ancient Copper Dragon    |
|   544,945 |     1 | All permanents you control phase out                                                                           | Teferi's Protection      |
|   544,945 |     1 | Until your next turn, your life total can't change and you gain protection from everything                     | Teferi's Protection      |
|   513,570 |     1 | At the beginning of your next main phase, add an amount of {M} equal to that spell's mana value                | Mana Drain               |
|   488,273 |     2 | play them this turn                                                                                            | Jeska's Will             |
|   486,013 |    56 | Sacrifice it                                                                                                   | The Fire Crystal         |
|   485,649 |     2 | For each color among permanents you control, add one mana of that color                                        | Bloom Tender             |
|   477,219 |    16 | reveal it and put it into your hand                                                                            | Herald's Horn            |
|   475,819 |     2 | You gain protection from everything until your next turn                                                       | The One Ring             |
|   473,443 |     1 | • Add {M} for each card in target opponent's hand                                                              | Jeska's Will             |
|   473,443 |     1 | • Exile the top three cards of your library                                                                    | Jeska's Will             |
|   469,002 |     1 | You lose life equal to that permanent's mana value                                                             | Feed the Swarm           |
|   439,841 |     1 | Buy Information — Draw a card                                                                                  | Black Market Connections |
|   439,841 |     1 | Hire a Mercenary — Create a N/N colorless Shapeshifter creature token with changeling                          | Black Market Connections |
|   439,841 |     1 | Sell Contraband — Create a Treasure token                                                                      | Black Market Connections |
|   439,774 |    81 | It's still a land                                                                                              | Destiny Spinner          |

## 4. Trigger audit: the oracle against the engine

14,529 permanents with a triggered paragraph; the oracle (packages/core/src/audit/oracle.ts, independent of the parser) read 14,131 of 16,339 conditions. Each card sat in seat 0 and seat 2 of 124 recorded four-player games (every acting and active seat: land played, fetch land cracked, spells cast, cards drawn, life gained, creatures entering, dying, attacking, blocking, dealing combat damage, steps), and the effects runtime was asked for every recorded event: **16,323,424 comparisons** with a firm oracle verdict.

| Class         | Cards | Commander-legal | Scenarios | Meaning                                                                                   |
| ------------- | ----: | --------------: | --------: | ----------------------------------------------------------------------------------------- |
| fires-wrong   |     0 |               0 |         0 | triggers automatically although the condition is false (wrong player or event)            |
| window-wrong  |   346 |             316 |    14,164 | a "check whether this triggers" window although the condition is false; bots carry it out |
| silent-wrong  |   179 |             165 |     1,596 | the condition is true and nothing happens (no trigger, no window)                         |
| no-event      |    68 |              61 |       480 | the condition is true and the engine raises no event for it                               |
| not-automated |   182 |             158 |     4,328 | the condition is true and only a reminder window opens (correct, by hand)                 |

Played out as whole games through submit with bots (human in seat 0 and in seat 2): 451 findings, 425 showed again; in 0 a bot carried out the window of a trigger that had not triggered.

### window-wrong: top shapes

| Cards | Legal |   Decks | Condition → event: engine                                                                                                         | Examples                                                                                                     |
| ----: | ----: | ------: | --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
|     1 |     1 | 254,277 | When ~ enters and whenever an opponent draws a card except the first one they draw in each of their draw steps  →  draw: reminder | Orcish Bowmasters                                                                                            |
|     3 |     3 | 187,424 | Whenever a player sacrifices a permanent  →  leaves: reminder                                                                     | Mayhem Devil, Carmen, Cruel Skymarcher, Merchant of Venom                                                    |
|     7 |     6 | 141,836 | Whenever you sacrifice a permanent  →  leaves: reminder                                                                           | Korvold, Fae-Cursed King, Juri, Master of the Revue, Havoc Jester, Blood Aspirant                            |
|     3 |     3 | 109,165 | Whenever a modified creature you control deals combat damage to a player  →  damage: reminder                                     | Kodama of the West Tree, SP//dr, Piloted by Peni, Araña, Heart of the Spider                                 |
|     1 |     1 |  96,543 | Whenever an artifact or creature an opponent controls enters untapped  →  enters: reminder                                        | Charismatic Conqueror                                                                                        |
|     3 |     3 |  81,535 | Whenever an opponent plays a land  →  enters: reminder                                                                            | Burgeoning, Dirtcowl Wurm, Hidden Stag                                                                       |
|     1 |     1 |  67,178 | Whenever you tap a nonland permanent for mana  →  tappedForMana: reminder                                                         | Kinnan, Bonder Prodigy                                                                                       |
|     7 |     7 |  65,415 | Whenever you sacrifice a creature  →  leaves: reminder                                                                            | Riveteers Ascendancy, Dina, Essence Brewer, Smothering Abomination, Dragon Appeasement                       |
|     1 |     1 |  62,690 | Whenever a player sacrifices another permanent  →  leaves: reminder                                                               | Mazirek, Kraul Death Priest                                                                                  |
|    14 |    14 |  60,084 | Whenever ~ blocks a creature  →  blocks: reminder                                                                                 | Brimaz, King of Oreskos, Wall of Frost, Wall of Tears, Aether Membrane                                       |
|     2 |     2 |  57,356 | Whenever a Xx you control becomes tapped  →  tapped: reminder                                                                     | Magda, Brazen Outlaw, Judge of Currents                                                                      |
|     5 |     5 |  56,062 | Whenever a creature deals combat damage to you  →  damage: reminder                                                               | The Cabbage Merchant, Teysa, Envoy of Ghosts, Strixhaven Stadium, Contested War Zone                         |
|     7 |     6 |  54,126 | Whenever ~ enters or deals combat damage to a player  →  damage: reminder                                                         | Aerial Extortionist, Tivit, Seller of Secrets, U.S.S. Reliant, From Hell's Heart, Kitsune, Dragon's Daughter |
|     1 |     1 |  50,069 | Whenever an opponent taps an artifact for mana  →  tappedForMana: reminder                                                        | Treasure Nabber                                                                                              |
|     1 |     1 |  49,259 | Whenever you cast a legendary spell from your hand  →  cast: reminder                                                             | Jodah, the Unifier                                                                                           |
|     1 |     1 |  47,912 | Whenever you cast a permanent spell with a mana cost that contains {X}  →  cast: reminder                                         | Unbound Flourishing                                                                                          |
|     1 |     1 |  44,263 | When ~ enters and whenever a creature you control deals combat damage to a player  →  damage: reminder                            | Derevi, Empyrial Tactician                                                                                   |
|     1 |     1 |  43,458 | Whenever an opponent sacrifices a nontoken permanent  →  leaves: reminder                                                         | It That Betrays                                                                                              |
|     2 |     2 |  43,435 | Whenever one or more creatures deal combat damage to you  →  damage: reminder                                                     | Witch-king of Angmar, Starscream, Power Hungry // Starscream, Seeker Leader                                  |
|     2 |     2 |  42,251 | Whenever a player plays a land  →  enters: reminder                                                                               | Horn of Greed, Pangosaur                                                                                     |
|     1 |     1 |  41,593 | Whenever you sacrifice another nontoken permanent during your turn  →  leaves: reminder                                           | Szarel, Genesis Shepherd                                                                                     |
|     1 |     1 |  41,376 | Whenever you cast a Xx creature spell from your graveyard  →  cast: reminder                                                      | Rivaz of the Claw                                                                                            |
|     3 |     3 |  39,831 | Whenever a face-down creature you control enters  →  enters: reminder                                                             | They Came from the Pipes, Trail of Mystery, Kadena, Slinking Sorcerer                                        |
|     2 |     2 |  37,656 | Whenever one or more creatures you control with counters on them deal combat damage to a player  →  damage: reminder              | Tidus, Yuna's Guardian, Fire Nation Salvagers                                                                |
|     1 |     1 |  36,455 | Whenever you sacrifice an artifact or creature  →  leaves: reminder                                                               | Ravenous Squirrel                                                                                            |

### silent-wrong: top shapes

| Cards | Legal |   Decks | Condition → event: engine                                                                                                                             | Examples                                                                                                  |
| ----: | ----: | ------: | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
|    25 |    22 | 666,511 | Whenever one or more creatures you control deal combat damage to a player  →  damage: nothing                                                         | Professional Face-Breaker, Grim Hireling, Knuckles the Echidna, Grazilaxx, Illithid Scholar               |
|    63 |    60 | 312,544 | When ~ is put into a graveyard from the battlefield  →  leaves (itself): nothing                                                                      | Rancor, Eumidian Hatchery, Eye of Nidhogg, Spine of Ish Sah                                               |
|     6 |     6 | 157,543 | When ~ enters or is put into a graveyard from the battlefield  →  leaves (itself): nothing                                                            | Ichor Wellspring, Mycosynth Wellspring, Prized Statue, Servo Schematic                                    |
|     1 |     1 |  92,004 | Whenever a land you control is put into a graveyard from the battlefield  →  leaves: nothing                                                          | Titania, Protector of Argoth                                                                              |
|    25 |    25 |  69,404 | Whenever ~ deals combat damage to a creature  →  damage (itself): nothing                                                                             | Obelisk Spider, Stinkweed Imp, Creepy Doll, Mirri the Cursed                                              |
|     4 |     3 |  37,248 | Whenever a creature deals damage to you  →  damage: nothing                                                                                           | No Mercy, Dread, Aurification, Snow Mercy                                                                 |
|    16 |    16 |  22,704 | Whenever ~ deals damage  →  damage (itself): nothing                                                                                                  | The Foretold Soldier, Olivia's Attendants, Phantom Nishoba, Cecil, Dark Knight // Cecil, Redeemed Paladin |
|     2 |     2 |  17,043 | Whenever ~ attacks  →  attacks (itself): nothing                                                                                                      | Jumbo Cactuar, Ace, Fearless Rebel                                                                        |
|     1 |     1 |  13,677 | Whenever ~ attacks, blocks, or becomes the target of a spell  →  blocks (itself): nothing                                                             | Giggling Skitterspike                                                                                     |
|     2 |     2 |  11,913 | Whenever you gain or lose life during your turn  →  gainLife: nothing                                                                                 | Moonstone Harbinger, Wax-Wane Witness                                                                     |
|     1 |     1 |  10,773 | Whenever one or more nontoken creatures you control deal combat damage to a player  →  damage: nothing                                                | Rooftop Bypass                                                                                            |
|     2 |     2 |   8,148 | Whenever ~ or another nontoken artifact you control is put into a graveyard from the battlefield or is put into exile from the battlefield  →  leaves | Psychomancer, Slagstone Refinery                                                                          |
|     1 |     1 |   7,788 | Whenever a permanent deals damage to you  →  damage: nothing                                                                                          | Dissipation Field                                                                                         |
|     1 |     1 |   6,391 | Whenever one or more artifacts you control leave the battlefield during your turn  →  leaves (itself): nothing                                        | Oni-Cult Anvil                                                                                            |
|     1 |     1 |   1,473 | When ~ enters and whenever another creature or artifact you control is put into a graveyard from the battlefield  →  leaves: nothing                  | Exuberant Fuseling                                                                                        |
|     7 |     6 |       0 | Whenever ~ deals damage to a creature  →  damage (itself): nothing                                                                                    | Bellowing Fiend, Lowland Basilisk, Matsu-Tribe Sniper, Pit Spawn                                          |
|     2 |     2 |       0 | Whenever a land is put into a graveyard from the battlefield  →  leaves: nothing                                                                      | Akki Raider, Dingus Egg                                                                                   |
|     2 |     1 |       0 | Whenever one or more creatures you control become blocked  →  becomesBlocked: nothing                                                                 | Big Spender, Hezrou // Demonic Stench                                                                     |
|     2 |     1 |       0 | Whenever one or more permanents you control leave the battlefield  →  leaves: nothing                                                                 | Minthara of the Absolute, Nefarious Imp                                                                   |
|     1 |     0 |       0 | When ~ enters  →  enters (itself): nothing                                                                                                            | "Brims" Barone, Midway Mobster                                                                            |
|     1 |     1 |       0 | When ~ dies  →  leaves (itself): nothing                                                                                                              | Fire Nation Warship                                                                                       |
|     1 |     1 |       0 | Whenever ~ or another nonland permanent you control is put into a graveyard from the battlefield  →  leaves (itself): nothing                         | Martyr's Bond                                                                                             |
|     1 |     1 |       0 | Whenever a creature you control deals combat damage to a creature  →  damage: nothing                                                                 | Quest for the Gemblades                                                                                   |
|     1 |     1 |       0 | Whenever one or more creatures you control become tapped  →  tapped: nothing                                                                          | Rewrite History                                                                                           |
|     1 |     1 |       0 | Whenever one or more other creatures you control leave the battlefield  →  leaves: nothing                                                            | Sally Sparrow                                                                                             |

### no-event: top shapes

| Cards | Legal |     Decks | Condition → event: engine                                                             | Examples                                                                                |
| ----: | ----: | --------: | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
|    50 |    47 | 1,147,011 | At the beginning of your first main phase  →  step: no engine event                   | Black Market Connections, Ripples of Undeath, Black Market, Hulking Raptor              |
|     6 |     6 |   122,097 | At the beginning of each of your postcombat main phases  →  step: no engine event     | Neheb, the Eternal, Florian, Voldaren Scion, Sphinx of the Second Sun, Tymna the Weaver |
|     3 |     2 |    47,344 | At the beginning of your second main phase  →  step: no engine event                  | Ninja Pizza, Estinien Varlineau, Elusen, the Giving                                     |
|     3 |     3 |    22,503 | At the beginning of each player's first main phase  →  step: no engine event          | Magus of the Vineyard, Eladamri's Vineyard, Cheering Crowd                              |
|     1 |     1 |     9,227 | At the beginning of each postcombat main phase  →  step: no engine event              | Belbe, Corrupted Observer                                                               |
|     3 |     0 |         0 | At the beginning of your precombat main phase  →  step: no engine event               | Alberix, the Trade Planet, Ghitu Embercoiler, The Charitable Kids                       |
|     2 |     2 |         0 | When ~ enters and at the beginning of your first main phase  →  step: no engine event | Crack in Time, Võx, Child of the Collective                                             |

### not-automated: top shapes

| Cards | Legal |   Decks | Condition → event: engine                                                                                                         | Examples                                                                          |
| ----: | ----: | ------: | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
|     1 |     1 | 254,277 | When ~ enters and whenever an opponent draws a card except the first one they draw in each of their draw steps  →  draw: reminder | Orcish Bowmasters                                                                 |
|     1 |     1 | 205,067 | Whenever ~ attacks or becomes the target of a spell  →  attacks (itself): reminder                                                | Goldspan Dragon                                                                   |
|     3 |     3 | 187,424 | Whenever a player sacrifices a permanent  →  leaves: reminder                                                                     | Mayhem Devil, Carmen, Cruel Skymarcher, Merchant of Venom                         |
|     7 |     6 | 141,836 | Whenever you sacrifice a permanent  →  leaves: reminder                                                                           | Korvold, Fae-Cursed King, Juri, Master of the Revue, Havoc Jester, Blood Aspirant |
|     6 |     6 | 120,646 | Whenever a player taps a land for mana  →  tappedForMana: reminder                                                                | Manabarbs, Heartbeat of Spring, Mana Flare, Dictate of Karametra                  |
|    12 |    10 | 113,667 | When ~ enters and at the beginning of your upkeep  →  step: reminder                                                              | Deep Space 9, Gathering Stone, Minsc & Boo, Timeless Heroes, Grell Philosopher    |
|     3 |     3 | 106,902 | Whenever you sacrifice a land  →  leaves: reminder                                                                                | Hearthhull, the Worldseed, Baloth Prime, Scouring Swarm                           |
|     5 |     5 | 103,107 | When ~ dies or is put into exile from the battlefield  →  leaves (itself): reminder                                               | Ilharg, the Raze-Boar, God-Eternal Oketra, God-Eternal Bontu, God-Eternal Rhonas  |
|     3 |     3 |  88,712 | When ~ enters and whenever you cast a spell with mana value N or greater  →  enters (itself): reminder                            | Up the Beanstalk, Brinelin, the Moon Kraken, Flaring Cinder                       |
|     2 |     2 |  81,535 | Whenever an opponent plays a land  →  enters: reminder                                                                            | Burgeoning, Dirtcowl Wurm                                                         |

## 5. Static abilities with a controller

| Class                 | Cards | Commander-legal | Most played                                                                                                                                                                                                                                                  |
| --------------------- | ----: | --------------: | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| anthem-wrong-player   |     0 |               0 |                                                                                                                                                                                                                                                              |
| anthem-not-applied    |     0 |               0 |                                                                                                                                                                                                                                                              |
| claims-triggers-wrong |     0 |               0 |                                                                                                                                                                                                                                                              |
| claims-triggers       |    15 |              13 | Elesh Norn, Mother of Machines, The Master, Multiplied, Nowhere to Run, Torpor Orb, Hushbringer, Doorkeeper Thrull, Jabs, Mistress of Mockery, Koh, the Face Stealer, The Cosplayzer, Hushwing Gryff, Idris, Soul of the TARDIS, Azorius Traffic Enforcement |

anthem: "Creatures you control / your opponents control get +N/+N" against the runtime's continuous effects on every seat's creatures. claims-triggers-wrong: with the card on the battlefield, another player's ordinary trigger (Soul Warden) becomes a "check this trigger" reminder although the card speaks only of its controller's permanents (or not of triggering at all).

## 6. Baseline

The nightly run fails when a card has a finding of a class it isn't filed under (packages/core/src/audit/baseline.json keeps the cards' ids per class; the gaps are in engine-gaps.md), or when the word-matched fallback grows:

| Class                                         | Cards filed |
| --------------------------------------------- | ----------: |
| fires-wrong                                   |           0 |
| window-wrong                                  |         346 |
| silent-wrong                                  |         179 |
| no-event                                      |          68 |
| anthem-wrong-player                           |           0 |
| anthem-not-applied                            |           0 |
| claims-triggers-wrong                         |           0 |
| word-matched fallback (Commander-legal cards) |        2177 |

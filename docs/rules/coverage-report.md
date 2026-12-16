# Rules coverage and trigger audit (T-196a)

Generated 2026-12-16 by `pnpm --filter @edh-lab/core audit:cards` from the data branch (35,132 cards, 32,654 Commander-legal, EDHREC lists built 2026-12-15), in 115 s. Summary only: the full lists (coverage.json, audit.json) are published on the data branch under `audit/` by the nightly workflow. Do not edit by hand.

## 1. Parser coverage (Commander-legal cards)

| Cards by EDHREC rank |  Cards | No Manual part | Share |
| -------------------- | -----: | -------------: | ----: |
| top 100              |    100 |             87 |   87% |
| top 500              |    500 |            398 | 79.6% |
| top 1,000            |  1,000 |            731 | 73.1% |
| top 3,000            |  3,000 |          1,732 | 57.7% |
| top 10,000           | 10,000 |          4,322 | 43.2% |
| all                  | 32,654 |         14,878 | 45.6% |

Weighted by play (estimated decks: EDHREC's 500 most-played commanders, decks times inclusion): **65.6%** of card slots are cards with no Manual part. Parse failures: 0.

| Ability kind | Abilities | With a Manual part | Fully parsed |
| ------------ | --------: | -----------------: | -----------: |
| Keyword      |    16,182 |                  0 |         100% |
| Triggered    |    15,875 |              8,258 |          48% |
| Activated    |    10,643 |              3,425 |        67.8% |
| Spell        |     8,387 |              4,299 |        48.7% |
| Static       |     8,336 |              4,918 |          41% |
| Replacement  |     1,788 |                550 |        69.2% |

## 2. How triggered abilities reach the runtime (Commander-legal)

| Route                                                                            | Abilities |  Cards | Estimated decks |
| -------------------------------------------------------------------------------- | --------: | -----: | --------------: |
| event: parsed, triggered from an engine event                                    |    12,258 | 11,136 |     119,248,807 |
| **words: condition not parsed, matched by its words (can ask the wrong player)** |     2,461 |  2,370 |      16,775,559 |
| reminder: parsed, no engine event, a reminder when an event plausibly fits       |       250 |    247 |       2,937,634 |
| never: parsed, the runtime never triggers it                                     |       287 |    279 |       3,789,928 |
| engine: Saga chapters (lore counters)                                            |       619 |    237 |       2,341,089 |

### Most played cards with a word-matched trigger (top 40 of 2,461 abilities)

| Card                               | Rank | Trigger                                                                                                                                                |
| ---------------------------------- | ---: | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Mirkwood Bats                      |  233 | Whenever you create or sacrifice a token, each opponent loses 1 life.                                                                                  |
| Orcish Bowmasters                  |  269 | When ~ enters and whenever an opponent draws a card except the first one they draw in each of their draw steps, ~ deals 1 damage to any target. Then a |
| Goldspan Dragon                    |  361 | Whenever ~ attacks or becomes the target of a spell, create a Treasure token.                                                                          |
| Kutzil, Malamet Exemplar           |  399 | Whenever one or more creatures you control each with power greater than its base power deals combat damage to a player, draw a card.                   |
| Pact of Negation                   |  374 | At the beginning of your next upkeep, pay {3}{U}{U}. If you don't, you lose the game.                                                                  |
| The Gitrog Monster                 |  907 | Whenever one or more land cards are put into your graveyard from anywhere, draw a card.                                                                |
| Terrasymbiosis                     |  710 | Whenever you put one or more +1/+1 counters on a creature you control, you may draw that many cards. Do this only once each turn.                      |
| Bloodchief Ascension               |  769 | Whenever a card is put into an opponent's graveyard from anywhere, if ~ has three or more quest counters on it, you may have that player lose 2 life.  |
| Charismatic Conqueror              | 1081 | Whenever an artifact or creature an opponent controls enters untapped, they may tap that permanent. If they don't, you create a 1/1 white Vampire crea |
| Hedge Shredder                     | 1281 | Whenever one or more land cards are put into your graveyard from your library, put them onto the battlefield tapped.                                   |
| Exemplar of Light                  | 1069 | Whenever you put one or more +1/+1 counters on ~, draw a card. This ability triggers only once each turn.                                              |
| Archfiend of Ifnir                 | 1259 | Whenever you cycle or discard another card, put a -1/-1 counter on each creature your opponents control.                                               |
| Mesmeric Orb                       | 1099 | Whenever a permanent becomes untapped, that permanent's controller mills a card.                                                                       |
| Badgermole Cub                     | 1035 | Whenever you tap a creature for mana, add an additional {G}.                                                                                           |
| Curse of Opulence                  |  689 | Whenever enchanted player is attacked, create a Gold token. Each opponent attacking that player does the same.                                         |
| Kaya's Ghostform                   |  767 | When enchanted permanent dies or is put into exile, return that card to the battlefield under your control.                                            |
| Anim Pakal, Thousandth Moon        | 1134 | Whenever you attack with one or more non-Gnome creatures, put a +1/+1 counter on ~, then create X 1/1 colorless Gnome artifact creature tokens that ar |
| Trouble in Pairs                   |  615 | Whenever an opponent attacks you with two or more creatures, draws their second card each turn, or casts their second spell each turn, you draw a card |
| Mangara, the Diplomat              |  610 | Whenever an opponent attacks with creatures, if two or more of those creatures are attacking you and/or planeswalkers you control, draw a card.        |
| Forsaken Monument                  |  841 | Whenever you tap a permanent for {C}, add an additional {C}.                                                                                           |
| Insidious Roots                    | 1499 | Whenever one or more creature cards leave your graveyard, create a 0/1 green Plant creature token, then put a +1/+1 counter on each Plant you control. |
| Kodama of the West Tree            |  890 | Whenever a modified creature you control deals combat damage to a player, search your library for a basic land card, put it onto the battlefield tappe |
| Call of the Ring                   | 1437 | Whenever you choose a creature as your Ring-bearer, you may pay 2 life. If you do, draw a card.                                                        |
| All Will Be One                    | 1375 | Whenever you put one or more counters on a permanent or player, ~ deals that much damage to target opponent, creature an opponent controls, or planesw |
| Midnight Clock                     |  677 | When the twelfth hour counter is put on ~, shuffle your hand and graveyard into your library, then draw seven cards. Exile ~.                          |
| Up the Beanstalk                   | 1163 | When ~ enters and whenever you cast a spell with mana value 5 or greater, draw a card.                                                                 |
| Amulet of Vigor                    | 1250 | Whenever a permanent you control enters tapped, untap it.                                                                                              |
| Teval's Judgment                   | 1657 | Whenever one or more cards leave your graveyard, choose one that hasn't been chosen this turn — • Draw a card. • Create a Treasure token. • Create a 2 |
| Kinnan, Bonder Prodigy             | 1370 | Whenever you tap a nonland permanent for mana, add one mana of any type that permanent produced.                                                       |
| Colossal Grave-Reaver              | 1796 | Whenever one or more creature cards are put into your graveyard from your library, put one of them onto the battlefield.                               |
| Mikaeus, the Unhallowed            | 1333 | Whenever a Human deals damage to you, destroy it.                                                                                                      |
| Horizon Explorer                   | 1630 | Whenever you attack a player, create a Lander token.                                                                                                   |
| Scrap Trawler                      |  904 | Whenever ~ dies or another artifact you control is put into a graveyard from the battlefield, return to your hand target artifact card in your graveya |
| Rosie Cotton of South Lane         | 1298 | When Rosie Cotton enters, create a Food token.                                                                                                         |
| Pollywog Prodigy                   | 1332 | Whenever an opponent casts a noncreature spell with mana value less than ~'s power, draw a card.                                                       |
| Teval, the Balanced Scale          | 2557 | Whenever one or more cards leave your graveyard, create a 2/2 black Zombie Druid creature token.                                                       |
| Magda, Brazen Outlaw               | 1209 | Whenever a Dwarf you control becomes tapped, create a Treasure token.                                                                                  |
| Walk-In Closet // Forgotten Cellar | 1953 | When you unlock this door, you may cast spells from your graveyard this turn, and if a card would be put into your graveyard from anywhere this turn,  |
| Full Throttle                      | 1260 | At the beginning of each combat this turn, untap all creatures that attacked this turn.                                                                |
| Valgavoth, Harrower of Souls       | 2380 | Whenever an opponent loses life for the first time during each of their turns, put a +1/+1 counter on ~ and draw a card.                               |

### Most played cards with a trigger that never triggers or only reminds (top 25)

| Card                                   | Rank | Route    | Kind          | Trigger                                                                                                                  |
| -------------------------------------- | ---: | -------- | ------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Black Market Connections               |  126 | never    | Step          | At the beginning of your first main phase, choose one or more — • Sell Contraband — Create a Treasure token. You lose 1  |
| Professional Face-Breaker              |  200 | never    | DealsDamage   | Whenever one or more creatures you control deal combat damage to a player, create a Treasure token.                      |
| Faerie Mastermind                      |  282 | never    | Draws         | Whenever an opponent draws their second card each turn, you draw a card.                                                 |
| Gleaming Splendor                      | 1339 | never    | Draws         | Whenever an opponent draws their second card each turn, you create a Treasure token.                                     |
| Ripples of Undeath                     |  533 | never    | Step          | At the beginning of your first main phase, mill three cards. Then you may pay {1} and 3 life. If you do, put a card from |
| Mayhem Devil                           |  569 | reminder | Sacrificed    | Whenever a player sacrifices a permanent, ~ deals 1 damage to any target.                                                |
| Tireless Tracker                       |  669 | reminder | Sacrificed    | Whenever you sacrifice a Clue, put a +1/+1 counter on ~.                                                                 |
| Thopter Spy Network                    |  921 | never    | DealsDamage   | Whenever one or more artifact creatures you control deal combat damage to a player, draw a card.                         |
| Brash Taunter                          |  836 | reminder | DealtDamage   | Whenever ~ is dealt damage, it deals that much damage to target opponent.                                                |
| Black Market                           |  685 | never    | Step          | At the beginning of your first main phase, add {B} for each charge counter on ~.                                         |
| Burgeoning                             |  900 | reminder | PlaysLand     | Whenever an opponent plays a land, you may put a land card from your hand onto the battlefield.                          |
| Korvold, Fae-Cursed King               | 1801 | reminder | Sacrificed    | Whenever you sacrifice a permanent, put a +1/+1 counter on ~ and draw a card.                                            |
| Grim Hireling                          |  922 | never    | DealsDamage   | Whenever one or more creatures you control deal combat damage to a player, create two Treasure tokens.                   |
| Captain Lannery Storm                  | 1227 | reminder | Sacrificed    | Whenever you sacrifice a Treasure, ~ gets +1/+0 until end of turn.                                                       |
| Apex Altisaur                          | 1508 | reminder | DealtDamage   | Whenever ~ is dealt damage, it fights up to one target creature you don't control.                                       |
| Nuka-Cola Vending Machine              | 1294 | reminder | Sacrificed    | Whenever you sacrifice a Food, create a tapped Treasure token.                                                           |
| Shark Typhoon                          | 1222 | reminder | Cycled        | When you cycle ~, create an X/X blue Shark creature token with flying.                                                   |
| Mazirek, Kraul Death Priest            | 1540 | reminder | Sacrificed    | Whenever a player sacrifices another permanent, put a +1/+1 counter on each creature you control.                        |
| Crime Novelist                         | 1384 | reminder | Sacrificed    | Whenever you sacrifice an artifact, put a +1/+1 counter on ~ and add {R}.                                                |
| Rosie Cotton of South Lane             | 1298 | reminder | TokensCreated | Whenever you create a token, put a +1/+1 counter on target creature you control other than Rosie Cotton.                 |
| Quartzwood Crasher                     | 2022 | never    | DealsDamage   | Whenever one or more creatures you control with trample deal combat damage to a player, create an X/X green Dinosaur Bea |
| Juri, Master of the Revue              | 1847 | reminder | Sacrificed    | Whenever you sacrifice a permanent, put a +1/+1 counter on ~.                                                            |
| Hulking Raptor                         | 1912 | never    | Step          | At the beginning of your first main phase, add {G}{G}.                                                                   |
| Wrathful Raptors                       | 2663 | reminder | DealtDamage   | Whenever a Dinosaur you control is dealt damage, it deals that much damage to any target that isn't a Dinosaur.          |
| Scheming Silvertongue // Sign in Blood | 3098 | never    | Step          | At the beginning of your second main phase, if you gained 2 or more life this turn, ~ becomes prepared.                  |

## 3. Manual clause shapes (top 40 by estimated decks)

|     Decks | Cards | Phrase                                                                                                         | Most played example      |
| --------: | ----: | -------------------------------------------------------------------------------------------------------------- | ------------------------ |
| 4,446,743 |     4 | Add one mana of any color that a land an opponent controls could produce                                       | Exotic Orchard           |
| 1,708,298 |     1 | When that mana is spent to cast a creature spell that shares a creature type with your commander, scry N       | Path of Ancestry         |
| 1,231,416 |    40 | Choose one                                                                                                     | Jeska's Will             |
| 1,082,386 |    27 | choose both                                                                                                    | Jeska's Will             |
| 1,049,455 |    14 | you control a commander as you cast ~                                                                          | Jeska's Will             |
| 1,011,622 |    90 | choose new targets for the copy                                                                                | Return the Favor         |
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
|   595,070 |    22 | Earthbend N                                                                                                    | Badgermole Cub           |
|   562,189 |    37 | Roll a dN                                                                                                      | Ancient Copper Dragon    |
|   544,945 |     1 | All permanents you control phase out                                                                           | Teferi's Protection      |
|   544,945 |     1 | Until your next turn, your life total can't change and you gain protection from everything                     | Teferi's Protection      |
|   513,570 |     1 | At the beginning of your next main phase, add an amount of {M} equal to that spell's mana value                | Mana Drain               |
|   488,273 |     2 | play them this turn                                                                                            | Jeska's Will             |
|   486,013 |    58 | Sacrifice it                                                                                                   | The Fire Crystal         |
|   485,649 |     2 | For each color among permanents you control, add one mana of that color                                        | Bloom Tender             |
|   477,219 |    16 | reveal it and put it into your hand                                                                            | Herald's Horn            |
|   475,819 |     2 | You gain protection from everything until your next turn                                                       | The One Ring             |
|   473,443 |     1 | • Add {M} for each card in target opponent's hand                                                              | Jeska's Will             |
|   473,443 |     1 | • Exile the top three cards of your library                                                                    | Jeska's Will             |
|   469,002 |     1 | You lose life equal to that permanent's mana value                                                             | Feed the Swarm           |
|   457,448 |     1 | Put a burden counter on ~, then draw a card for each burden counter on ~                                       | The One Ring             |
|   457,448 |     1 | You lose N life for each burden counter on ~                                                                   | The One Ring             |
|   439,841 |     1 | Buy Information — Draw a card                                                                                  | Black Market Connections |

## 4. Trigger audit: the oracle against the engine

14,529 permanents with a triggered paragraph; the oracle (packages/core/src/audit/oracle.ts, independent of the parser) read 14,131 of 16,339 conditions. Each card sat in seat 0 and seat 2 of 124 recorded four-player games (every acting and active seat: land played, fetch land cracked, spells cast, cards drawn, life gained, creatures entering, dying, attacking, blocking, dealing combat damage, steps), and the effects runtime was asked for every recorded event: **16,323,352 comparisons** with a firm oracle verdict.

| Class         | Cards | Commander-legal | Scenarios | Meaning                                                                                   |
| ------------- | ----: | --------------: | --------: | ----------------------------------------------------------------------------------------- |
| fires-wrong   |     4 |               4 |        24 | triggers automatically although the condition is false (wrong player or event)            |
| window-wrong  |   746 |             665 |    49,040 | a "check whether this triggers" window although the condition is false; bots carry it out |
| silent-wrong  |   181 |             167 |     1,600 | the condition is true and nothing happens (no trigger, no window)                         |
| no-event      |    68 |              61 |       480 | the condition is true and the engine raises no event for it                               |
| not-automated |   257 |             224 |     5,426 | the condition is true and only a reminder window opens (correct, by hand)                 |

Played out as whole games through submit with bots (human in seat 0 and in seat 2): 870 findings, 839 showed again; in 97 a bot carried out the window of a trigger that had not triggered.

### fires-wrong: top shapes

| Cards | Legal |  Decks | Condition → event: engine                                                             | Examples                                                                                              |
| ----: | ----: | -----: | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
|     4 |     4 | 72,358 | Whenever a creature deals combat damage to one of your opponents  →  damage: triggers | Gonti, Night Minister, Edric, Spymaster of Trest, Gix, Yawgmoth Praetor, Firkraag, Cunning Instigator |

### window-wrong: top shapes

| Cards | Legal |   Decks | Condition → event: engine                                                                                                           | Examples                                                                                           |
| ----: | ----: | ------: | ----------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
|     1 |     1 | 254,277 | When ~ enters and whenever an opponent draws a card except the first one they draw in each of their draw steps  →  enters: reminder | Orcish Bowmasters                                                                                  |
|     3 |     3 | 187,424 | Whenever a player sacrifices a permanent  →  leaves: reminder                                                                       | Mayhem Devil, Carmen, Cruel Skymarcher, Merchant of Venom                                          |
|     7 |     7 | 160,107 | Whenever you attack with two or more creatures  →  attacks: reminder                                                                | Twenty-Toed Toad, Firemane Commando, Eiganjo Dynastorian // Replenish, Chivalric Alliance          |
|     7 |     7 | 158,047 | Whenever you attack a player  →  attacks: reminder                                                                                  | Horizon Explorer, Echoing Assault, Soaring Lightbringer, Karazikar, the Eye Tyrant                 |
|     7 |     6 | 141,836 | Whenever you sacrifice a permanent  →  leaves: reminder                                                                             | Korvold, Fae-Cursed King, Juri, Master of the Revue, Havoc Jester, Blood Aspirant                  |
|     9 |     8 | 137,823 | When ~ enters  →  enters: reminder                                                                                                  | Rosie Cotton of South Lane, Éomer, King of Rohan, Éowyn, Fearless Knight, Sharae of Numbing Depths |
|    10 |    10 | 122,218 | Whenever you attack with one or more Xx  →  attacks: reminder                                                                       | Hermes, Overseer of Elpis, Persistent Marshstalker, Varina, Lich Queen, Sidar Jabari of Zhalfir    |
|    12 |    10 | 113,667 | When ~ enters and at the beginning of your upkeep  →  enters: reminder                                                              | Deep Space 9, Gathering Stone, Minsc & Boo, Timeless Heroes, Grell Philosopher                     |
|     3 |     3 | 109,165 | Whenever a modified creature you control deals combat damage to a player  →  damage: reminder                                       | Kodama of the West Tree, SP//dr, Piloted by Peni, Araña, Heart of the Spider                       |
|     2 |     2 | 108,184 | Whenever you tap a creature for mana  →  tappedForMana: reminder                                                                    | Badgermole Cub, Leyline of Abundance                                                               |
|     1 |     1 |  96,543 | Whenever an artifact or creature an opponent controls enters untapped  →  enters: reminder                                          | Charismatic Conqueror                                                                              |
|     2 |     2 |  90,495 | Whenever an opponent attacks with creatures  →  attacks: reminder                                                                   | Mangara, the Diplomat, Tomik, Wielder of Law                                                       |
|     3 |     3 |  88,712 | When ~ enters and whenever you cast a spell with mana value N or greater  →  enters: reminder                                       | Up the Beanstalk, Brinelin, the Moon Kraken, Flaring Cinder                                        |
|     1 |     1 |  81,906 | Whenever you attack with one or more non-Gnome creatures  →  attacks: reminder                                                      | Anim Pakal, Thousandth Moon                                                                        |
|     3 |     3 |  81,535 | Whenever an opponent plays a land  →  enters: reminder                                                                              | Burgeoning, Dirtcowl Wurm, Hidden Stag                                                             |
|    11 |    11 |  76,995 | Whenever a creature attacks you or a planeswalker you control  →  attacks: reminder                                                 | Revenge of Ravens, Sarkhan the Masterless, Marchesa's Decree, Thantis, the Warweaver               |
|     5 |     4 |  72,223 | Whenever you cast a spell with {X} in its mana cost  →  cast: reminder                                                              | Elementalist's Palette, Zaxara, the Exemplary, Geometer's Arthropod, Anina, Natural Parallelist    |
|    23 |    22 |  69,018 | Whenever a creature you control attacks alone  →  attacks: reminder                                                                 | Squall, SeeD Mercenary, Altar of the Goyf, Spider-Man Noir, Team Avatar                            |
|     1 |     1 |  68,454 | Whenever a permanent you control enters tapped  →  enters: reminder                                                                 | Amulet of Vigor                                                                                    |
|     1 |     1 |  67,178 | Whenever you tap a nonland permanent for mana  →  tappedForMana: reminder                                                           | Kinnan, Bonder Prodigy                                                                             |
|     7 |     7 |  65,415 | Whenever you sacrifice a creature  →  leaves: reminder                                                                              | Riveteers Ascendancy, Dina, Essence Brewer, Smothering Abomination, Dragon Appeasement             |
|     1 |     1 |  62,690 | Whenever a player sacrifices another permanent  →  leaves: reminder                                                                 | Mazirek, Kraul Death Priest                                                                        |
|    14 |    14 |  60,084 | Whenever ~ blocks a creature  →  blocks: reminder                                                                                   | Brimaz, King of Oreskos, Wall of Frost, Wall of Tears, Aether Membrane                             |
|     2 |     2 |  57,356 | Whenever a Xx you control becomes tapped  →  tapped: reminder                                                                       | Magda, Brazen Outlaw, Judge of Currents                                                            |
|    11 |    10 |  56,928 | Whenever you cast a spell during an opponent's turn  →  cast: reminder                                                              | Voracious Tome-Skimmer, Katara, Waterbending Master, Fire Nation Occupation, Faerie Tauntings      |

### silent-wrong: top shapes

| Cards | Legal |   Decks | Condition → event: engine                                                                                                                             | Examples                                                                                                  |
| ----: | ----: | ------: | ----------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
|    25 |    22 | 666,511 | Whenever one or more creatures you control deal combat damage to a player  →  damage: nothing                                                         | Professional Face-Breaker, Grim Hireling, Knuckles the Echidna, Grazilaxx, Illithid Scholar               |
|    63 |    60 | 312,544 | When ~ is put into a graveyard from the battlefield  →  leaves (itself): nothing                                                                      | Rancor, Eumidian Hatchery, Eye of Nidhogg, Spine of Ish Sah                                               |
|     6 |     6 | 157,543 | When ~ enters or is put into a graveyard from the battlefield  →  leaves (itself): nothing                                                            | Ichor Wellspring, Mycosynth Wellspring, Prized Statue, Servo Schematic                                    |
|     1 |     1 |  92,004 | Whenever a land you control is put into a graveyard from the battlefield  →  leaves: nothing                                                          | Titania, Protector of Argoth                                                                              |
|    25 |    25 |  69,404 | Whenever ~ deals combat damage to a creature  →  damage (itself): nothing                                                                             | Obelisk Spider, Stinkweed Imp, Creepy Doll, Mirri the Cursed                                              |
|     1 |     1 |  41,593 | Whenever you sacrifice another nontoken permanent during your turn  →  leaves: nothing                                                                | Szarel, Genesis Shepherd                                                                                  |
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
|     1 |     1 |   1,099 | Whenever you sacrifice a permanent during your turn  →  leaves: nothing                                                                               | Tolls of War                                                                                              |
|     7 |     6 |       0 | Whenever ~ deals damage to a creature  →  damage (itself): nothing                                                                                    | Bellowing Fiend, Lowland Basilisk, Matsu-Tribe Sniper, Pit Spawn                                          |
|     2 |     2 |       0 | Whenever a land is put into a graveyard from the battlefield  →  leaves: nothing                                                                      | Akki Raider, Dingus Egg                                                                                   |
|     2 |     1 |       0 | Whenever one or more creatures you control become blocked  →  becomesBlocked: nothing                                                                 | Big Spender, Hezrou // Demonic Stench                                                                     |
|     2 |     1 |       0 | Whenever one or more permanents you control leave the battlefield  →  leaves: nothing                                                                 | Minthara of the Absolute, Nefarious Imp                                                                   |
|     1 |     0 |       0 | When ~ enters  →  enters (itself): nothing                                                                                                            | "Brims" Barone, Midway Mobster                                                                            |
|     1 |     1 |       0 | When ~ dies  →  leaves (itself): nothing                                                                                                              | Fire Nation Warship                                                                                       |
|     1 |     1 |       0 | Whenever ~ or another nonland permanent you control is put into a graveyard from the battlefield  →  leaves (itself): nothing                         | Martyr's Bond                                                                                             |
|     1 |     1 |       0 | Whenever a creature you control deals combat damage to a creature  →  damage: nothing                                                                 | Quest for the Gemblades                                                                                   |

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

| Cards | Legal |   Decks | Condition → event: engine                                                                                                         | Examples                                                                                  |
| ----: | ----: | ------: | --------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
|    13 |    12 | 345,090 | When ~ enters  →  enters (itself): reminder                                                                                       | Annie Joins Up, Cloud, Midgar Mercenary, Rosie Cotton of South Lane, Éomer, King of Rohan |
|     1 |     1 | 254,277 | When ~ enters and whenever an opponent draws a card except the first one they draw in each of their draw steps  →  draw: reminder | Orcish Bowmasters                                                                         |
|     1 |     1 | 205,067 | Whenever ~ attacks or becomes the target of a spell  →  attacks (itself): reminder                                                | Goldspan Dragon                                                                           |
|     3 |     3 | 187,424 | Whenever a player sacrifices a permanent  →  leaves: reminder                                                                     | Mayhem Devil, Carmen, Cruel Skymarcher, Merchant of Venom                                 |
|     1 |     1 | 152,661 | Whenever you cast or copy an instant or sorcery spell  →  cast: reminder                                                          | Veyran, Voice of Duality                                                                  |
|     7 |     6 | 141,836 | Whenever you sacrifice a permanent  →  leaves: reminder                                                                           | Korvold, Fae-Cursed King, Juri, Master of the Revue, Havoc Jester, Blood Aspirant         |
|     6 |     6 | 120,646 | Whenever a player taps a land for mana  →  tappedForMana: reminder                                                                | Manabarbs, Heartbeat of Spring, Mana Flare, Dictate of Karametra                          |
|    12 |    10 | 113,667 | When ~ enters and at the beginning of your upkeep  →  step: reminder                                                              | Deep Space 9, Gathering Stone, Minsc & Boo, Timeless Heroes, Grell Philosopher            |
|     3 |     3 | 106,902 | Whenever you sacrifice a land  →  leaves: reminder                                                                                | Hearthhull, the Worldseed, Baloth Prime, Scouring Swarm                                   |
|     5 |     5 | 103,107 | When ~ dies or is put into exile from the battlefield  →  leaves (itself): reminder                                               | Ilharg, the Raze-Boar, God-Eternal Oketra, God-Eternal Bontu, God-Eternal Rhonas          |

## 5. Static abilities with a controller

| Class                 | Cards | Commander-legal | Most played                                                                                                                                                                                                                                        |
| --------------------- | ----: | --------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| anthem-wrong-player   |     0 |               0 |                                                                                                                                                                                                                                                    |
| anthem-not-applied    |     0 |               0 |                                                                                                                                                                                                                                                    |
| claims-triggers-wrong |    35 |              32 | Roaming Throne, Panharmonicon, Harmonic Prodigy, Veyran, Voice of Duality, Ancient Greenwarden, Annie Joins Up, Isshin, Two Heavens as One, Delney, Streetwise Lookout, Teysa Karlov, Traveling Chocobo, Echoes of Eternity, Yarok, the Desecrated |
| claims-triggers       |    53 |              48 | Roaming Throne, Panharmonicon, Harmonic Prodigy, Veyran, Voice of Duality, Ancient Greenwarden, Wizard's Staff, Annie Joins Up, Isshin, Two Heavens as One, Delney, Streetwise Lookout, Teysa Karlov, Traveling Chocobo, Cloud, Midgar Mercenary   |

anthem: "Creatures you control / your opponents control get +N/+N" against the runtime's continuous effects on every seat's creatures. claims-triggers-wrong: with the card on the battlefield, another player's ordinary trigger (Soul Warden) becomes a "check this trigger" reminder although the card speaks only of its controller's permanents (or not of triggering at all).

## 6. Baseline

The nightly run fails when a card has a finding of a class it isn't filed under (packages/core/src/audit/baseline.json keeps the cards' ids per class; the gaps are in engine-gaps.md), or when the word-matched fallback grows:

| Class                                         | Cards filed |
| --------------------------------------------- | ----------: |
| fires-wrong                                   |           4 |
| window-wrong                                  |         746 |
| silent-wrong                                  |         181 |
| no-event                                      |          68 |
| anthem-wrong-player                           |           0 |
| anthem-not-applied                            |           0 |
| claims-triggers-wrong                         |          35 |
| word-matched fallback (Commander-legal cards) |        2370 |

# Deck sweep ledger

2026-12-19: 25 games (seeds 1..25), bots "basic" in every seat, turn cap 40, 36 s.
Decks: Y'shtola, Night's Blessed, Edgar Markov, The Ur-Dragon, Atraxa, Praetors' Voice, Vivi Ornitier, Krenko, Mob Boss, Teval, the Balanced Scale, Sauron, the Dark Lord, Fire Lord Azula, Kaalia of the Vast, Giada, Font of Hope, Pantlaza, Sun-Favored, Ms. Bumbleflower, Toph, the First Metalbender, Lathril, Blade of the Elves, Hearthhull, the Worldseed, Cloud, Ex-SOLDIER, The Wise Mothman, Jodah, the Unifier, Kefka, Court Mage // Kefka, Ruler of Ruin, Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel, Nekusar, the Mindrazer, Kenrith, the Returned King, Isshin, Two Heavens as One, Yuriko, the Tiger's Shadow, Hashaton, Scarab's Fist, Ashling, the Limitless, Baylen, the Haymaker, Valgavoth, Harrower of Souls, Miirym, Sentinel Wyrm, Chatterfang, Squirrel General, Ulalek, Fused Atrocity, Bello, Bard of the Brambles, Esika, God of the Tree // The Prismatic Bridge, Rin and Seri, Inseparable, Hakbal of the Surging Soul, Muldrotha, the Gravetide, Glarb, Calamity's Augur, Maralen, Fae Ascendant, Kuja, Genome Sorcerer // Trance Kuja, Fate Defied, Animar, Soul of Elements, Tidus, Yuna's Guardian, Ureni of the Unwritten, Aragorn, the Uniter, Mr. House, President and CEO, Caesar, Legion's Emperor, Ygra, Eater of All, Oloro, Ageless Ascetic, Arcades, the Strategist, Kinnan, Bonder Prodigy, Wilhelt, the Rotcleaver, Flubs, the Fool, Breya, Etherium Shaper, Meren of Clan Nel Toth, The Necrobloom, Avatar Aang // Aang, Master of Elements, The Wandering Minstrel, Terra, Herald of Hope, Zurgo Stormrender, Felothar the Steadfast, Korvold, Fae-Cursed King, Atla Palani, Nest Tender, Teysa Karlov, Betor, Ancestor's Voice, Zhulodok, Void Gorger, Auntie Ool, Cursewretch, Tom Bombadil, Queen Marchesa, Gishath, Sun's Avatar, Choco, Seeker of Paradise, Urza, Lord High Artificer, Kilo, Apogee Mind, Shorikai, Genesis Engine, Helga, Skittish Seer, Kotis, the Fangkeeper, Terra, Magical Adept // Esper Terra, Sisay, Weatherlight Captain, K'rrik, Son of Yawgmoth, Arabella, Abandoned Doll, Go-Shintai of Life's Origin, Zaxara, the Exemplary, The First Sliver, Norman Osborn // Green Goblin, Ragost, Deft Gastronaut, Hope Estheim, Xyris, the Writhing Storm, Ghyrson Starn, Kelermorph, Witherbloom, the Balancer, Eriette of the Charmed Apple, High Perfect Morcant, Henzie "Toolbox" Torre, Captain N'ghathrod, Jace, Multiverse Architect, Urtet, Remnant of Memnarch, Omnath, Locus of Creation, Jin Sakai, Ghost of Tsushima, Voja, Jaws of the Conclave, Magda, Brazen Outlaw, Obeka, Splitter of Seconds, Alela, Cunning Conqueror.

| Per game | Count |
| --- | ---: |
| moves | 1858.72 |
| turns | 37.12 |
| manual windows | 27.24 |
| reminder windows ("check whether this triggers") | 14.44 |
| windows a bot carried out by hand / closed with nothing done | 6.12 / 35.56 |
| refusals of a bot's intent | 0.32 |
| runtime errors | 0.00 |
| triggers: automatic / reminders | 59.24 / 14.48 |
| triggers with a firm oracle verdict | 50.60 |
| reminders for a trigger whose condition is false | 4.56 |

Ends: won 14, turn cap 11.

## Invariant violations

None.

## Top 50 by card and reason (per game)

| # | Card | Kind | Reason | Per game | Games | Bot did it / undone | Example |
| ---: | --- | --- | --- | ---: | ---: | --- | --- |
| 1 | Flubs, the Fool | reminder | unreadable trigger (matched by its words) | 1.92 | 1 | 0 / 48 | s13 m315 t9 main: Check whether this triggers (Flubs, the Fool (4) cast Flubs, the Fool): Whenever you play  |
| 2 | Breena, the Demagogue | reminder | condition false (the oracle says it did not trigger) | 1.72 | 1 | 0 / 43 | s17 m1295 t27 declareAttackers: Check whether this triggers (Assassin attacked): Whenever a player attacks one of your opp |
| 3 | Xyris, the Writhing Storm | reminder | unreadable trigger (matched by its words) | 1.40 | 1 | 0 / 35 | s22 m684 t17 draw: Check whether this triggers (Ghyrson Starn, Kelermorph (3) drew): Whenever an opponent dra |
| 4 | Gonti, Night Minister | manual | resolve: not automated | 1.20 | 1 | 0 / 30 | s19 m1122 t24 combatDamage: Its controller looks at the top card of that opponent's library and exiles it face down —  |
| 5 | Captain N'ghathrod | manual | resolve: not automated | 1.16 | 1 | 0 / 29 | s23 m1363 t28 combatDamage: Whenever a Horror you control deals combat damage to a player, that player mills that many |
| 6 | Derevi, Empyrial Tactician | reminder | unreadable trigger (matched by its words) | 1.08 | 1 | 0 / 27 | s20 m610 t15 main: Check whether this triggers (Derevi, Empyrial Tactician entered under Sisay, Weatherlight  |
| 7 | Magda, Brazen Outlaw | reminder | condition false (the oracle says it did not trigger) | 1.04 | 1 | 0 / 26 | s25 m331 t9 main: Check whether this triggers (up to 3 times; Command Tower became tapped): Whenever a Dwarf |
| 8 | Jin Sakai, Ghost of Tsushima | manual | resolve: not automated | 1.00 | 1 | 0 / 25 | s24 m858 t19 declareAttackers: Ghost — It can't be blocked this turn — Whenever a creature you control attacks a player,  |
| 9 | Jin Sakai, Ghost of Tsushima | manual | a static changes this trigger: Cloud, Midgar Mercenary | 0.96 | 1 | 0 / 24 | s24 m851 t19 declareAttackers: Cloud, Midgar Mercenary: "As long as ~ is equipped, if a triggered ability of ~ or an Equi |
| 10 | Magda, Brazen Outlaw | reminder | unreadable trigger (matched by its words) | 0.84 | 1 | 0 / 21 | s25 m257 t7 declareAttackers: Check whether this triggers (up to 3 times; 1/1 Clown Robot became tapped): Whenever a Dwa |
| 11 | Breena, the Demagogue | reminder | unreadable trigger (matched by its words) | 0.68 | 1 | 0 / 17 | s17 m1300 t27 declareAttackers: Check whether this triggers (2/1 And Inkling attacked): Whenever a player attacks one of y |
| 12 | Kinnan, Bonder Prodigy | reminder | condition false (the oracle says it did not trigger) | 0.68 | 1 | 0 / 17 | s13 m632 t15 main: Check whether this triggers (Rejuvenating Springs was tapped for mana): Whenever you tap a |
| 13 | Birgi, God of Storytelling // Harnfel, Horn of Bounty | manual | resolve: not automated | 0.64 | 2 | 0 / 16 | s2 m843 t20 main: Until end of turn, you don't lose this mana as steps and phases end — Whenever you cast a  |
| 14 | Black Market Connections | manual | resolve: not automated | 0.64 | 1 | 16 / 0 | s16 m655 t17 main: Sell Contraband — Create a Treasure token — At the beginning of your first main phase, cho |
| 15 | Treasure Nabber | reminder | condition false (the oracle says it did not trigger) | 0.64 | 1 | 0 / 16 | s21 m1026 t23 main: Check whether this triggers (Myriad Landscape was tapped for mana): Whenever an opponent t |
| 16 | Choco, Seeker of Paradise | manual | resolve: not automated | 0.60 | 1 | 0 / 15 | s18 m1087 t26 declareAttackers: Look at that many cards from the top of your library — Whenever one or more Birds you cont |
| 17 | Gonti, Night Minister | reminder | unreadable trigger (matched by its words) | 0.60 | 1 | 0 / 15 | s19 m1094 t24 main: Check whether this triggers (Kotis, the Fangkeeper (3) cast Gonti, Night Minister): Whenev |
| 18 | Kinnan, Bonder Prodigy | reminder | unreadable trigger (matched by its words) | 0.60 | 1 | 0 / 15 | s13 m627 t15 main: Check whether this triggers (Arcane Signet was tapped for mana): Whenever you tap a nonlan |
| 19 | Meren of Clan Nel Toth | manual | resolve: not automated | 0.56 | 1 | 0 / 14 | s14 m688 t17 end: Choose target creature card in your graveyard — At the beginning of your end step, choose  |
| 20 | Descendants' Path | manual | resolve: not automated | 0.48 | 2 | 0 / 12 | s3 m606 t16 upkeep: cast it without paying its mana cost — At the beginning of your upkeep, reveal the top car |
| 21 | Brainstealer Dragon | manual | resolve: not automated | 0.48 | 1 | 0 / 12 | s23 m1682 t34 end: Exile the top card of each opponent's library — At the beginning of your end step, exile t |
| 22 | Caesar, Legion's Emperor | manual | resolve: not automated | 0.48 | 1 | 12 / 0 | s12 m619 t15 declareAttackers: When you do, choose two — • Create two 1/1 red and white Soldier creature tokens with hast |
| 23 | Kamiz, Obscura Oculus | manual | resolve: not automated | 0.48 | 1 | 0 / 12 | s24 m1125 t23 declareAttackers: It connives — Whenever you attack, target attacking creature can't be blocked this turn. I |
| 24 | Chulane, Teller of Tales | manual | resolve: not automated | 0.40 | 1 | 0 / 10 | s19 m820 t19 main: Whenever you cast a creature spell, draw a card, then you may put a land card from your ha |
| 25 | Ishai, Ojutai Dragonspeaker | manual | a static may change it: Crystalline Crawler | 0.40 | 1 | 0 / 10 | s18 m1134 t27 main: Crystalline Crawler: "~ enters with a +1/+1 counter on it for each color of mana spent to  |
| 26 | Ulalek, Fused Atrocity | manual | resolve: not automated | 0.40 | 1 | 0 / 10 | s8 m1022 t23 main: copy all spells you control, then copy all other activated and triggered abilities you con |
| 27 | Zaxara, the Exemplary | reminder | unreadable trigger (matched by its words) | 0.40 | 1 | 0 / 10 | s21 m594 t15 main: Check whether this triggers (Zaxara, the Exemplary (1) cast Zaxara, the Exemplary): Whenev |
| 28 | Cloud, Ex-SOLDIER | manual | resolve: not automated | 0.36 | 1 | 8 / 1 | s5 m1038 t25 main: When ~ enters, attach up to one target Equipment you control to it. |
| 29 | Faramir, Prince of Ithilien | manual | resolve: not automated | 0.36 | 1 | 9 / 0 | s11 m1291 t26 end: Choose an opponent — At the beginning of your end step, choose an opponent. At the beginni |
| 30 | Urtet, Remnant of Memnarch | manual | a static changes this trigger: Cloud, Midgar Mercenary | 0.36 | 1 | 0 / 9 | s24 m736 t17 beginCombat: Cloud, Midgar Mercenary: "As long as ~ is equipped, if a triggered ability of ~ or an Equi |
| 31 | Aragorn, the Uniter | manual | a static may change it: Everflowing Chalice | 0.32 | 1 | 5 / 3 | s11 m975 t22 main: Everflowing Chalice: "~ enters with a charge counter on it for each time it was kicked." m |
| 32 | Betor, Ancestor's Voice | manual | resolve: not automated | 0.32 | 1 | 0 / 8 | s16 m703 t17 end: Put a number of +1/+1 counters on up to one other target creature you control equal to the |
| 33 | Etali, Primal Storm | manual | resolve: not automated | 0.28 | 3 | 0 / 7 | s3 m1354 t29 declareAttackers: Whenever ~ attacks, exile the top card of each player's library, then you may cast any num |
| 34 | Kuja, Genome Sorcerer // Trance Kuja, Fate Defied | manual | resolve: not automated | 0.28 | 2 | 7 / 0 | s5 m810 t20 end: At the beginning of your end step, create a tapped 0/1 black Wizard creature token with "W |
| 35 | Brainstealer Dragon | reminder | unreadable trigger (matched by its words) | 0.28 | 1 | 0 / 7 | s23 m1651 t34 main: Check whether this triggers (Brainstealer Dragon entered under Captain N'ghathrod (4)'s co |
| 36 | Helga, Skittish Seer | manual | resolve: not automated | 0.28 | 1 | 7 / 0 | s19 m1335 t27 main: Whenever you cast a creature spell with mana value 4 or greater, you draw a card, gain 1 l |
| 37 | Sauron, the Dark Lord | manual | resolve: not automated | 0.28 | 1 | 0 / 7 | s2 m1165 t24 main: Whenever an opponent casts a spell, amass Orcs 1. |
| 38 | Selvala, Heart of the Wilds | manual | resolve: not automated | 0.28 | 1 | 7 / 0 | s21 m1651 t33 main: draw a card if its power is greater than each other creature's power — Whenever another cr |
| 39 | Xyris, the Writhing Storm | reminder | condition false (the oracle says it did not trigger) | 0.28 | 1 | 0 / 7 | s22 m659 t16 combatDamage: Check whether this triggers (Xyris, the Writhing Storm (2) drew): Whenever an opponent dra |
| 40 | Zuko, Firebending Master | reminder | unreadable trigger (matched by its words) | 0.28 | 1 | 0 / 7 | s3 m476 t13 main: Check whether this triggers (Fire Lord Azula (1) cast Zuko, Firebending Master): Whenever  |
| 41 | Akroma's Will | manual | resolve: not automated | 0.24 | 2 | 0 / 6 | s18 m646 t17 main: choose both — Choose one. If you control a commander as you cast ~, you may choose both in |
| 42 | Alexios, Deimos of Kosmos | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s17 m2224 t38 upkeep: That player gains control of ~, untaps it, and puts a +1/+1 counter on it — At the beginni |
| 43 | Clown Car | manual | resolve: not automated | 0.24 | 1 | 6 / 0 | s25 m92 t3 main: Roll X six-sided dice — When ~ enters, roll X six-sided dice. For each odd result, create  |
| 44 | Fire Lord Azula | reminder | unreadable trigger (matched by its words) | 0.24 | 1 | 0 / 6 | s3 m658 t17 main: Check whether this triggers (Fire Lord Azula (1) cast Fire Lord Azula): Whenever you cast  |
| 45 | Hakbal of the Surging Soul | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s9 m494 t13 beginCombat: At the beginning of combat on your turn, each Merfolk creature you control explores. |
| 46 | Industrial Advancement | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s23 m1091 t23 end: look at the top X cards of your library — At the beginning of your end step, you may sacri |
| 47 | Kefka, Court Mage // Kefka, Ruler of Ruin | manual | resolve: not automated | 0.24 | 1 | 6 / 0 | s5 m597 t16 main: you draw a card for each card type among cards discarded this way — Whenever ~ enters or a |
| 48 | Mesmeric Orb | reminder | unreadable trigger (matched by its words) | 0.24 | 1 | 0 / 6 | s10 m1148 t29 upkeep: Check whether this triggers (up to 3 times; Yavimaya Coast became untapped): Whenever a pe |
| 49 | Rootcast Apprenticeship | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s8 m966 t22 main: Choose three — Choose three. You may choose the same mode more than once. • Put two +1/+1  |
| 50 | The Thirteenth Doctor | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s19 m480 t12 end: At the beginning of your end step, untap each creature you control with a counter on it. |

## Top 50 cards (all kinds, per game)

| # | Card | Per game | Manual | Reminder | Refusal |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | Breena, the Demagogue | 2.40 | 0 | 60 | 0 |
| 2 | Jin Sakai, Ghost of Tsushima | 1.96 | 49 | 0 | 0 |
| 3 | Flubs, the Fool | 1.92 | 0 | 48 | 0 |
| 4 | Magda, Brazen Outlaw | 1.88 | 0 | 47 | 0 |
| 5 | Xyris, the Writhing Storm | 1.84 | 4 | 42 | 0 |
| 6 | Gonti, Night Minister | 1.80 | 30 | 15 | 0 |
| 7 | Kinnan, Bonder Prodigy | 1.28 | 0 | 32 | 0 |
| 8 | Captain N'ghathrod | 1.16 | 29 | 0 | 0 |
| 9 | Derevi, Empyrial Tactician | 1.16 | 0 | 29 | 0 |
| 10 | Brainstealer Dragon | 0.76 | 12 | 7 | 0 |
| 11 | Birgi, God of Storytelling // Harnfel, Horn of Bounty | 0.64 | 16 | 0 | 0 |
| 12 | Black Market Connections | 0.64 | 16 | 0 | 0 |
| 13 | Kamiz, Obscura Oculus | 0.64 | 16 | 0 | 0 |
| 14 | Treasure Nabber | 0.64 | 0 | 16 | 0 |
| 15 | Choco, Seeker of Paradise | 0.60 | 15 | 0 | 0 |
| 16 | Meren of Clan Nel Toth | 0.56 | 14 | 0 | 0 |
| 17 | Caesar, Legion's Emperor | 0.48 | 12 | 0 | 0 |
| 18 | Descendants' Path | 0.48 | 12 | 0 | 0 |
| 19 | Chulane, Teller of Tales | 0.40 | 10 | 0 | 0 |
| 20 | Ishai, Ojutai Dragonspeaker | 0.40 | 10 | 0 | 0 |
| 21 | Ulalek, Fused Atrocity | 0.40 | 10 | 0 | 0 |
| 22 | Zaxara, the Exemplary | 0.40 | 0 | 10 | 0 |
| 23 | Cloud, Ex-SOLDIER | 0.36 | 9 | 0 | 0 |
| 24 | Faramir, Prince of Ithilien | 0.36 | 9 | 0 | 0 |
| 25 | Urtet, Remnant of Memnarch | 0.36 | 9 | 0 | 0 |
| 26 | Aragorn, the Uniter | 0.32 | 8 | 0 | 0 |
| 27 | Betor, Ancestor's Voice | 0.32 | 8 | 0 | 0 |
| 28 | Etali, Primal Storm | 0.28 | 7 | 0 | 0 |
| 29 | Helga, Skittish Seer | 0.28 | 7 | 0 | 0 |
| 30 | Kuja, Genome Sorcerer // Trance Kuja, Fate Defied | 0.28 | 7 | 0 | 0 |
| 31 | Sauron, the Dark Lord | 0.28 | 7 | 0 | 0 |
| 32 | Selvala, Heart of the Wilds | 0.28 | 7 | 0 | 0 |
| 33 | Zuko, Firebending Master | 0.28 | 0 | 7 | 0 |
| 34 | Akroma's Will | 0.24 | 6 | 0 | 0 |
| 35 | Alexios, Deimos of Kosmos | 0.24 | 6 | 0 | 0 |
| 36 | Clown Car | 0.24 | 6 | 0 | 0 |
| 37 | Fire Lord Azula | 0.24 | 0 | 6 | 0 |
| 38 | Hakbal of the Surging Soul | 0.24 | 6 | 0 | 0 |
| 39 | Industrial Advancement | 0.24 | 6 | 0 | 0 |
| 40 | Kefka, Court Mage // Kefka, Ruler of Ruin | 0.24 | 6 | 0 | 0 |
| 41 | Mangara, the Diplomat | 0.24 | 0 | 6 | 0 |
| 42 | Mesmeric Orb | 0.24 | 0 | 6 | 0 |
| 43 | Pantlaza, Sun-Favored | 0.24 | 6 | 0 | 0 |
| 44 | Rootcast Apprenticeship | 0.24 | 6 | 0 | 0 |
| 45 | The Thirteenth Doctor | 0.24 | 6 | 0 | 0 |
| 46 | Aragorn and Arwen, Wed | 0.20 | 5 | 0 | 0 |
| 47 | Auntie Ool, Cursewretch | 0.20 | 5 | 0 | 0 |
| 48 | Court of Cunning | 0.20 | 5 | 0 | 0 |
| 49 | Kilo, Apogee Mind | 0.20 | 5 | 0 | 0 |
| 50 | Maester Seymour | 0.20 | 5 | 0 | 0 |

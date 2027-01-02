# Deck sweep ledger

2027-01-02: 25 games (seeds 1..25), bots "basic" in every seat, turn cap 40, 54 s.
Decks: Y'shtola, Night's Blessed, Edgar Markov, The Ur-Dragon, Atraxa, Praetors' Voice, Vivi Ornitier, Krenko, Mob Boss, Teval, the Balanced Scale, Sauron, the Dark Lord, Fire Lord Azula, Kaalia of the Vast, Giada, Font of Hope, Pantlaza, Sun-Favored, Ms. Bumbleflower, Toph, the First Metalbender, Hearthhull, the Worldseed, Lathril, Blade of the Elves, Cloud, Ex-SOLDIER, The Wise Mothman, Jodah, the Unifier, Kefka, Court Mage // Kefka, Ruler of Ruin, Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel, Nekusar, the Mindrazer, Kenrith, the Returned King, Isshin, Two Heavens as One, Yuriko, the Tiger's Shadow, Hashaton, Scarab's Fist, Ashling, the Limitless, Baylen, the Haymaker, Valgavoth, Harrower of Souls, Miirym, Sentinel Wyrm, Chatterfang, Squirrel General, Ulalek, Fused Atrocity, Bello, Bard of the Brambles, Esika, God of the Tree // The Prismatic Bridge, Rin and Seri, Inseparable, Hakbal of the Surging Soul, Muldrotha, the Gravetide, Maralen, Fae Ascendant, Glarb, Calamity's Augur, Kuja, Genome Sorcerer // Trance Kuja, Fate Defied, Animar, Soul of Elements, Tidus, Yuna's Guardian, Ureni of the Unwritten, Aragorn, the Uniter, Oloro, Ageless Ascetic, Caesar, Legion's Emperor, Kinnan, Bonder Prodigy, Mr. House, President and CEO, Ygra, Eater of All, Wilhelt, the Rotcleaver, Arcades, the Strategist, Meren of Clan Nel Toth, Breya, Etherium Shaper, Flubs, the Fool, Avatar Aang // Aang, Master of Elements, Terra, Herald of Hope, The Wandering Minstrel, The Necrobloom, Zurgo Stormrender, Felothar the Steadfast, Betor, Ancestor's Voice, Korvold, Fae-Cursed King, Atla Palani, Nest Tender, Teysa Karlov, Auntie Ool, Cursewretch, Zhulodok, Void Gorger, Queen Marchesa, Tom Bombadil, Choco, Seeker of Paradise, Kilo, Apogee Mind, Gishath, Sun's Avatar, Urza, Lord High Artificer, Helga, Skittish Seer, Kotis, the Fangkeeper, Terra, Magical Adept // Esper Terra, K'rrik, Son of Yawgmoth, Shorikai, Genesis Engine, Sisay, Weatherlight Captain, Jace, Multiverse Architect, Zaxara, the Exemplary, Arabella, Abandoned Doll, Norman Osborn // Green Goblin, The First Sliver, Go-Shintai of Life's Origin, Hope Estheim, Ragost, Deft Gastronaut, Witherbloom, the Balancer, Xyris, the Writhing Storm, Ghyrson Starn, Kelermorph, Eriette of the Charmed Apple, High Perfect Morcant, Henzie "Toolbox" Torre, Captain N'ghathrod, Jin Sakai, Ghost of Tsushima, Urtet, Remnant of Memnarch, Omnath, Locus of Creation, Voja, Jaws of the Conclave, Magda, Brazen Outlaw, Alela, Cunning Conqueror, Obeka, Splitter of Seconds.

| Per game | Count |
| --- | ---: |
| moves | 1896.64 |
| turns | 38.12 |
| manual windows | 33.28 |
| reminder windows ("check whether this triggers") | 12.92 |
| windows a bot carried out by hand / closed with nothing done | 8.72 / 37.48 |
| refusals of a bot's intent | 0.80 |
| runtime errors | 0.00 |
| triggers: automatic / reminders | 57.44 / 13.40 |
| triggers with a firm oracle verdict | 42.84 |
| reminders for a trigger whose condition is false | 2.00 |

Ends: turn cap 10, won 15.

## Invariant violations

| Kind | Card | Times | Smallest seed | Move | Turn, step | Detail |
| --- | --- | ---: | ---: | ---: | --- | --- |
| sba-not-fixpoint |  | 2 | 10 | 1872 | 39, combatDamage | destroy (CR 704.5g) |
| control-changed | Morophon, the Boundless | 1 | 1 | 853 | 19, main | Morophon, the Boundless (id 2104) went from seat 2 to seat 1 |

Replay one: pnpm --filter @edh-lab/core audit:decks -- --edhrec /home/runner/work/edh-lab/edh-lab/.data-branch/edhrec.json.gz --top 100 --cards /home/runner/work/edh-lab/edh-lab/.data-branch/cards.v2.json.gz --seed <seed> --games 1

## Top 50 by card and reason (per game)

| # | Card | Kind | Reason | Per game | Games | Bot did it / undone | Example |
| ---: | --- | --- | --- | ---: | ---: | --- | --- |
| 1 | Trespasser's Curse | reminder | unreadable trigger (matched by its words) | 2.88 | 1 | 0 / 72 | s23 m212 t6 main: Check whether this triggers (Trespasser's Curse entered under Eriette of the Charmed Apple |
| 2 | Mindcrank | manual | resolve: not automated | 1.80 | 2 | 0 / 45 | s5 m504 t12 combatDamage: Whenever an opponent loses life, that player mills that many cards. |
| 3 | Choco, Seeker of Paradise | manual | resolve: not automated | 1.68 | 1 | 0 / 42 | s18 m673 t17 declareAttackers: Look at that many cards from the top of your library — Whenever one or more Birds you cont |
| 4 | Flubs, the Fool | reminder | unreadable trigger (matched by its words) | 1.64 | 1 | 0 / 41 | s14 m315 t9 main: Check whether this triggers (Flubs, the Fool (2) cast Flubs, the Fool): Whenever you play  |
| 5 | Orcish Bowmasters | reminder | unreadable trigger (matched by its words) | 1.40 | 2 | 0 / 35 | s5 m290 t8 main: Check whether this triggers (Orcish Bowmasters entered under Kefka, Court Mage // Kefka, R |
| 6 | Celebr-8000 | manual | resolve: not automated | 1.20 | 1 | 0 / 30 | s12 m715 t17 beginCombat: Roll two six-sided dice — At the beginning of combat on your turn, roll two six-sided dice |
| 7 | High Perfect Morcant | manual | resolve: not automated | 1.04 | 2 | 0 / 26 | s10 m1335 t29 main: Whenever ~ or another Elf you control enters, each opponent blights 1. |
| 8 | Braids, Arisen Nightmare | manual | resolve: not automated | 0.96 | 2 | 24 / 0 | s14 m1707 t31 end: each opponent may sacrifice a permanent of their choice that shares a card type with it —  |
| 9 | Mangara, the Diplomat | reminder | condition false (the oracle says it did not trigger) | 0.96 | 1 | 0 / 24 | s22 m957 t20 declareAttackers: Check whether this triggers (Beast attacked): Whenever an opponent attacks with creatures, |
| 10 | Killian, Decisive Mentor | reminder | unreadable trigger (matched by its words) | 0.88 | 1 | 0 / 22 | s23 m1740 t31 declareAttackers: Check whether this triggers (Ashiok's Reaper attacked): Whenever one or more creatures tha |
| 11 | Meren of Clan Nel Toth | manual | resolve: not automated | 0.80 | 2 | 0 / 20 | s2 m1050 t22 end: Choose target creature card in your graveyard — At the beginning of your end step, choose  |
| 12 | Silent Hallcreeper | manual | resolve: not automated | 0.72 | 1 | 0 / 18 | s24 m538 t13 combatDamage: Choose one that hasn't been chosen — • Put two +1/+1 counters on ~ — Whenever ~ deals comb |
| 13 | Jin Sakai, Ghost of Tsushima | manual | resolve: not automated | 0.64 | 1 | 0 / 16 | s24 m711 t17 declareAttackers: Standoff — It gains double strike until end of turn — Whenever a creature you control atta |
| 14 | Ophiomancer | manual | resolve: not automated | 0.60 | 1 | 15 / 0 | s6 m665 t17 upkeep: Windcrag Siege: "As ~ enters, choose Mardu or Jeskai. • Mardu — If a creature attacking ca |
| 15 | Tyvar the Bellicose | manual | resolve: not automated | 0.56 | 1 | 0 / 14 | s23 m2112 t38 declareAttackers: Whenever one or more Elves you control attack, they gain deathtouch until end of turn. |
| 16 | Valgavoth, Harrower of Souls | reminder | unreadable trigger (matched by its words) | 0.56 | 1 | 0 / 14 | s8 m886 t20 combatDamage: Check whether this triggers (Miirym, Sentinel Wyrm (2) lost life): Whenever an opponent lo |
| 17 | Font of Mythos | manual | resolve: not automated | 0.52 | 1 | 0 / 13 | s22 m1128 t23 draw: At the beginning of each player's draw step, that player draws two additional cards. |
| 18 | Kutzil, Malamet Exemplar | reminder | unreadable trigger (matched by its words) | 0.52 | 1 | 0 / 13 | s4 m1492 t26 combatDamage: Check whether this triggers (Loran of the Third Path dealt combat damage): Whenever one or |
| 19 | Authority of the Consuls | manual | a static may change it: Leyline of Hope, Angel of Vitality | 0.48 | 1 | 12 / 0 | s22 m655 t15 main: Leyline of Hope: "If you would gain life, you gain that much life plus 1 instead."; Angel  |
| 20 | Caesar, Legion's Emperor | manual | resolve: not automated | 0.48 | 1 | 12 / 0 | s12 m840 t19 declareAttackers: When you do, choose two — • Create two 1/1 red and white Soldier creature tokens with hast |
| 21 | Nelly Borca, Impulsive Accuser | reminder | unreadable trigger (matched by its words) | 0.48 | 1 | 0 / 12 | s17 m1244 t28 combatDamage: Check whether this triggers (Auntie Ool, Cursewretch dealt combat damage): Whenever one or |
| 22 | Orcish Bowmasters | reminder | condition false (the oracle says it did not trigger) | 0.44 | 2 | 0 / 11 | s5 m472 t12 draw: Check whether this triggers (Kefka, Court Mage // Kefka, Ruler of Ruin (4) drew): When ~ e |
| 23 | Kuja, Genome Sorcerer // Trance Kuja, Fate Defied | manual | resolve: not automated | 0.36 | 2 | 9 / 0 | s5 m1515 t28 end: At the beginning of your end step, create a tapped 0/1 black Wizard creature token with "W |
| 24 | Black Market Connections | manual | resolve: not automated | 0.36 | 1 | 9 / 0 | s16 m1122 t26 main: Sell Contraband — Create a Treasure token — At the beginning of your first main phase, cho |
| 25 | Jodah, the Unifier | manual | resolve: not automated | 0.36 | 1 | 0 / 9 | s5 m1676 t31 main: Exile cards from the top of your library until you exile a legendary nonland card with les |
| 26 | Monument to Endurance | manual | resolve: not automated | 0.36 | 1 | 4 / 5 | s5 m2164 t38 main: Choose one that hasn't been chosen this turn — • Draw a card — Whenever you discard a card |
| 27 | Rosie Cotton of South Lane | reminder | no engine event for this trigger | 0.36 | 1 | 0 / 9 | s7 m737 t18 main: Check whether this triggers (Food entered under Baylen, the Haymaker (4)'s control): Whene |
| 28 | Sauron, the Dark Lord | manual | resolve: not automated | 0.36 | 1 | 0 / 9 | s2 m1124 t24 main: Whenever an opponent casts a spell, amass Orcs 1. |
| 29 | The Thirteenth Doctor | manual | resolve: not automated | 0.36 | 1 | 0 / 9 | s19 m418 t11 end: At the beginning of your end step, untap each creature you control with a counter on it. |
| 30 | Xyris, the Writhing Storm | reminder | unreadable trigger (matched by its words) | 0.36 | 1 | 0 / 9 | s22 m1458 t27 draw: Check whether this triggers (Hope Estheim (1) drew): Whenever an opponent draws a card exc |
| 31 | Cosmos Elixir | manual | resolve: not automated | 0.32 | 1 | 8 / 0 | s12 m1281 t26 end: Draw a card if your life total is greater than your starting life total — At the beginning |
| 32 | Fallen Shinobi | manual | resolve: not automated | 0.32 | 1 | 0 / 8 | s24 m1202 t25 combatDamage: That player exiles the top two cards of their library — Whenever ~ deals combat damage to  |
| 33 | Ichormoon Gauntlet | manual | resolve: not automated | 0.32 | 1 | 0 / 8 | s20 m1121 t25 main: Choose a counter on target permanent — Whenever you cast a noncreature spell, choose a cou |
| 34 | Kinnan, Bonder Prodigy | reminder | condition false (the oracle says it did not trigger) | 0.32 | 1 | 0 / 8 | s12 m446 t12 main: Check whether this triggers (Mana Confluence was tapped for mana): Whenever you tap a nonl |
| 35 | Six-Sided Die | manual | resolve: not automated | 0.32 | 1 | 3 / 5 | s12 m1696 t33 main: Choose target creature — Choose target creature. Roll a six-sided die. 1 — It has base tou |
| 36 | Twins of Discord | manual | resolve: not automated | 0.32 | 1 | 0 / 8 | s8 m1498 t30 declareAttackers: Choose odd or even — Whenever you attack, choose odd or even. Creatures with mana value of |
| 37 | Urza, Lord High Artificer | manual | resolve: not automated | 0.32 | 1 | 8 / 0 | s18 m1030 t24 main: When ~ enters, create a 0/0 colorless Construct artifact creature token with "This token g |
| 38 | Zuko, Firebending Master | reminder | unreadable trigger (matched by its words) | 0.32 | 1 | 0 / 8 | s3 m870 t21 main: Check whether this triggers (Fire Lord Azula (1) cast Zuko, Firebending Master): Whenever  |
| 39 | (none) | refusal | manual: table | 0.28 | 1 | 0 / 0 | s5 m2170 t38 main: The table refused that: bad-action. |
| 40 | Descendants' Path | manual | resolve: not automated | 0.28 | 1 | 0 / 7 | s3 m599 t16 upkeep: cast it without paying its mana cost — At the beginning of your upkeep, reveal the top car |
| 41 | Fire Lord Azula | reminder | unreadable trigger (matched by its words) | 0.28 | 1 | 0 / 7 | s3 m1101 t25 main: Check whether this triggers (Fire Lord Azula (1) cast Fire Lord Azula): Whenever you cast  |
| 42 | Hakbal of the Surging Soul | manual | resolve: not automated | 0.28 | 1 | 0 / 7 | s9 m473 t13 beginCombat: At the beginning of combat on your turn, each Merfolk creature you control explores. |
| 43 | Hanweir Garrison | manual | resolve: not automated | 0.28 | 1 | 7 / 0 | s6 m1204 t27 declareAttackers: Windcrag Siege: "As ~ enters, choose Mardu or Jeskai. • Mardu — If a creature attacking ca |
| 44 | Tidus, Yuna's Guardian | reminder | unreadable trigger (matched by its words) | 0.28 | 1 | 0 / 7 | s11 m898 t20 combatDamage: Check whether this triggers (Frog Lizard dealt combat damage): Whenever one or more creatu |
| 45 | Ulalek, Fused Atrocity | manual | resolve: not automated | 0.28 | 1 | 0 / 7 | s8 m1364 t27 main: copy all spells you control, then copy all other activated and triggered abilities you con |
| 46 | Chaos Warp | manual | resolve: not automated | 0.24 | 3 | 0 / 6 | s16 m1223 t28 main: The owner of target permanent shuffles it into their library, then reveals the top card of |
| 47 | Akroma's Will | manual | resolve: not automated | 0.24 | 2 | 0 / 6 | s3 m1244 t27 main: choose both — Choose one. If you control a commander as you cast ~, you may choose both in |
| 48 | Flux Channeler | manual | a static may change it: Vampire Socialite, Everflowing Chalice | 0.24 | 1 | 0 / 6 | s1 m1717 t33 main: Vampire Socialite: "As long as an opponent lost life this turn, each other Vampire you con |
| 49 | Gishath, Sun's Avatar | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s18 m1707 t34 combatDamage: Reveal that many cards from the top of your library — Whenever ~ deals combat damage to a  |
| 50 | Nelly Borca, Impulsive Accuser | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s17 m1332 t30 declareAttackers: Suspect target creature — Whenever ~ attacks, suspect target creature. Then goad all suspe |

## Top 50 cards (all kinds, per game)

| # | Card | Per game | Manual | Reminder | Refusal |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | Trespasser's Curse | 2.88 | 0 | 72 | 0 |
| 2 | Orcish Bowmasters | 1.84 | 0 | 46 | 0 |
| 3 | Mindcrank | 1.80 | 45 | 0 | 0 |
| 4 | Choco, Seeker of Paradise | 1.68 | 42 | 0 | 0 |
| 5 | Flubs, the Fool | 1.64 | 0 | 41 | 0 |
| 6 | Celebr-8000 | 1.20 | 30 | 0 | 0 |
| 7 | Mangara, the Diplomat | 1.16 | 0 | 29 | 0 |
| 8 | High Perfect Morcant | 1.04 | 26 | 0 | 0 |
| 9 | Braids, Arisen Nightmare | 0.96 | 24 | 0 | 0 |
| 10 | Killian, Decisive Mentor | 0.88 | 0 | 22 | 0 |
| 11 | Meren of Clan Nel Toth | 0.80 | 20 | 0 | 0 |
| 12 | Nelly Borca, Impulsive Accuser | 0.72 | 6 | 12 | 0 |
| 13 | Silent Hallcreeper | 0.72 | 18 | 0 | 0 |
| 14 | Authority of the Consuls | 0.68 | 17 | 0 | 0 |
| 15 | Jin Sakai, Ghost of Tsushima | 0.64 | 16 | 0 | 0 |
| 16 | Ophiomancer | 0.60 | 15 | 0 | 0 |
| 17 | Tidus, Yuna's Guardian | 0.56 | 4 | 10 | 0 |
| 18 | Tyvar the Bellicose | 0.56 | 14 | 0 | 0 |
| 19 | Valgavoth, Harrower of Souls | 0.56 | 0 | 14 | 0 |
| 20 | Font of Mythos | 0.52 | 13 | 0 | 0 |
| 21 | Kuja, Genome Sorcerer // Trance Kuja, Fate Defied | 0.52 | 13 | 0 | 0 |
| 22 | Kutzil, Malamet Exemplar | 0.52 | 0 | 13 | 0 |
| 23 | Xyris, the Writhing Storm | 0.52 | 2 | 11 | 0 |
| 24 | Caesar, Legion's Emperor | 0.48 | 12 | 0 | 0 |
| 25 | Springheart Nantuko | 0.40 | 10 | 0 | 0 |
| 26 | (none) | 0.36 | 0 | 0 | 9 |
| 27 | Black Market Connections | 0.36 | 9 | 0 | 0 |
| 28 | Jodah, the Unifier | 0.36 | 9 | 0 | 0 |
| 29 | Monument to Endurance | 0.36 | 9 | 0 | 0 |
| 30 | Rosie Cotton of South Lane | 0.36 | 0 | 9 | 0 |
| 31 | Sauron, the Dark Lord | 0.36 | 9 | 0 | 0 |
| 32 | The Thirteenth Doctor | 0.36 | 9 | 0 | 0 |
| 33 | Cosmos Elixir | 0.32 | 8 | 0 | 0 |
| 34 | Fallen Shinobi | 0.32 | 8 | 0 | 0 |
| 35 | Ichormoon Gauntlet | 0.32 | 8 | 0 | 0 |
| 36 | Kinnan, Bonder Prodigy | 0.32 | 0 | 8 | 0 |
| 37 | Six-Sided Die | 0.32 | 8 | 0 | 0 |
| 38 | Twins of Discord | 0.32 | 8 | 0 | 0 |
| 39 | Urza, Lord High Artificer | 0.32 | 8 | 0 | 0 |
| 40 | Zuko, Firebending Master | 0.32 | 0 | 8 | 0 |
| 41 | Descendants' Path | 0.28 | 7 | 0 | 0 |
| 42 | Fire Lord Azula | 0.28 | 0 | 7 | 0 |
| 43 | Hakbal of the Surging Soul | 0.28 | 7 | 0 | 0 |
| 44 | Hanweir Garrison | 0.28 | 7 | 0 | 0 |
| 45 | Ulalek, Fused Atrocity | 0.28 | 7 | 0 | 0 |
| 46 | Akroma's Will | 0.24 | 6 | 0 | 0 |
| 47 | Chaos Warp | 0.24 | 6 | 0 | 0 |
| 48 | Edgar Markov | 0.24 | 6 | 0 | 0 |
| 49 | Flux Channeler | 0.24 | 6 | 0 | 0 |
| 50 | Gishath, Sun's Avatar | 0.24 | 6 | 0 | 0 |

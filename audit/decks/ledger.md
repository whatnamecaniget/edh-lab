# Deck sweep ledger

2026-12-26: 25 games (seeds 1..25), bots "basic" in every seat, turn cap 40, 50 s.
Decks: Y'shtola, Night's Blessed, Edgar Markov, The Ur-Dragon, Atraxa, Praetors' Voice, Vivi Ornitier, Krenko, Mob Boss, Teval, the Balanced Scale, Sauron, the Dark Lord, Kaalia of the Vast, Fire Lord Azula, Giada, Font of Hope, Pantlaza, Sun-Favored, Ms. Bumbleflower, Toph, the First Metalbender, Lathril, Blade of the Elves, Hearthhull, the Worldseed, Cloud, Ex-SOLDIER, The Wise Mothman, Jodah, the Unifier, Kefka, Court Mage // Kefka, Ruler of Ruin, Sephiroth, Fabled SOLDIER // Sephiroth, One-Winged Angel, Nekusar, the Mindrazer, Kenrith, the Returned King, Isshin, Two Heavens as One, Yuriko, the Tiger's Shadow, Hashaton, Scarab's Fist, Ashling, the Limitless, Baylen, the Haymaker, Valgavoth, Harrower of Souls, Miirym, Sentinel Wyrm, Chatterfang, Squirrel General, Ulalek, Fused Atrocity, Bello, Bard of the Brambles, Esika, God of the Tree // The Prismatic Bridge, Rin and Seri, Inseparable, Hakbal of the Surging Soul, Muldrotha, the Gravetide, Glarb, Calamity's Augur, Maralen, Fae Ascendant, Kuja, Genome Sorcerer // Trance Kuja, Fate Defied, Animar, Soul of Elements, Tidus, Yuna's Guardian, Ureni of the Unwritten, Aragorn, the Uniter, Mr. House, President and CEO, Oloro, Ageless Ascetic, Caesar, Legion's Emperor, Ygra, Eater of All, Kinnan, Bonder Prodigy, Arcades, the Strategist, Wilhelt, the Rotcleaver, Flubs, the Fool, Breya, Etherium Shaper, Meren of Clan Nel Toth, The Necrobloom, Avatar Aang // Aang, Master of Elements, Terra, Herald of Hope, The Wandering Minstrel, Zurgo Stormrender, Felothar the Steadfast, Korvold, Fae-Cursed King, Betor, Ancestor's Voice, Atla Palani, Nest Tender, Teysa Karlov, Zhulodok, Void Gorger, Auntie Ool, Cursewretch, Tom Bombadil, Queen Marchesa, Choco, Seeker of Paradise, Gishath, Sun's Avatar, Urza, Lord High Artificer, Kilo, Apogee Mind, Helga, Skittish Seer, Shorikai, Genesis Engine, Kotis, the Fangkeeper, Terra, Magical Adept // Esper Terra, K'rrik, Son of Yawgmoth, Sisay, Weatherlight Captain, Arabella, Abandoned Doll, Zaxara, the Exemplary, Go-Shintai of Life's Origin, The First Sliver, Norman Osborn // Green Goblin, Ragost, Deft Gastronaut, Hope Estheim, Xyris, the Writhing Storm, Witherbloom, the Balancer, Jace, Multiverse Architect, Ghyrson Starn, Kelermorph, Eriette of the Charmed Apple, High Perfect Morcant, Henzie "Toolbox" Torre, Captain N'ghathrod, Urtet, Remnant of Memnarch, Jin Sakai, Ghost of Tsushima, Omnath, Locus of Creation, Voja, Jaws of the Conclave, Obeka, Splitter of Seconds, Magda, Brazen Outlaw, Alela, Cunning Conqueror.

| Per game | Count |
| --- | ---: |
| moves | 1841.24 |
| turns | 35.80 |
| manual windows | 31.16 |
| reminder windows ("check whether this triggers") | 17.52 |
| windows a bot carried out by hand / closed with nothing done | 4.68 / 44.00 |
| refusals of a bot's intent | 0.60 |
| runtime errors | 0.00 |
| triggers: automatic / reminders | 62.32 / 17.56 |
| triggers with a firm oracle verdict | 51.32 |
| reminders for a trigger whose condition is false | 3.52 |

Ends: won 15, turn cap 10.

## Invariant violations

None.

## Top 50 by card and reason (per game)

| # | Card | Kind | Reason | Per game | Games | Bot did it / undone | Example |
| ---: | --- | --- | --- | ---: | ---: | --- | --- |
| 1 | Trespasser's Curse | reminder | unreadable trigger (matched by its words) | 2.56 | 1 | 0 / 64 | s23 m212 t6 main: Check whether this triggers (Trespasser's Curse entered under Eriette of the Charmed Apple |
| 2 | Choco, Seeker of Paradise | manual | resolve: not automated | 2.28 | 1 | 0 / 57 | s18 m837 t21 declareAttackers: Look at that many cards from the top of your library — Whenever one or more Birds you cont |
| 3 | Xyris, the Writhing Storm | reminder | unreadable trigger (matched by its words) | 2.28 | 1 | 0 / 57 | s22 m701 t17 draw: Check whether this triggers (Witherbloom, the Balancer (3) drew): Whenever an opponent dra |
| 4 | Flubs, the Fool | reminder | unreadable trigger (matched by its words) | 2.04 | 1 | 0 / 51 | s13 m327 t9 main: Check whether this triggers (Flubs, the Fool (4) cast Flubs, the Fool): Whenever you play  |
| 5 | Gonti, Night Minister | manual | resolve: not automated | 1.84 | 1 | 0 / 46 | s19 m1444 t28 combatDamage: Its controller looks at the top card of that opponent's library and exiles it face down —  |
| 6 | Magda, Brazen Outlaw | reminder | condition false (the oracle says it did not trigger) | 1.64 | 1 | 0 / 41 | s25 m480 t13 main: Check whether this triggers (up to 4 times; Command Tower became tapped): Whenever a Dwarf |
| 7 | Kutzil, Malamet Exemplar | reminder | unreadable trigger (matched by its words) | 1.44 | 1 | 0 / 36 | s16 m1242 t27 combatDamage: Check whether this triggers (Archangel of Thune dealt combat damage): Whenever one or more |
| 8 | Mindcrank | manual | resolve: not automated | 1.36 | 1 | 0 / 34 | s24 m1105 t24 combatDamage: Whenever an opponent loses life, that player mills that many cards. |
| 9 | Gonti, Night Minister | reminder | unreadable trigger (matched by its words) | 1.24 | 1 | 0 / 31 | s19 m1193 t24 main: Check whether this triggers (Kotis, the Fangkeeper (3) cast Gonti, Night Minister): Whenev |
| 10 | Mangara, the Diplomat | reminder | condition false (the oracle says it did not trigger) | 1.20 | 1 | 0 / 30 | s22 m988 t21 declareAttackers: Check whether this triggers (Faerie Rogue attacked): Whenever an opponent attacks with cre |
| 11 | Shared Animosity | manual | resolve: not automated | 1.12 | 1 | 0 / 28 | s1 m895 t19 declareAttackers: Whenever a creature you control attacks, it gets +1/+0 until end of turn for each other at |
| 12 | Shadow of the Goblin | reminder | unreadable trigger (matched by its words) | 0.88 | 1 | 0 / 22 | s21 m1166 t25 main: Check whether this triggers (Norman Osborn // Green Goblin (3) cast Shadow of the Goblin): |
| 13 | Jace, Multiverse Architect | reminder | unreadable trigger (matched by its words) | 0.76 | 1 | 0 / 19 | s22 m564 t14 beginCombat: Check whether this triggers (Jace, Multiverse Architect (4)'s beginning of combat): At the |
| 14 | Jin Sakai, Ghost of Tsushima | manual | resolve: not automated | 0.76 | 1 | 0 / 19 | s24 m709 t18 declareAttackers: Ghost — It can't be blocked this turn — Whenever a creature you control attacks a player,  |
| 15 | Magda, Brazen Outlaw | reminder | unreadable trigger (matched by its words) | 0.76 | 1 | 0 / 19 | s25 m645 t16 main: Check whether this triggers (up to 3 times; Cavern of Souls became tapped): Whenever a Dwa |
| 16 | Tireless Provisioner | manual | resolve: not automated | 0.72 | 3 | 0 / 18 | s4 m418 t11 declareAttackers: Whenever a land you control enters, create a Food token or a Treasure token. |
| 17 | Meren of Clan Nel Toth | manual | resolve: not automated | 0.64 | 1 | 0 / 16 | s14 m714 t17 end: Choose target creature card in your graveyard — At the beginning of your end step, choose  |
| 18 | Ratchet, Field Medic // Ratchet, Rescue Racer | manual | resolve: not automated | 0.60 | 1 | 0 / 15 | s21 m1311 t27 main: convert ~ — Whenever you gain life, you may convert ~. When you do, return target artifact |
| 19 | Ratchet, Field Medic // Ratchet, Rescue Racer | manual | resolve: part not automated (a reflexive triggered ability ("when you do")) | 0.60 | 1 | 0 / 15 | s21 m1312 t27 main: Do by hand: a reflexive triggered ability ("when you do") — Whenever you gain life, you ma |
| 20 | High Perfect Morcant | manual | resolve: not automated | 0.52 | 1 | 0 / 13 | s23 m693 t15 main: Whenever ~ or another Elf you control enters, each opponent blights 1. |
| 21 | Incremental Blight | refusal | castSpell: target | 0.48 | 1 | 0 / 0 | s17 m678 t17 main: That isn't a legal target: must be another target. |
| 22 | Xyris, the Writhing Storm | reminder | condition false (the oracle says it did not trigger) | 0.48 | 1 | 0 / 12 | s22 m885 t20 draw: Check whether this triggers (Xyris, the Writhing Storm (2) drew): Whenever an opponent dra |
| 23 | Angelic Accord | manual | a static may change it: Giada, Font of Hope | 0.44 | 1 | 11 / 0 | s3 m587 t15 end: Giada, Font of Hope: "Each other Angel you control enters with an additional +1/+1 counter |
| 24 | Rakish Heir | manual | a static may change it: Everflowing Chalice | 0.40 | 1 | 0 / 10 | s1 m1124 t22 combatDamage: Everflowing Chalice: "~ enters with a charge counter on it for each time it was kicked." m |
| 25 | Archfiend of Ifnir | reminder | unreadable trigger (matched by its words) | 0.36 | 1 | 0 / 9 | s21 m1521 t29 declareAttackers: Check whether this triggers (Norman Osborn // Green Goblin (3) discarded): Whenever you cy |
| 26 | Descendants' Path | manual | resolve: not automated | 0.32 | 2 | 0 / 8 | s3 m599 t16 upkeep: cast it without paying its mana cost — At the beginning of your upkeep, reveal the top car |
| 27 | Kuja, Genome Sorcerer // Trance Kuja, Fate Defied | manual | resolve: not automated | 0.32 | 2 | 8 / 0 | s5 m1362 t32 end: At the beginning of your end step, create a tapped 0/1 black Wizard creature token with "W |
| 28 | Betor, Ancestor's Voice | manual | resolve: not automated | 0.32 | 1 | 0 / 8 | s16 m843 t19 end: Put a number of +1/+1 counters on up to one other target creature you control equal to the |
| 29 | Kinnan, Bonder Prodigy | reminder | condition false (the oracle says it did not trigger) | 0.32 | 1 | 0 / 8 | s13 m773 t18 main: Check whether this triggers (Mistrise Village was tapped for mana): Whenever you tap a non |
| 30 | Syr Konrad, the Grim | reminder | unreadable trigger (matched by its words) | 0.32 | 1 | 0 / 8 | s16 m1461 t31 combatDamage: Check whether this triggers (Professional Face-Breaker of Korvold, Fae-Cursed King (1) lef |
| 31 | Captain N'ghathrod | manual | resolve: not automated | 0.28 | 1 | 0 / 7 | s24 m1677 t31 combatDamage: Whenever a Horror you control deals combat damage to a player, that player mills that many |
| 32 | Chaos Warp | manual | resolve: not automated | 0.24 | 3 | 0 / 6 | s5 m797 t20 main: The owner of target permanent shuffles it into their library, then reveals the top card of |
| 33 | Six | manual | resolve: not automated | 0.24 | 2 | 0 / 6 | s10 m1505 t33 declareAttackers: put a land card from among them into your hand — Whenever ~ attacks, mill three cards. You |
| 34 | Caesar, Legion's Emperor | manual | resolve: not automated | 0.24 | 1 | 6 / 0 | s12 m1219 t24 declareAttackers: When you do, choose two — • Create two 1/1 red and white Soldier creature tokens with hast |
| 35 | Fire Lord Azula | reminder | unreadable trigger (matched by its words) | 0.24 | 1 | 0 / 6 | s3 m499 t14 main: Check whether this triggers (Fire Lord Azula (2) cast Fire Lord Azula): Whenever you cast  |
| 36 | Flux Channeler | manual | a static may change it: Everflowing Chalice | 0.24 | 1 | 0 / 6 | s1 m1156 t23 main: Everflowing Chalice: "~ enters with a charge counter on it for each time it was kicked." m |
| 37 | Hakbal of the Surging Soul | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s9 m712 t17 beginCombat: At the beginning of combat on your turn, each Merfolk creature you control explores. |
| 38 | Nicol Bolas, God-Pharaoh ability | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s9 m1448 t30 main: Target opponent exiles cards from the top of their library until they exile a nonland card |
| 39 | Sauron, the Dark Lord | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s2 m1093 t24 main: Whenever an opponent casts a spell, amass Orcs 1. |
| 40 | Teval, the Balanced Scale | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s2 m570 t14 declareAttackers: return a land card from your graveyard to the battlefield tapped — Whenever ~ attacks, mil |
| 41 | The Wandering Minstrel | manual | resolve: not automated | 0.24 | 1 | 6 / 0 | s15 m1174 t25 beginCombat: At the beginning of combat on your turn, if you control five or more Towns, create a 2/2 E |
| 42 | Ulalek, Fused Atrocity | manual | resolve: not automated | 0.24 | 1 | 0 / 6 | s8 m1224 t27 main: copy all spells you control, then copy all other activated and triggered abilities you con |
| 43 | Eldrazi Confluence | manual | resolve: not automated | 0.20 | 1 | 3 / 2 | s8 m1563 t36 main: Choose three — Choose three. You may choose the same mode more than once. • Target creatur |
| 44 | Hope Estheim | manual | resolve: not automated | 0.20 | 1 | 0 / 5 | s22 m427 t11 end: At the beginning of your end step, each opponent mills X cards, where X is the amount of l |
| 45 | Jace, Multiverse Architect ability | manual | resolve: not automated | 0.20 | 1 | 5 / 0 | s22 m554 t14 main: Draw two cards, then put a card from your hand on the bottom of your library. |
| 46 | Kuja, Genome Sorcerer // Trance Kuja, Fate Defied | manual | a static changes this trigger: Harmonic Prodigy | 0.20 | 1 | 0 / 5 | s10 m996 t23 end: Harmonic Prodigy: "If a triggered ability of a Shaman or another Wizard you control trigge |
| 47 | Queen Marchesa | manual | a static may change it: Everflowing Chalice | 0.20 | 1 | 5 / 0 | s17 m987 t23 upkeep: Everflowing Chalice: "~ enters with a charge counter on it for each time it was kicked." m |
| 48 | Setessan Champion | manual | a static may change it: Everflowing Chalice | 0.20 | 1 | 0 / 5 | s17 m746 t18 main: Everflowing Chalice: "~ enters with a charge counter on it for each time it was kicked." m |
| 49 | Unstoppable Slasher | manual | resolve: not automated | 0.20 | 1 | 0 / 5 | s24 m981 t22 combatDamage: Whenever ~ deals combat damage to a player, they lose half their life, rounded up. |
| 50 | The One Ring | manual | resolve: not automated | 0.16 | 4 | 0 / 4 | s10 m1777 t37 main: When ~ enters, if you cast it, you gain protection from everything until your next turn. |

## Top 50 cards (all kinds, per game)

| # | Card | Per game | Manual | Reminder | Refusal |
| ---: | --- | ---: | ---: | ---: | ---: |
| 1 | Gonti, Night Minister | 3.08 | 46 | 31 | 0 |
| 2 | Xyris, the Writhing Storm | 2.88 | 3 | 69 | 0 |
| 3 | Trespasser's Curse | 2.56 | 0 | 64 | 0 |
| 4 | Magda, Brazen Outlaw | 2.40 | 0 | 60 | 0 |
| 5 | Choco, Seeker of Paradise | 2.28 | 57 | 0 | 0 |
| 6 | Flubs, the Fool | 2.04 | 0 | 51 | 0 |
| 7 | Kutzil, Malamet Exemplar | 1.44 | 0 | 36 | 0 |
| 8 | Mangara, the Diplomat | 1.36 | 0 | 34 | 0 |
| 9 | Mindcrank | 1.36 | 34 | 0 | 0 |
| 10 | Ratchet, Field Medic // Ratchet, Rescue Racer | 1.20 | 30 | 0 | 0 |
| 11 | Shared Animosity | 1.12 | 28 | 0 | 0 |
| 12 | Shadow of the Goblin | 0.88 | 0 | 22 | 0 |
| 13 | Jace, Multiverse Architect | 0.76 | 0 | 19 | 0 |
| 14 | Jin Sakai, Ghost of Tsushima | 0.76 | 19 | 0 | 0 |
| 15 | Tireless Provisioner | 0.72 | 18 | 0 | 0 |
| 16 | Meren of Clan Nel Toth | 0.64 | 16 | 0 | 0 |
| 17 | High Perfect Morcant | 0.52 | 13 | 0 | 0 |
| 18 | Kuja, Genome Sorcerer // Trance Kuja, Fate Defied | 0.52 | 13 | 0 | 0 |
| 19 | Incremental Blight | 0.48 | 0 | 0 | 12 |
| 20 | Angelic Accord | 0.44 | 11 | 0 | 0 |
| 21 | Kinnan, Bonder Prodigy | 0.44 | 0 | 11 | 0 |
| 22 | Rakish Heir | 0.40 | 10 | 0 | 0 |
| 23 | Archfiend of Ifnir | 0.36 | 0 | 9 | 0 |
| 24 | Betor, Ancestor's Voice | 0.32 | 8 | 0 | 0 |
| 25 | Descendants' Path | 0.32 | 8 | 0 | 0 |
| 26 | Ondu Spiritdancer | 0.32 | 8 | 0 | 0 |
| 27 | Six | 0.32 | 8 | 0 | 0 |
| 28 | Syr Konrad, the Grim | 0.32 | 0 | 8 | 0 |
| 29 | Captain N'ghathrod | 0.28 | 7 | 0 | 0 |
| 30 | Caesar, Legion's Emperor | 0.24 | 6 | 0 | 0 |
| 31 | Chaos Warp | 0.24 | 6 | 0 | 0 |
| 32 | Fire Lord Azula | 0.24 | 0 | 6 | 0 |
| 33 | Flux Channeler | 0.24 | 6 | 0 | 0 |
| 34 | Hakbal of the Surging Soul | 0.24 | 6 | 0 | 0 |
| 35 | Mechanized Production | 0.24 | 6 | 0 | 0 |
| 36 | Nicol Bolas, God-Pharaoh ability | 0.24 | 6 | 0 | 0 |
| 37 | Sauron, the Dark Lord | 0.24 | 6 | 0 | 0 |
| 38 | Teval, the Balanced Scale | 0.24 | 6 | 0 | 0 |
| 39 | The Wandering Minstrel | 0.24 | 6 | 0 | 0 |
| 40 | Ulalek, Fused Atrocity | 0.24 | 6 | 0 | 0 |
| 41 | Eldrazi Confluence | 0.20 | 5 | 0 | 0 |
| 42 | Hope Estheim | 0.20 | 5 | 0 | 0 |
| 43 | Jace, Multiverse Architect ability | 0.20 | 5 | 0 | 0 |
| 44 | Morbid Opportunist | 0.20 | 5 | 0 | 0 |
| 45 | Queen Marchesa | 0.20 | 5 | 0 | 0 |
| 46 | Setessan Champion | 0.20 | 5 | 0 | 0 |
| 47 | Unstoppable Slasher | 0.20 | 5 | 0 | 0 |
| 48 | Adeline, Resplendent Cathar | 0.16 | 4 | 0 | 0 |
| 49 | Atraxa, Praetors' Voice | 0.16 | 4 | 0 | 0 |
| 50 | Bitter Triumph | 0.16 | 4 | 0 | 0 |

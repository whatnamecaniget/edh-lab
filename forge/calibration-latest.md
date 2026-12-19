## Goldfish vs Forge

Forge plays each deck against three do-nothing decks; goldfish plays the same deck alone. Turns are the deck's own turns. Delta is Forge minus goldfish: positive turns mean Forge is slower, which is expected (the Forge AI is not an optimal pilot). The verdict is the pooled table: a deck's own rows are noisy at ~40 games and only informational. A miss (the delta's 95% interval wholly outside the tolerance) does not fail CI; it names the side to check first. Inconclusive: past the tolerance but within noise.

### Verdict: all decks pooled

Status: **ok**. 29 decks, 3480 Forge games. Per metric: the mean of the decks' deltas (each deck weighs the same), with a 95% interval over decks; a miss when that whole interval lies outside the tolerance.

| Metric | Decks | Forge mean (95% CI over decks) | Goldfish mean (95% CI over decks) | Mean delta F-G (95% CI over decks) | Tolerance | Result |
| --- | ---: | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 29 | 4.70 (4.41 to 4.99), n=2779 | 3.99 (3.61 to 4.36), n=256361 | +0.71 (+0.51 to +0.91) | ±0.75 | ok |
| Commander not cast by turn 7 | 29 | 20.0% (13.9% to 26.2%), n=3475 | 11.6% (5.5% to 17.7%), n=290000 | +8.4 pts (+2.5 pts to +14.4 pts) | - | info |
| Lands in play, turn 3 | 29 | 2.93 (2.92 to 2.95), n=3480 | 3.07 (3.00 to 3.15), n=290000 | -0.14 (-0.21 to -0.07) | - | info |
| Lands in play, turn 5 | 29 | 4.55 (4.47 to 4.62), n=3480 | 4.68 (4.57 to 4.79), n=290000 | -0.13 (-0.24 to -0.02) | ±0.6 | ok |
| Lands in play, turn 7 | 29 | 6.04 (5.82 to 6.27), n=3447 | 5.90 (5.76 to 6.05), n=290000 | +0.14 (-0.08 to +0.35) | - | info |
| Games with a mulligan | 29 | 24.8% (21.9% to 27.6%), n=3480 | 18.9% (18.4% to 19.4%), n=290000 | +5.9 pts (+3.1 pts to +8.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 4 | 6.79 (6.29 to 7.29), n=23 | 6.41 (5.73 to 7.09), n=1165 | +0.38 (-0.77 to +1.54) | - | info |

- Commander cast turn (cast by turn 7): Forge slower by 0.71 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 8.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.14 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.14 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.38 turns (expected direction: the Forge AI is not an optimal pilot).

Left out of the pooled verdict (harness-excluded): Anti-Venom, Horrifying Healer (Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one).

### Forge run

- Own turn 7 reached: **99.1%** of games (3567 of 3600); won before it: 28; stopped by the clock before it: 5.
- Clock stops: 181 (5.0%); draws: 7.
- Own turns taken: median 10 (p10 8, p90 15).
- Forge ms per game: mean 15.2 s, median 10.7 s, p90 28.9 s.

### Per deck (informational)

| Deck | Forge games | Status | Misses |
| --- | ---: | --- | --- |
| Zhulodok, Void Gorger | 120 | inconclusive | - |
| Shirei, Shizo's Caretaker | 120 | ok | - |
| Tifa Lockhart | 120 | inconclusive | - |
| Krenko, Mob Boss | 120 | ok | - |
| Urza, Lord High Artificer | 120 | ok | - |
| Anti-Venom, Horrifying Healer | 120 | harness-excluded: Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one | - |
| Lathril, Blade of the Elves | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Valgavoth, Harrower of Souls | 120 | ok | - |
| Bello, Bard of the Brambles | 120 | ok | - |
| Yuriko, the Tiger's Shadow | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Hakbal of the Surging Soul | 120 | inconclusive | - |
| Vivi Ornitier | 120 | inconclusive | - |
| Teysa Karlov | 120 | inconclusive | - |
| Sythis, Harvest's Hand | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Arabella, Abandoned Doll | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Shorikai, Genesis Engine | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Hearthhull, the Worldseed | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Teval, the Balanced Scale | 120 | miss | Games with a mulligan (harness) |
| Sauron, the Dark Lord | 120 | inconclusive | - |
| Miirym, Sentinel Wyrm | 120 | inconclusive | - |
| The Necrobloom | 120 | miss | Games with a mulligan (harness) |
| Edgar Markov | 120 | ok | - |
| Pantlaza, Sun-Favored | 120 | miss | Games with a mulligan (harness) |
| Y'shtola, Night's Blessed | 120 | inconclusive | - |
| Ms. Bumbleflower | 120 | inconclusive | - |
| Kilo, Apogee Mind | 120 | ok | - |
| Atraxa, Praetors' Voice | 120 | ok | - |
| Breya, Etherium Shaper | 120 | inconclusive | - |
| Aragorn, the Uniter | 120 | inconclusive | - |
| The Ur-Dragon | 120 | ok | - |

### Zhulodok, Void Gorger

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.09 (4.81 to 5.36), n=82 | 4.98 (4.95 to 5.01), n=7709 | +0.10 (-0.18 to +0.38) | ±0.75 | ok |
| Commander not cast by turn 7 | 31.1% (23.5% to 39.9%), n=119 | 22.9% (22.1% to 23.7%), n=10000 | +8.2 pts (+0.5 pts to +17.0 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.83 to 2.94), n=120 | 2.94 (2.93 to 2.95), n=10000 | -0.06 (-0.11 to +0.00) | - | info |
| Lands in play, turn 5 | 4.45 (4.30 to 4.60), n=120 | 4.46 (4.44 to 4.48), n=10000 | -0.01 (-0.16 to +0.14) | ±0.6 | ok |
| Lands in play, turn 7 | 5.78 (5.55 to 6.01), n=117 | 5.54 (5.52 to 5.57), n=10000 | +0.23 (+0.00 to +0.46) | - | info |
| Games with a mulligan | 30.8% (23.3% to 39.6%), n=120 | 19.0% (18.2% to 19.8%), n=10000 | +11.9 pts (+4.3 pts to +20.6 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 6.33 (4.90 to 7.77), n=3 | 7.00, n=1 | -0.67 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.10 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 8.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.23 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 11.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Forge faster by 0.67 turns.

### Shirei, Shizo's Caretaker

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.19 (4.98 to 5.39), n=108 | 4.72 (4.70 to 4.74), n=8962 | +0.47 (+0.26 to +0.68) | ±0.75 | ok |
| Commander not cast by turn 7 | 10.0% (5.8% to 16.7%), n=120 | 10.4% (9.8% to 11.0%), n=10000 | -0.4 pts (-4.6 pts to +6.3 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.01 (-0.06 to +0.04) | - | info |
| Lands in play, turn 5 | 4.52 (4.38 to 4.66), n=120 | 4.47 (4.45 to 4.48), n=10000 | +0.05 (-0.09 to +0.19) | ±0.6 | ok |
| Lands in play, turn 7 | 5.87 (5.67 to 6.08), n=119 | 5.64 (5.62 to 5.66), n=10000 | +0.23 (+0.02 to +0.44) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 19.3% (18.5% to 20.1%), n=10000 | +1.5 pts (-4.8 pts to +9.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.00 (-6.71 to 18.71), n=2 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.47 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 0.4 points.
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.05 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.23 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Tifa Lockhart

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 2.99 (2.74 to 3.25), n=117 | 2.03 (2.03 to 2.04), n=10000 | +0.96 (+0.70 to +1.21) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 2.5% (0.9% to 7.1%), n=120 | 0.0% (0.0% to 0.0%), n=10000 | +2.5 pts (+0.9 pts to +7.1 pts) | - | info |
| Lands in play, turn 3 | 2.98 (2.90 to 3.06), n=120 | 3.25 (3.24 to 3.26), n=10000 | -0.27 (-0.35 to -0.19) | - | info |
| Lands in play, turn 5 | 4.48 (4.30 to 4.66), n=120 | 5.00 (4.98 to 5.02), n=10000 | -0.52 (-0.70 to -0.34) | ±0.6 | ok |
| Lands in play, turn 7 | 5.85 (5.57 to 6.13), n=120 | 6.30 (6.27 to 6.33), n=10000 | -0.45 (-0.73 to -0.17) | - | info |
| Games with a mulligan | 25.8% (18.8% to 34.3%), n=120 | 19.7% (18.9% to 20.5%), n=10000 | +6.1 pts (-0.9 pts to +14.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=11 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.96 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 2.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.27 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.52 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.45 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Krenko, Mob Boss

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.48 (4.24 to 4.71), n=109 | 4.00 (3.98 to 4.02), n=9585 | +0.48 (+0.24 to +0.71) | ±0.75 | ok |
| Commander not cast by turn 7 | 8.4% (4.6% to 14.8%), n=119 | 4.2% (3.8% to 4.6%), n=10000 | +4.3 pts (+0.5 pts to +10.6 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.89 to 2.98), n=120 | 2.91 (2.91 to 2.92), n=10000 | +0.02 (-0.03 to +0.06) | - | info |
| Lands in play, turn 5 | 4.44 (4.30 to 4.58), n=120 | 4.39 (4.37 to 4.40), n=10000 | +0.05 (-0.09 to +0.19) | ±0.6 | ok |
| Lands in play, turn 7 | 5.51 (5.28 to 5.74), n=119 | 5.45 (5.42 to 5.47), n=10000 | +0.06 (-0.17 to +0.30) | - | info |
| Games with a mulligan | 25.8% (18.8% to 34.3%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | +6.0 pts (-1.0 pts to +14.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=6 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.48 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 4.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.05 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.06 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Urza, Lord High Artificer

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.92 (3.68 to 4.17), n=105 | 3.73 (3.71 to 3.75), n=9692 | +0.20 (-0.05 to +0.45) | ±0.75 | ok |
| Commander not cast by turn 7 | 12.5% (7.7% to 19.6%), n=120 | 3.1% (2.8% to 3.4%), n=10000 | +9.4 pts (+4.6 pts to +16.5 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.01 (-0.06 to +0.05) | - | info |
| Lands in play, turn 5 | 4.58 (4.45 to 4.70), n=120 | 4.46 (4.45 to 4.48), n=10000 | +0.11 (-0.02 to +0.24) | ±0.6 | ok |
| Lands in play, turn 7 | 6.01 (5.79 to 6.22), n=120 | 5.71 (5.69 to 5.73), n=10000 | +0.30 (+0.08 to +0.51) | - | info |
| Games with a mulligan | 15.0% (9.7% to 22.5%), n=120 | 17.5% (16.8% to 18.3%), n=10000 | -2.5 pts (-7.9 pts to +5.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.20 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 9.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.11 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.30 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 2.5 points; within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Anti-Venom, Horrifying Healer

Status: **harness-excluded**: Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one (left out of the pooled verdict). Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | n/a | 5.38 (5.36 to 5.40), n=7548 | n/a | ±0.75 | no data |
| Commander not cast by turn 7 | 100.0% (96.9% to 100.0%), n=120 | 24.5% (23.7% to 25.4%), n=10000 | +75.5 pts (+72.3 pts to +76.3 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.85 to 2.95), n=120 | 2.94 (2.93 to 2.94), n=10000 | -0.04 (-0.09 to +0.02) | - | info |
| Lands in play, turn 5 | 4.35 (4.20 to 4.50), n=120 | 4.55 (4.54 to 4.57), n=10000 | -0.20 (-0.35 to -0.06) | ±0.6 | ok |
| Lands in play, turn 7 | 5.63 (5.40 to 5.87), n=120 | 5.79 (5.76 to 5.81), n=10000 | -0.16 (-0.39 to +0.08) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 19.1% (18.4% to 19.9%), n=10000 | +5.0 pts (-1.8 pts to +13.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=2 | 5.39 (5.21 to 5.58), n=145 | +1.61 (+1.42 to +1.79) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).
- Commander not cast by turn 7: Forge higher by 75.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.20 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.16 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 1.61 turns (expected direction: the Forge AI is not an optimal pilot).

### Lathril, Blade of the Elves

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.14 (4.91 to 5.37), n=93 | 3.95 (3.92 to 3.97), n=9018 | +1.19 (+0.96 to +1.43) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 22.5% (15.9% to 30.8%), n=120 | 9.8% (9.3% to 10.4%), n=10000 | +12.7 pts (+6.1 pts to +21.0 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.84 to 2.95), n=120 | 2.91 (2.91 to 2.92), n=10000 | -0.02 (-0.08 to +0.04) | - | info |
| Lands in play, turn 5 | 4.43 (4.29 to 4.57), n=120 | 4.37 (4.36 to 4.39), n=10000 | +0.06 (-0.08 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 5.63 (5.41 to 5.84), n=120 | 5.42 (5.40 to 5.44), n=10000 | +0.20 (-0.02 to +0.42) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 19.6% (18.9% to 20.4%), n=10000 | +1.2 pts (-5.2 pts to +9.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.19 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 12.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.02 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.06 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.20 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.2 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Valgavoth, Harrower of Souls

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.25 (4.02 to 4.47), n=106 | 3.75 (3.73 to 3.77), n=9713 | +0.49 (+0.27 to +0.72) | ±0.75 | ok |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 2.9% (2.6% to 3.2%), n=10000 | +8.8 pts (+4.2 pts to +15.8 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.81 to 2.94), n=120 | 2.92 (2.91 to 2.93), n=10000 | -0.05 (-0.11 to +0.01) | - | info |
| Lands in play, turn 5 | 4.41 (4.25 to 4.56), n=120 | 4.50 (4.48 to 4.52), n=10000 | -0.09 (-0.25 to +0.07) | ±0.6 | ok |
| Lands in play, turn 7 | 6.02 (5.78 to 6.25), n=120 | 5.78 (5.76 to 5.81), n=10000 | +0.24 (+0.00 to +0.47) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 19.3% (18.5% to 20.1%), n=10000 | +7.4 pts (+0.2 pts to +16.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.49 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 8.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.09 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.24 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 7.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Bello, Bard of the Brambles

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 2.99 (2.88 to 3.10), n=117 | 2.94 (2.93 to 2.95), n=9964 | +0.05 (-0.06 to +0.16) | ±0.75 | ok |
| Commander not cast by turn 7 | 2.5% (0.9% to 7.1%), n=120 | 0.4% (0.3% to 0.5%), n=10000 | +2.1 pts (+0.5 pts to +6.7 pts) | - | info |
| Lands in play, turn 3 | 2.96 (2.90 to 3.02), n=120 | 3.12 (3.11 to 3.12), n=10000 | -0.16 (-0.22 to -0.10) | - | info |
| Lands in play, turn 5 | 4.64 (4.51 to 4.78), n=120 | 4.76 (4.75 to 4.78), n=10000 | -0.12 (-0.26 to +0.01) | ±0.6 | ok |
| Lands in play, turn 7 | 6.37 (6.15 to 6.58), n=120 | 6.02 (6.00 to 6.04), n=10000 | +0.35 (+0.13 to +0.56) | - | info |
| Games with a mulligan | 17.5% (11.7% to 25.3%), n=120 | 19.3% (18.6% to 20.1%), n=10000 | -1.8 pts (-7.7 pts to +6.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=7 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.05 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 2.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.16 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.12 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.35 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 1.8 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Yuriko, the Tiger's Shadow

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.00 (4.35 to 5.65), n=31 | 3.12 (3.11 to 3.14), n=9752 | +1.88 (+1.23 to +2.53) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 74.2% (65.7% to 81.2%), n=120 | 2.5% (2.2% to 2.8%), n=10000 | +71.7 pts (+63.2 pts to +78.7 pts) | - | info |
| Lands in play, turn 3 | 2.98 (2.95 to 3.00), n=120 | 2.93 (2.93 to 2.93), n=10000 | +0.05 (+0.02 to +0.07) | - | info |
| Lands in play, turn 5 | 4.84 (4.76 to 4.92), n=120 | 4.48 (4.47 to 4.49), n=10000 | +0.36 (+0.28 to +0.44) | ±0.6 | ok |
| Lands in play, turn 7 | 6.60 (6.45 to 6.74), n=119 | 5.68 (5.67 to 5.70), n=10000 | +0.91 (+0.77 to +1.06) | - | info |
| Games with a mulligan | 28.3% (21.0% to 37.0%), n=120 | 16.8% (16.1% to 17.5%), n=10000 | +11.6 pts (+4.2 pts to +20.2 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 6.86 (6.51 to 7.21), n=7 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.88 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 71.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.05 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.36 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.91 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 11.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Hakbal of the Surging Soul

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.94 (4.70 to 5.18), n=101 | 3.96 (3.94 to 3.98), n=9246 | +0.98 (+0.74 to +1.22) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 15.8% (10.4% to 23.4%), n=120 | 7.5% (7.0% to 8.1%), n=10000 | +8.3 pts (+2.8 pts to +15.9 pts) | - | info |
| Lands in play, turn 3 | 2.97 (2.90 to 3.03), n=120 | 3.05 (3.04 to 3.06), n=10000 | -0.08 (-0.15 to -0.02) | - | info |
| Lands in play, turn 5 | 4.48 (4.33 to 4.63), n=120 | 4.62 (4.60 to 4.64), n=10000 | -0.14 (-0.29 to +0.01) | ±0.6 | ok |
| Lands in play, turn 7 | 5.83 (5.62 to 6.05), n=120 | 5.82 (5.79 to 5.84), n=10000 | +0.02 (-0.20 to +0.23) | - | info |
| Games with a mulligan | 27.5% (20.3% to 36.1%), n=120 | 19.5% (18.7% to 20.2%), n=10000 | +8.0 pts (+0.8 pts to +16.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.98 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 8.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.08 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.14 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 8.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Vivi Ornitier

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.77 (3.52 to 4.02), n=115 | 3.01 (3.00 to 3.02), n=9908 | +0.76 (+0.51 to +1.01) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 3.4% (1.3% to 8.3%), n=119 | 0.9% (0.8% to 1.1%), n=10000 | +2.4 pts (+0.4 pts to +7.4 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.88 to 2.99), n=120 | 2.93 (2.92 to 2.94), n=10000 | +0.00 (-0.05 to +0.06) | - | info |
| Lands in play, turn 5 | 4.63 (4.49 to 4.76), n=120 | 4.49 (4.48 to 4.51), n=10000 | +0.13 (-0.00 to +0.27) | ±0.6 | ok |
| Lands in play, turn 7 | 6.04 (5.83 to 6.26), n=119 | 5.71 (5.69 to 5.74), n=10000 | +0.33 (+0.11 to +0.55) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 18.2% (17.4% to 18.9%), n=10000 | +2.7 pts (-3.7 pts to +10.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=2 | 6.38 (6.30 to 6.45), n=279 | +0.62 (+0.55 to +0.70) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.76 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 2.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.00 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.13 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.33 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.62 turns (expected direction: the Forge AI is not an optimal pilot).

### Teysa Karlov

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.84 (4.58 to 5.11), n=103 | 3.97 (3.95 to 3.99), n=9198 | +0.87 (+0.61 to +1.14) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 14.2% (9.0% to 21.5%), n=120 | 8.0% (7.5% to 8.6%), n=10000 | +6.1 pts (+1.0 pts to +13.5 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.84 to 2.95), n=120 | 2.92 (2.91 to 2.93), n=10000 | -0.03 (-0.09 to +0.03) | - | info |
| Lands in play, turn 5 | 4.40 (4.24 to 4.56), n=120 | 4.46 (4.44 to 4.47), n=10000 | -0.06 (-0.22 to +0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 5.59 (5.35 to 5.83), n=120 | 5.58 (5.55 to 5.60), n=10000 | +0.01 (-0.23 to +0.25) | - | info |
| Games with a mulligan | 15.8% (10.4% to 23.4%), n=120 | 19.5% (18.8% to 20.3%), n=10000 | -3.7 pts (-9.2 pts to +3.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | 6.24 (6.08 to 6.40), n=116 | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.87 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 6.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.01 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 3.7 points; within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Sythis, Harvest's Hand

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.72 (3.42 to 4.03), n=112 | 2.20 (2.19 to 2.22), n=9872 | +1.52 (+1.22 to +1.82) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 6.7% (3.4% to 12.6%), n=120 | 1.3% (1.1% to 1.5%), n=10000 | +5.4 pts (+2.1 pts to +11.3 pts) | - | info |
| Lands in play, turn 3 | 2.98 (2.90 to 3.06), n=120 | 3.00 (2.99 to 3.01), n=10000 | -0.02 (-0.10 to +0.06) | - | info |
| Lands in play, turn 5 | 4.81 (4.61 to 5.00), n=120 | 4.45 (4.43 to 4.47), n=10000 | +0.36 (+0.16 to +0.55) | ±0.6 | ok |
| Lands in play, turn 7 | 6.97 (6.63 to 7.31), n=120 | 5.52 (5.48 to 5.56), n=10000 | +1.45 (+1.10 to +1.79) | - | info |
| Games with a mulligan | 25.8% (18.8% to 34.3%), n=120 | 19.1% (18.3% to 19.9%), n=10000 | +6.7 pts (-0.3 pts to +15.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.52 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 5.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.02 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.36 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 1.45 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Arabella, Abandoned Doll

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.28 (3.97 to 4.60), n=106 | 2.34 (2.32 to 2.35), n=9828 | +1.95 (+1.63 to +2.26) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 1.7% (1.5% to 2.0%), n=10000 | +9.9 pts (+5.3 pts to +16.9 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.83 to 2.95), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.03 (-0.09 to +0.03) | - | info |
| Lands in play, turn 5 | 4.44 (4.28 to 4.60), n=120 | 4.49 (4.48 to 4.51), n=10000 | -0.05 (-0.21 to +0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 5.77 (5.53 to 6.02), n=111 | 5.63 (5.61 to 5.66), n=10000 | +0.14 (-0.10 to +0.39) | - | info |
| Games with a mulligan | 16.7% (11.1% to 24.3%), n=120 | 20.1% (19.3% to 20.9%), n=10000 | -3.4 pts (-9.1 pts to +4.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.73 (6.57 to 6.89), n=33 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.95 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 9.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.14 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 3.4 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Shorikai, Genesis Engine

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.79 (4.55 to 5.04), n=92 | 3.70 (3.68 to 3.71), n=9726 | +1.10 (+0.85 to +1.34) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 23.3% (16.7% to 31.7%), n=120 | 2.7% (2.4% to 3.1%), n=10000 | +20.6 pts (+13.9 pts to +28.9 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.83 to 2.96), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.02 (-0.09 to +0.04) | - | info |
| Lands in play, turn 5 | 4.39 (4.24 to 4.54), n=120 | 4.48 (4.46 to 4.50), n=10000 | -0.09 (-0.24 to +0.06) | ±0.6 | ok |
| Lands in play, turn 7 | 5.68 (5.46 to 5.90), n=120 | 5.69 (5.67 to 5.71), n=10000 | -0.01 (-0.23 to +0.22) | - | info |
| Games with a mulligan | 20.0% (13.8% to 28.0%), n=120 | 19.7% (18.9% to 20.4%), n=10000 | +0.4 pts (-5.9 pts to +8.4 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.10 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 20.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.02 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.09 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Hearthhull, the Worldseed

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.58 (5.35 to 5.82), n=79 | 4.20 (4.18 to 4.23), n=8197 | +1.38 (+1.15 to +1.62) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 33.6% (25.8% to 42.5%), n=119 | 18.0% (17.3% to 18.8%), n=10000 | +15.6 pts (+7.7 pts to +24.5 pts) | - | info |
| Lands in play, turn 3 | 3.06 (2.95 to 3.17), n=120 | 3.40 (3.39 to 3.42), n=10000 | -0.34 (-0.46 to -0.23) | - | info |
| Lands in play, turn 5 | 5.27 (4.98 to 5.55), n=120 | 5.14 (5.11 to 5.17), n=10000 | +0.12 (-0.16 to +0.41) | ±0.6 | ok |
| Lands in play, turn 7 | 8.19 (7.52 to 8.87), n=119 | 6.39 (6.32 to 6.47), n=10000 | +1.80 (+1.12 to +2.48) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 19.3% (18.6% to 20.1%), n=10000 | +4.8 pts (-2.0 pts to +13.2 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=8 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.38 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 15.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.34 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.12 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 1.80 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Teval, the Balanced Scale

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.49 (4.27 to 4.71), n=102 | 3.96 (3.94 to 3.98), n=9217 | +0.53 (+0.30 to +0.75) | ±0.75 | ok |
| Commander not cast by turn 7 | 15.0% (9.7% to 22.5%), n=120 | 7.8% (7.3% to 8.4%), n=10000 | +7.2 pts (+1.8 pts to +14.7 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.85 to 2.95), n=120 | 3.26 (3.25 to 3.26), n=10000 | -0.36 (-0.41 to -0.30) | - | info |
| Lands in play, turn 5 | 4.41 (4.23 to 4.59), n=120 | 4.95 (4.93 to 4.97), n=10000 | -0.54 (-0.72 to -0.36) | ±0.6 | ok |
| Lands in play, turn 7 | 6.03 (5.74 to 6.33), n=120 | 6.19 (6.16 to 6.22), n=10000 | -0.16 (-0.46 to +0.14) | - | info |
| Games with a mulligan | 37.5% (29.4% to 46.4%), n=120 | 19.2% (18.4% to 20.0%), n=10000 | +18.3 pts (+10.1 pts to +27.2 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.53 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 7.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.36 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.54 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.16 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 18.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Sauron, the Dark Lord

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.52 (5.30 to 5.73), n=93 | 5.18 (5.16 to 5.20), n=8318 | +0.34 (+0.12 to +0.55) | ±0.75 | ok |
| Commander not cast by turn 7 | 22.5% (15.9% to 30.8%), n=120 | 16.8% (16.1% to 17.6%), n=10000 | +5.7 pts (-0.9 pts to +14.0 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.42 (4.28 to 4.55), n=120 | 4.41 (4.39 to 4.42), n=10000 | +0.01 (-0.13 to +0.15) | ±0.6 | ok |
| Lands in play, turn 7 | 5.52 (5.32 to 5.72), n=120 | 5.47 (5.45 to 5.50), n=10000 | +0.04 (-0.16 to +0.24) | - | info |
| Games with a mulligan | 30.0% (22.5% to 38.7%), n=120 | 19.9% (19.1% to 20.7%), n=10000 | +10.1 pts (+2.6 pts to +18.9 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.34 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 5.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.01 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.04 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 10.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Miirym, Sentinel Wyrm

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.37 (5.14 to 5.60), n=89 | 5.24 (5.22 to 5.26), n=7912 | +0.13 (-0.10 to +0.36) | ±0.75 | ok |
| Commander not cast by turn 7 | 25.2% (18.3% to 33.7%), n=119 | 20.9% (20.1% to 21.7%), n=10000 | +4.3 pts (-2.7 pts to +12.9 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.88 to 2.97), n=120 | 3.37 (3.36 to 3.37), n=10000 | -0.44 (-0.49 to -0.39) | - | info |
| Lands in play, turn 5 | 4.47 (4.32 to 4.62), n=120 | 5.15 (5.13 to 5.16), n=10000 | -0.68 (-0.83 to -0.53) | ±0.6 | inconclusive (if it holds: harness) |
| Lands in play, turn 7 | 5.88 (5.65 to 6.11), n=115 | 6.52 (6.49 to 6.54), n=10000 | -0.64 (-0.87 to -0.41) | - | info |
| Games with a mulligan | 25.0% (18.1% to 33.4%), n=120 | 19.1% (18.4% to 19.9%), n=10000 | +5.8 pts (-1.1 pts to +14.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.71 (6.44 to 6.98), n=14 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.13 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 4.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.44 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.68 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.64 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### The Necrobloom

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.57 (4.35 to 4.80), n=110 | 3.96 (3.94 to 3.98), n=9019 | +0.61 (+0.39 to +0.84) | ±0.75 | ok |
| Commander not cast by turn 7 | 8.3% (4.6% to 14.7%), n=120 | 9.8% (9.2% to 10.4%), n=10000 | -1.5 pts (-5.3 pts to +4.9 pts) | - | info |
| Lands in play, turn 3 | 3.00 (2.92 to 3.08), n=120 | 3.55 (3.54 to 3.56), n=10000 | -0.55 (-0.64 to -0.47) | - | info |
| Lands in play, turn 5 | 4.80 (4.60 to 5.00), n=120 | 5.38 (5.36 to 5.40), n=10000 | -0.58 (-0.79 to -0.38) | ±0.6 | ok |
| Lands in play, turn 7 | 7.22 (6.77 to 7.67), n=120 | 6.64 (6.59 to 6.69), n=10000 | +0.58 (+0.13 to +1.03) | - | info |
| Games with a mulligan | 40.0% (31.7% to 48.9%), n=120 | 18.4% (17.7% to 19.2%), n=10000 | +21.6 pts (+13.2 pts to +30.6 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.61 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 1.5 points.
- Lands in play, turn 3: Forge fewer by 0.55 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.58 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.58 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 21.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Edgar Markov

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.72 (5.48 to 5.95), n=74 | 5.65 (5.62 to 5.67), n=6456 | +0.07 (-0.17 to +0.31) | ±0.75 | ok |
| Commander not cast by turn 7 | 38.3% (30.1% to 47.3%), n=120 | 35.4% (34.5% to 36.4%), n=10000 | +2.9 pts (-5.4 pts to +11.9 pts) | - | info |
| Lands in play, turn 3 | 2.91 (2.86 to 2.96), n=120 | 2.91 (2.91 to 2.92), n=10000 | -0.00 (-0.06 to +0.05) | - | info |
| Lands in play, turn 5 | 4.31 (4.16 to 4.45), n=120 | 4.37 (4.36 to 4.39), n=10000 | -0.07 (-0.21 to +0.08) | ±0.6 | ok |
| Lands in play, turn 7 | 5.51 (5.29 to 5.72), n=120 | 5.46 (5.44 to 5.49), n=10000 | +0.05 (-0.17 to +0.26) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 19.9% (19.1% to 20.7%), n=10000 | +2.6 pts (-4.0 pts to +10.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=6 | 5.99 (5.93 to 6.05), n=822 | +1.01 (+0.95 to +1.07) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.07 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 2.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.07 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.05 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 1.01 turns (expected direction: the Forge AI is not an optimal pilot).

### Pantlaza, Sun-Favored

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.22 (4.97 to 5.48), n=72 | 4.61 (4.59 to 4.63), n=8644 | +0.61 (+0.36 to +0.87) | ±0.75 | ok |
| Commander not cast by turn 7 | 40.0% (31.7% to 48.9%), n=120 | 13.6% (12.9% to 14.2%), n=10000 | +26.4 pts (+18.1 pts to +35.4 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.89 to 3.01), n=120 | 3.46 (3.45 to 3.46), n=10000 | -0.51 (-0.57 to -0.45) | - | info |
| Lands in play, turn 5 | 4.52 (4.36 to 4.67), n=120 | 5.11 (5.09 to 5.12), n=10000 | -0.59 (-0.75 to -0.43) | ±0.6 | ok |
| Lands in play, turn 7 | 5.82 (5.55 to 6.08), n=111 | 6.39 (6.36 to 6.41), n=10000 | -0.57 (-0.83 to -0.30) | - | info |
| Games with a mulligan | 42.5% (34.0% to 51.4%), n=120 | 19.6% (18.9% to 20.4%), n=10000 | +22.9 pts (+14.3 pts to +31.8 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | 6.15 (5.74 to 6.57), n=13 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.61 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 26.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.51 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.59 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.57 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 22.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Y'shtola, Night's Blessed

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.81 (4.56 to 5.06), n=106 | 3.82 (3.81 to 3.84), n=9734 | +0.99 (+0.74 to +1.24) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 2.7% (2.4% to 3.0%), n=10000 | +9.0 pts (+4.4 pts to +16.0 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.88 to 2.97), n=120 | 2.93 (2.92 to 2.93), n=10000 | -0.00 (-0.05 to +0.04) | - | info |
| Lands in play, turn 5 | 4.63 (4.51 to 4.74), n=120 | 4.55 (4.54 to 4.56), n=10000 | +0.08 (-0.04 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 6.30 (6.13 to 6.47), n=120 | 5.92 (5.90 to 5.94), n=10000 | +0.38 (+0.21 to +0.55) | - | info |
| Games with a mulligan | 30.0% (22.5% to 38.7%), n=120 | 18.5% (17.7% to 19.3%), n=10000 | +11.5 pts (+4.0 pts to +20.3 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=2 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.99 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 9.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.08 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.38 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 11.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Ms. Bumbleflower

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.42 (4.21 to 4.63), n=114 | 3.85 (3.83 to 3.87), n=9693 | +0.57 (+0.37 to +0.78) | ±0.75 | ok |
| Commander not cast by turn 7 | 5.0% (2.3% to 10.5%), n=120 | 3.1% (2.7% to 3.4%), n=10000 | +1.9 pts (-0.8 pts to +7.4 pts) | - | info |
| Lands in play, turn 3 | 3.02 (2.95 to 3.09), n=120 | 3.12 (3.11 to 3.13), n=10000 | -0.10 (-0.17 to -0.03) | - | info |
| Lands in play, turn 5 | 4.77 (4.59 to 4.94), n=120 | 4.75 (4.73 to 4.77), n=10000 | +0.02 (-0.16 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 6.48 (6.23 to 6.74), n=120 | 6.04 (6.02 to 6.07), n=10000 | +0.44 (+0.18 to +0.70) | - | info |
| Games with a mulligan | 32.5% (24.8% to 41.3%), n=120 | 19.4% (18.6% to 20.2%), n=10000 | +13.1 pts (+5.3 pts to +21.9 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.57 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 1.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.10 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.02 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.44 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 13.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Kilo, Apogee Mind

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.13 (3.88 to 4.38), n=106 | 3.76 (3.74 to 3.79), n=8650 | +0.37 (+0.12 to +0.62) | ±0.75 | ok |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 13.5% (12.8% to 14.2%), n=10000 | -1.8 pts (-6.5 pts to +5.2 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.86 to 2.97), n=120 | 2.92 (2.91 to 2.93), n=10000 | -0.00 (-0.06 to +0.05) | - | info |
| Lands in play, turn 5 | 4.36 (4.20 to 4.52), n=120 | 4.45 (4.43 to 4.47), n=10000 | -0.09 (-0.25 to +0.06) | ±0.6 | ok |
| Lands in play, turn 7 | 5.58 (5.36 to 5.81), n=120 | 5.62 (5.60 to 5.65), n=10000 | -0.04 (-0.26 to +0.19) | - | info |
| Games with a mulligan | 23.3% (16.7% to 31.7%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | +3.5 pts (-3.2 pts to +11.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.37 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 1.8 points.
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.09 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Atraxa, Praetors' Voice

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.62 (4.39 to 4.84), n=102 | 4.08 (4.06 to 4.10), n=9410 | +0.53 (+0.31 to +0.76) | ±0.75 | ok |
| Commander not cast by turn 7 | 15.0% (9.7% to 22.5%), n=120 | 5.9% (5.5% to 6.4%), n=10000 | +9.1 pts (+3.8 pts to +16.6 pts) | - | info |
| Lands in play, turn 3 | 2.91 (2.86 to 2.96), n=120 | 3.19 (3.18 to 3.19), n=10000 | -0.28 (-0.33 to -0.22) | - | info |
| Lands in play, turn 5 | 4.46 (4.31 to 4.61), n=120 | 4.91 (4.89 to 4.93), n=10000 | -0.45 (-0.60 to -0.30) | ±0.6 | ok |
| Lands in play, turn 7 | 5.48 (5.26 to 5.70), n=120 | 6.31 (6.29 to 6.34), n=10000 | -0.83 (-1.05 to -0.61) | - | info |
| Games with a mulligan | 14.2% (9.0% to 21.5%), n=120 | 19.2% (18.4% to 20.0%), n=10000 | -5.0 pts (-10.2 pts to +2.4 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=5 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.53 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 9.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.28 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.45 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.83 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 5.0 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Breya, Etherium Shaper

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.32 (5.07 to 5.57), n=75 | 4.52 (4.49 to 4.55), n=7703 | +0.80 (+0.54 to +1.05) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 37.5% (29.4% to 46.4%), n=120 | 23.0% (22.2% to 23.8%), n=10000 | +14.5 pts (+6.3 pts to +23.5 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.84 to 2.96), n=120 | 2.97 (2.96 to 2.97), n=10000 | -0.07 (-0.12 to -0.01) | - | info |
| Lands in play, turn 5 | 4.52 (4.38 to 4.65), n=120 | 4.66 (4.65 to 4.67), n=10000 | -0.14 (-0.28 to -0.01) | ±0.6 | ok |
| Lands in play, turn 7 | 5.88 (5.68 to 6.08), n=120 | 6.02 (6.00 to 6.05), n=10000 | -0.14 (-0.34 to +0.06) | - | info |
| Games with a mulligan | 13.3% (8.4% to 20.6%), n=120 | 15.1% (14.4% to 15.8%), n=10000 | -1.8 pts (-6.8 pts to +5.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | 6.21 (6.06 to 6.36), n=123 | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.80 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 14.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.07 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.14 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.14 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 1.8 points; within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Aragorn, the Uniter

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.87 (4.62 to 5.12), n=99 | 3.90 (3.88 to 3.92), n=9429 | +0.97 (+0.71 to +1.22) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 17.5% (11.7% to 25.3%), n=120 | 5.7% (5.3% to 6.2%), n=10000 | +11.8 pts (+6.0 pts to +19.6 pts) | - | info |
| Lands in play, turn 3 | 2.94 (2.90 to 2.98), n=120 | 3.27 (3.26 to 3.27), n=10000 | -0.33 (-0.37 to -0.28) | - | info |
| Lands in play, turn 5 | 4.51 (4.37 to 4.64), n=120 | 5.09 (5.07 to 5.10), n=10000 | -0.58 (-0.72 to -0.44) | ±0.6 | ok |
| Lands in play, turn 7 | 5.79 (5.59 to 6.00), n=120 | 6.54 (6.52 to 6.57), n=10000 | -0.75 (-0.96 to -0.55) | - | info |
| Games with a mulligan | 17.5% (11.7% to 25.3%), n=120 | 15.4% (14.7% to 16.1%), n=10000 | +2.1 pts (-3.7 pts to +9.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.97 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 11.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.33 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.58 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.75 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### The Ur-Dragon

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 6.23 (6.02 to 6.44), n=61 | 6.49 (6.46 to 6.53), n=1806 | -0.26 (-0.48 to -0.05) | ±0.75 | ok |
| Commander not cast by turn 7 | 49.2% (40.4% to 58.0%), n=120 | 81.9% (81.2% to 82.7%), n=10000 | -32.8 pts (-41.6 pts to -23.9 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.98), n=120 | 3.25 (3.25 to 3.26), n=10000 | -0.33 (-0.39 to -0.27) | - | info |
| Lands in play, turn 5 | 4.57 (4.44 to 4.69), n=120 | 4.95 (4.93 to 4.96), n=10000 | -0.38 (-0.51 to -0.25) | ±0.6 | ok |
| Lands in play, turn 7 | 5.99 (5.78 to 6.20), n=118 | 6.20 (6.17 to 6.22), n=10000 | -0.21 (-0.42 to +0.01) | - | info |
| Games with a mulligan | 27.5% (20.3% to 36.1%), n=120 | 18.2% (17.5% to 19.0%), n=10000 | +9.3 pts (+2.1 pts to +17.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.83 (6.59 to 7.08), n=12 | 6.27 (6.05 to 6.49), n=63 | +0.56 (+0.25 to +0.88) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge faster by 0.26 turns; within tolerance.
- Commander not cast by turn 7: Forge lower by 32.8 points.
- Lands in play, turn 3: Forge fewer by 0.33 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.38 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.21 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 9.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.56 turns (expected direction: the Forge AI is not an optimal pilot).

Forge output: 720 files in /home/runner/work/_temp/shards; 3600 calibration games used, 0 skipped. Goldfish: 10000 games per deck, seed 1, 7 turns, 3 opponents.

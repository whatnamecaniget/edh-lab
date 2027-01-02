## Goldfish vs Forge

Forge plays each deck against three do-nothing decks; goldfish plays the same deck alone. Turns are the deck's own turns. Delta is Forge minus goldfish: positive turns mean Forge is slower, which is expected (the Forge AI is not an optimal pilot). The verdict is the pooled table: a deck's own rows are noisy at ~40 games and only informational. A miss (the delta's 95% interval wholly outside the tolerance) does not fail CI; it names the side to check first. Inconclusive: past the tolerance but within noise.

### Verdict: all decks pooled

Status: **ok**. 30 decks, 3600 Forge games. Per metric: the mean of the decks' deltas (each deck weighs the same), with a 95% interval over decks; a miss when that whole interval lies outside the tolerance.

| Metric | Decks | Forge mean (95% CI over decks) | Goldfish mean (95% CI over decks) | Mean delta F-G (95% CI over decks) | Tolerance | Result |
| --- | ---: | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 29 | 4.60 (4.27 to 4.93), n=2833 | 3.87 (3.48 to 4.27), n=264043 | +0.73 (+0.53 to +0.93) | ±0.75 | ok |
| Commander not cast by turn 7 | 30 | 21.2% (13.0% to 29.4%), n=3596 | 9.0% (3.6% to 14.3%), n=300000 | +12.2 pts (+4.3 pts to +20.2 pts) | - | info |
| Lands in play, turn 3 | 30 | 2.95 (2.92 to 2.97), n=3600 | 3.07 (3.00 to 3.15), n=300000 | -0.13 (-0.19 to -0.06) | - | info |
| Lands in play, turn 5 | 30 | 4.60 (4.53 to 4.67), n=3600 | 4.71 (4.60 to 4.83), n=300000 | -0.12 (-0.22 to -0.02) | ±0.6 | ok |
| Lands in play, turn 7 | 30 | 6.12 (5.92 to 6.32), n=3567 | 5.98 (5.84 to 6.13), n=300000 | +0.14 (-0.05 to +0.33) | - | info |
| Games with a mulligan | 30 | 23.8% (20.4% to 27.2%), n=3600 | 18.0% (17.3% to 18.7%), n=300000 | +5.8 pts (+2.7 pts to +8.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 5 | 6.37 (5.33 to 7.41), n=36 | 6.46 (6.02 to 6.90), n=1358 | -0.09 (-1.30 to +1.13) | - | info |

- Commander cast turn (cast by turn 7): Forge slower by 0.73 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 12.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.12 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.14 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge faster by 0.09 turns.

### Forge run

- Own turn 7 reached: **99.1%** of games (3567 of 3600); won before it: 29; stopped by the clock before it: 4.
- Clock stops: 146 (4.1%); draws: 5.
- Own turns taken: median 10 (p10 8, p90 14).
- Forge ms per game: mean 13.0 s, median 8.7 s, p90 24.1 s.

### Per deck (informational)

| Deck | Forge games | Status | Misses |
| --- | ---: | --- | --- |
| Zhulodok, Void Gorger | 120 | ok | - |
| Ghoulcaller Gisa | 120 | incomplete | - |
| Tifa Lockhart | 120 | inconclusive | - |
| Krenko, Mob Boss | 120 | ok | - |
| Urza, Lord High Artificer | 120 | ok | - |
| Giada, Font of Hope | 120 | ok | - |
| Lathril, Blade of the Elves | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Valgavoth, Harrower of Souls | 120 | ok | - |
| Bello, Bard of the Brambles | 120 | ok | - |
| Yuriko, the Tiger's Shadow | 120 | inconclusive | - |
| Hakbal of the Surging Soul | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Vivi Ornitier | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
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
| Pantlaza, Sun-Favored | 120 | inconclusive | - |
| Y'shtola, Night's Blessed | 120 | inconclusive | - |
| Ms. Bumbleflower | 120 | miss | Games with a mulligan (harness) |
| Kilo, Apogee Mind | 120 | ok | - |
| Atraxa, Praetors' Voice | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Breya, Etherium Shaper | 120 | inconclusive | - |
| Aragorn, the Uniter | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| The Ur-Dragon | 120 | ok | - |

### Zhulodok, Void Gorger

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.37 (5.13 to 5.61), n=89 | 5.18 (5.15 to 5.20), n=7906 | +0.19 (-0.04 to +0.43) | ±0.75 | ok |
| Commander not cast by turn 7 | 25.2% (18.3% to 33.7%), n=119 | 20.9% (20.2% to 21.7%), n=10000 | +4.3 pts (-2.7 pts to +12.8 pts) | - | info |
| Lands in play, turn 3 | 2.94 (2.90 to 2.98), n=120 | 2.95 (2.95 to 2.96), n=10000 | -0.01 (-0.06 to +0.03) | - | info |
| Lands in play, turn 5 | 4.62 (4.49 to 4.74), n=120 | 4.59 (4.58 to 4.61), n=10000 | +0.02 (-0.10 to +0.15) | ±0.6 | ok |
| Lands in play, turn 7 | 6.04 (5.83 to 6.26), n=119 | 5.82 (5.80 to 5.85), n=10000 | +0.22 (+0.00 to +0.44) | - | info |
| Games with a mulligan | 23.3% (16.7% to 31.7%), n=120 | 15.8% (15.1% to 16.5%), n=10000 | +7.5 pts (+0.8 pts to +15.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.19 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 4.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.02 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.22 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 7.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Ghoulcaller Gisa

Status: **incomplete**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | n/a | 4.76 (4.74 to 4.78), n=8991 | n/a | ±0.75 | no data |
| Commander not cast by turn 7 | 100.0% (96.9% to 100.0%), n=120 | 10.1% (9.5% to 10.7%), n=10000 | +89.9 pts (+86.7 pts to +90.5 pts) | - | info |
| Lands in play, turn 3 | 2.97 (2.93 to 3.00), n=120 | 2.93 (2.92 to 2.93), n=10000 | +0.04 (+0.01 to +0.07) | - | info |
| Lands in play, turn 5 | 4.55 (4.42 to 4.68), n=120 | 4.48 (4.47 to 4.50), n=10000 | +0.07 (-0.07 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 5.86 (5.63 to 6.09), n=120 | 5.68 (5.66 to 5.70), n=10000 | +0.18 (-0.05 to +0.41) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 18.3% (17.6% to 19.1%), n=10000 | +3.3 pts (-3.1 pts to +11.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).
- Commander not cast by turn 7: Forge higher by 89.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.04 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.07 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.18 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Tifa Lockhart

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 2.98 (2.73 to 3.24), n=117 | 2.04 (2.04 to 2.05), n=9992 | +0.94 (+0.68 to +1.20) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 2.5% (0.9% to 7.1%), n=120 | 0.1% (0.0% to 0.2%), n=10000 | +2.4 pts (+0.8 pts to +7.0 pts) | - | info |
| Lands in play, turn 3 | 2.99 (2.93 to 3.06), n=120 | 3.28 (3.28 to 3.29), n=10000 | -0.29 (-0.36 to -0.23) | - | info |
| Lands in play, turn 5 | 4.64 (4.48 to 4.80), n=120 | 5.05 (5.04 to 5.07), n=10000 | -0.41 (-0.57 to -0.25) | ±0.6 | ok |
| Lands in play, turn 7 | 6.19 (5.92 to 6.45), n=118 | 6.38 (6.35 to 6.40), n=10000 | -0.19 (-0.45 to +0.08) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 19.1% (18.4% to 19.9%), n=10000 | +0.0 pts (-6.1 pts to +8.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.83 (6.59 to 7.08), n=12 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.94 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 2.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.29 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.41 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.19 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Krenko, Mob Boss

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.58 (4.36 to 4.81), n=106 | 3.99 (3.97 to 4.01), n=9638 | +0.60 (+0.38 to +0.82) | ±0.75 | ok |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 3.6% (3.3% to 4.0%), n=10000 | +8.0 pts (+3.4 pts to +15.0 pts) | - | info |
| Lands in play, turn 3 | 2.96 (2.92 to 2.99), n=120 | 2.92 (2.92 to 2.93), n=10000 | +0.04 (-0.00 to +0.07) | - | info |
| Lands in play, turn 5 | 4.47 (4.33 to 4.60), n=120 | 4.44 (4.42 to 4.45), n=10000 | +0.03 (-0.11 to +0.17) | ±0.6 | ok |
| Lands in play, turn 7 | 5.49 (5.28 to 5.71), n=118 | 5.54 (5.52 to 5.57), n=10000 | -0.05 (-0.27 to +0.16) | - | info |
| Games with a mulligan | 13.3% (8.4% to 20.6%), n=120 | 18.3% (17.6% to 19.1%), n=10000 | -5.0 pts (-10.0 pts to +2.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.67 (6.12 to 7.21), n=6 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.60 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 8.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.04 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.03 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 5.0 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Urza, Lord High Artificer

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.11 (3.87 to 4.34), n=110 | 3.81 (3.79 to 3.83), n=9671 | +0.30 (+0.07 to +0.54) | ±0.75 | ok |
| Commander not cast by turn 7 | 8.3% (4.6% to 14.7%), n=120 | 3.3% (3.0% to 3.7%), n=10000 | +5.0 pts (+1.3 pts to +11.4 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.84 to 2.96), n=120 | 2.91 (2.90 to 2.92), n=10000 | -0.01 (-0.07 to +0.05) | - | info |
| Lands in play, turn 5 | 4.51 (4.37 to 4.64), n=120 | 4.41 (4.39 to 4.42), n=10000 | +0.10 (-0.04 to +0.24) | ±0.6 | ok |
| Lands in play, turn 7 | 5.92 (5.71 to 6.14), n=120 | 5.63 (5.61 to 5.66), n=10000 | +0.29 (+0.07 to +0.51) | - | info |
| Games with a mulligan | 25.8% (18.8% to 34.3%), n=120 | 21.6% (20.8% to 22.4%), n=10000 | +4.3 pts (-2.8 pts to +12.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.30 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 5.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.10 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.29 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Giada, Font of Hope

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 2.23 (2.08 to 2.37), n=120 | 2.02 (2.01 to 2.02), n=9998 | +0.21 (+0.07 to +0.35) | ±0.75 | ok |
| Commander not cast by turn 7 | 0.0% (0.0% to 3.1%), n=120 | 0.0% (0.0% to 0.1%), n=10000 | -0.0 pts (-0.1 pts to +3.1 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.85 to 2.95), n=120 | 2.94 (2.93 to 2.95), n=10000 | -0.04 (-0.10 to +0.01) | - | info |
| Lands in play, turn 5 | 4.53 (4.38 to 4.67), n=120 | 4.59 (4.57 to 4.60), n=10000 | -0.06 (-0.21 to +0.08) | ±0.6 | ok |
| Lands in play, turn 7 | 5.94 (5.72 to 6.17), n=120 | 5.90 (5.88 to 5.93), n=10000 | +0.04 (-0.19 to +0.26) | - | info |
| Games with a mulligan | 15.8% (10.4% to 23.4%), n=120 | 16.6% (15.9% to 17.4%), n=10000 | -0.8 pts (-6.3 pts to +6.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=2 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.21 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 0.0 points.
- Lands in play, turn 3: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.04 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 0.8 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Lathril, Blade of the Elves

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.93 (4.68 to 5.19), n=89 | 3.87 (3.85 to 3.89), n=9605 | +1.06 (+0.81 to +1.32) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 25.8% (18.8% to 34.3%), n=120 | 4.0% (3.6% to 4.3%), n=10000 | +21.9 pts (+14.9 pts to +30.4 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 2.93 (2.93 to 2.93), n=10000 | +0.02 (-0.02 to +0.06) | - | info |
| Lands in play, turn 5 | 4.52 (4.38 to 4.65), n=120 | 4.46 (4.44 to 4.47), n=10000 | +0.06 (-0.08 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 5.79 (5.56 to 6.02), n=120 | 5.61 (5.58 to 5.63), n=10000 | +0.18 (-0.05 to +0.42) | - | info |
| Games with a mulligan | 15.8% (10.4% to 23.4%), n=120 | 16.6% (15.9% to 17.4%), n=10000 | -0.8 pts (-6.3 pts to +6.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=4 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.06 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 21.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.06 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.18 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 0.8 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Valgavoth, Harrower of Souls

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.21 (4.00 to 4.42), n=114 | 3.68 (3.66 to 3.70), n=9832 | +0.53 (+0.33 to +0.74) | ±0.75 | ok |
| Commander not cast by turn 7 | 5.0% (2.3% to 10.5%), n=120 | 1.7% (1.4% to 2.0%), n=10000 | +3.3 pts (+0.6 pts to +8.8 pts) | - | info |
| Lands in play, turn 3 | 2.98 (2.95 to 3.00), n=120 | 2.94 (2.94 to 2.95), n=10000 | +0.03 (+0.00 to +0.06) | - | info |
| Lands in play, turn 5 | 4.72 (4.62 to 4.82), n=120 | 4.61 (4.60 to 4.63), n=10000 | +0.10 (+0.00 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 6.24 (6.07 to 6.41), n=120 | 5.99 (5.97 to 6.01), n=10000 | +0.25 (+0.07 to +0.42) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 17.2% (16.5% to 18.0%), n=10000 | +4.4 pts (-2.0 pts to +12.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.53 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 3.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.10 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.25 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Bello, Bard of the Brambles

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.07 (2.95 to 3.18), n=119 | 3.03 (3.02 to 3.04), n=9950 | +0.04 (-0.08 to +0.16) | ±0.75 | ok |
| Commander not cast by turn 7 | 0.8% (0.1% to 4.6%), n=120 | 0.5% (0.4% to 0.7%), n=10000 | +0.3 pts (-0.4 pts to +4.1 pts) | - | info |
| Lands in play, turn 3 | 3.00 (2.94 to 3.06), n=120 | 3.14 (3.13 to 3.14), n=10000 | -0.14 (-0.20 to -0.08) | - | info |
| Lands in play, turn 5 | 4.77 (4.63 to 4.90), n=120 | 4.90 (4.88 to 4.91), n=10000 | -0.13 (-0.26 to +0.00) | ±0.6 | ok |
| Lands in play, turn 7 | 6.68 (6.51 to 6.86), n=120 | 6.28 (6.26 to 6.30), n=10000 | +0.40 (+0.23 to +0.58) | - | info |
| Games with a mulligan | 15.0% (9.7% to 22.5%), n=120 | 16.8% (16.1% to 17.5%), n=10000 | -1.8 pts (-7.1 pts to +5.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=9 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.04 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 0.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.14 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.40 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 1.8 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Yuriko, the Tiger's Shadow

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.19 (3.56 to 4.82), n=31 | 3.06 (3.05 to 3.07), n=9892 | +1.13 (+0.50 to +1.77) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 74.2% (65.7% to 81.2%), n=120 | 1.1% (0.9% to 1.3%), n=10000 | +73.1 pts (+64.6 pts to +80.1 pts) | - | info |
| Lands in play, turn 3 | 2.98 (2.95 to 3.00), n=120 | 2.94 (2.94 to 2.95), n=10000 | +0.03 (+0.00 to +0.06) | - | info |
| Lands in play, turn 5 | 4.87 (4.79 to 4.94), n=120 | 4.55 (4.54 to 4.56), n=10000 | +0.32 (+0.25 to +0.39) | ±0.6 | ok |
| Lands in play, turn 7 | 6.61 (6.50 to 6.73), n=119 | 5.79 (5.78 to 5.80), n=10000 | +0.82 (+0.71 to +0.94) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 16.2% (15.5% to 17.0%), n=10000 | +7.9 pts (+1.1 pts to +16.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.92 (6.73 to 7.10), n=12 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.13 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 73.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.32 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.82 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 7.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Hakbal of the Surging Soul

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.96 (4.71 to 5.21), n=104 | 3.93 (3.91 to 3.95), n=9362 | +1.03 (+0.78 to +1.28) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 13.3% (8.4% to 20.6%), n=120 | 6.4% (5.9% to 6.9%), n=10000 | +7.0 pts (+2.0 pts to +14.2 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.87 to 2.99), n=120 | 3.06 (3.05 to 3.07), n=10000 | -0.13 (-0.19 to -0.07) | - | info |
| Lands in play, turn 5 | 4.55 (4.40 to 4.70), n=120 | 4.67 (4.65 to 4.68), n=10000 | -0.12 (-0.26 to +0.03) | ±0.6 | ok |
| Lands in play, turn 7 | 6.05 (5.84 to 6.26), n=120 | 5.90 (5.88 to 5.92), n=10000 | +0.15 (-0.06 to +0.36) | - | info |
| Games with a mulligan | 30.8% (23.3% to 39.6%), n=120 | 18.2% (17.4% to 18.9%), n=10000 | +12.7 pts (+5.1 pts to +21.5 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.03 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 7.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.12 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.15 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 12.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Vivi Ornitier

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.03 (3.79 to 4.26), n=111 | 3.02 (3.01 to 3.04), n=9921 | +1.00 (+0.77 to +1.24) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 6.7% (3.4% to 12.7%), n=119 | 0.8% (0.6% to 1.0%), n=10000 | +5.9 pts (+2.6 pts to +11.9 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.84 to 2.95), n=120 | 2.93 (2.92 to 2.93), n=10000 | -0.03 (-0.09 to +0.02) | - | info |
| Lands in play, turn 5 | 4.46 (4.30 to 4.61), n=120 | 4.45 (4.44 to 4.47), n=10000 | +0.01 (-0.15 to +0.16) | ±0.6 | ok |
| Lands in play, turn 7 | 5.89 (5.68 to 6.10), n=119 | 5.67 (5.65 to 5.70), n=10000 | +0.22 (+0.01 to +0.43) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 20.7% (20.0% to 21.5%), n=10000 | +3.4 pts (-3.4 pts to +11.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | 6.39 (6.32 to 6.46), n=329 | +0.61 (+0.54 to +0.68) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.00 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 5.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.01 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.22 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.61 turns (expected direction: the Forge AI is not an optimal pilot).

### Teysa Karlov

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.87 (4.65 to 5.09), n=108 | 3.92 (3.90 to 3.94), n=9489 | +0.95 (+0.73 to +1.17) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 10.0% (5.8% to 16.7%), n=120 | 5.1% (4.7% to 5.6%), n=10000 | +4.9 pts (+0.7 pts to +11.6 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.84 to 2.96), n=120 | 2.93 (2.92 to 2.93), n=10000 | -0.03 (-0.09 to +0.04) | - | info |
| Lands in play, turn 5 | 4.44 (4.29 to 4.59), n=120 | 4.50 (4.49 to 4.52), n=10000 | -0.06 (-0.22 to +0.09) | ±0.6 | ok |
| Lands in play, turn 7 | 5.60 (5.37 to 5.83), n=119 | 5.71 (5.69 to 5.74), n=10000 | -0.11 (-0.34 to +0.12) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 18.8% (18.0% to 19.5%), n=10000 | +3.7 pts (-2.9 pts to +12.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 5.00, n=1 | 6.45 (6.31 to 6.59), n=109 | -1.45 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.95 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 4.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.11 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge faster by 1.45 turns.

### Sythis, Harvest's Hand

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.90 (3.59 to 4.21), n=113 | 2.20 (2.18 to 2.21), n=9853 | +1.71 (+1.40 to +2.02) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 5.8% (2.9% to 11.6%), n=120 | 1.5% (1.3% to 1.7%), n=10000 | +4.4 pts (+1.4 pts to +10.1 pts) | - | info |
| Lands in play, turn 3 | 3.06 (2.97 to 3.14), n=120 | 3.00 (2.99 to 3.01), n=10000 | +0.06 (-0.03 to +0.14) | - | info |
| Lands in play, turn 5 | 4.86 (4.66 to 5.05), n=120 | 4.39 (4.37 to 4.42), n=10000 | +0.46 (+0.27 to +0.66) | ±0.6 | ok |
| Lands in play, turn 7 | 6.94 (6.59 to 7.29), n=120 | 5.42 (5.39 to 5.46), n=10000 | +1.52 (+1.16 to +1.87) | - | info |
| Games with a mulligan | 28.3% (21.0% to 37.0%), n=120 | 20.9% (20.1% to 21.7%), n=10000 | +7.4 pts (+0.1 pts to +16.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.71 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 4.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.06 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.46 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 1.52 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 7.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Arabella, Abandoned Doll

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.16 (3.85 to 4.47), n=110 | 2.30 (2.28 to 2.31), n=9853 | +1.87 (+1.56 to +2.18) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 8.3% (4.6% to 14.7%), n=120 | 1.5% (1.3% to 1.7%), n=10000 | +6.9 pts (+3.1 pts to +13.2 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.81 to 2.94), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.05 (-0.11 to +0.01) | - | info |
| Lands in play, turn 5 | 4.43 (4.28 to 4.58), n=120 | 4.50 (4.48 to 4.51), n=10000 | -0.06 (-0.22 to +0.09) | ±0.6 | ok |
| Lands in play, turn 7 | 5.77 (5.53 to 6.01), n=113 | 5.64 (5.62 to 5.67), n=10000 | +0.13 (-0.11 to +0.36) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 19.7% (19.0% to 20.5%), n=10000 | +4.4 pts (-2.4 pts to +12.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.77 (6.61 to 6.93), n=30 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.87 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 6.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.13 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Shorikai, Genesis Engine

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.06 (4.81 to 5.31), n=88 | 3.66 (3.65 to 3.68), n=9789 | +1.39 (+1.14 to +1.64) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 26.7% (19.6% to 35.2%), n=120 | 2.1% (1.8% to 2.4%), n=10000 | +24.6 pts (+17.5 pts to +33.1 pts) | - | info |
| Lands in play, turn 3 | 2.87 (2.80 to 2.93), n=120 | 2.93 (2.92 to 2.94), n=10000 | -0.06 (-0.13 to +0.00) | - | info |
| Lands in play, turn 5 | 4.38 (4.22 to 4.55), n=120 | 4.54 (4.52 to 4.56), n=10000 | -0.16 (-0.32 to +0.01) | ±0.6 | ok |
| Lands in play, turn 7 | 5.72 (5.48 to 5.97), n=120 | 5.79 (5.76 to 5.81), n=10000 | -0.06 (-0.31 to +0.18) | - | info |
| Games with a mulligan | 20.0% (13.8% to 28.0%), n=120 | 18.1% (17.3% to 18.8%), n=10000 | +1.9 pts (-4.3 pts to +10.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.39 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 24.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.16 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Hearthhull, the Worldseed

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.38 (5.10 to 5.66), n=74 | 4.00 (3.98 to 4.02), n=9093 | +1.38 (+1.10 to +1.66) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 37.8% (29.6% to 46.8%), n=119 | 9.1% (8.5% to 9.6%), n=10000 | +28.7 pts (+20.5 pts to +37.7 pts) | - | info |
| Lands in play, turn 3 | 3.17 (3.04 to 3.30), n=120 | 3.43 (3.42 to 3.45), n=10000 | -0.27 (-0.40 to -0.14) | - | info |
| Lands in play, turn 5 | 5.27 (4.97 to 5.57), n=120 | 5.26 (5.22 to 5.29), n=10000 | +0.01 (-0.29 to +0.31) | ±0.6 | ok |
| Lands in play, turn 7 | 8.21 (7.58 to 8.84), n=119 | 6.58 (6.51 to 6.65), n=10000 | +1.63 (+1.00 to +2.26) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 17.5% (16.7% to 18.2%), n=10000 | +5.0 pts (-1.6 pts to +13.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=8 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.38 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 28.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.27 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.01 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 1.63 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Teval, the Balanced Scale

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.40 (4.19 to 4.61), n=107 | 3.96 (3.94 to 3.98), n=9408 | +0.44 (+0.23 to +0.65) | ±0.75 | ok |
| Commander not cast by turn 7 | 10.8% (6.4% to 17.7%), n=120 | 5.9% (5.5% to 6.4%), n=10000 | +4.9 pts (+0.5 pts to +11.8 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.82 to 2.95), n=120 | 3.24 (3.23 to 3.25), n=10000 | -0.36 (-0.42 to -0.29) | - | info |
| Lands in play, turn 5 | 4.58 (4.42 to 4.75), n=120 | 4.92 (4.90 to 4.93), n=10000 | -0.33 (-0.50 to -0.16) | ±0.6 | ok |
| Lands in play, turn 7 | 6.24 (5.93 to 6.56), n=120 | 6.17 (6.13 to 6.20), n=10000 | +0.08 (-0.24 to +0.39) | - | info |
| Games with a mulligan | 42.5% (34.0% to 51.4%), n=120 | 20.1% (19.3% to 20.9%), n=10000 | +22.4 pts (+13.9 pts to +31.4 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.44 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 4.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.36 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.33 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.08 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 22.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Sauron, the Dark Lord

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.46 (5.25 to 5.67), n=87 | 5.22 (5.20 to 5.25), n=8218 | +0.24 (+0.03 to +0.44) | ±0.75 | ok |
| Commander not cast by turn 7 | 27.5% (20.3% to 36.1%), n=120 | 17.8% (17.1% to 18.6%), n=10000 | +9.7 pts (+2.4 pts to +18.3 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.83 to 2.96), n=120 | 2.93 (2.92 to 2.93), n=10000 | -0.04 (-0.10 to +0.03) | - | info |
| Lands in play, turn 5 | 4.41 (4.26 to 4.56), n=120 | 4.43 (4.42 to 4.45), n=10000 | -0.02 (-0.17 to +0.12) | ±0.6 | ok |
| Lands in play, turn 7 | 5.61 (5.38 to 5.83), n=120 | 5.54 (5.51 to 5.56), n=10000 | +0.07 (-0.15 to +0.30) | - | info |
| Games with a mulligan | 33.3% (25.5% to 42.2%), n=120 | 18.5% (17.8% to 19.3%), n=10000 | +14.8 pts (+7.0 pts to +23.7 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.24 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 9.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.02 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.07 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 14.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Miirym, Sentinel Wyrm

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.24 (5.03 to 5.46), n=90 | 5.15 (5.13 to 5.17), n=8609 | +0.09 (-0.12 to +0.31) | ±0.75 | ok |
| Commander not cast by turn 7 | 25.0% (18.1% to 33.4%), n=120 | 13.9% (13.2% to 14.6%), n=10000 | +11.1 pts (+4.2 pts to +19.6 pts) | - | info |
| Lands in play, turn 3 | 2.96 (2.92 to 2.99), n=120 | 3.41 (3.41 to 3.41), n=10000 | -0.45 (-0.49 to -0.42) | - | info |
| Lands in play, turn 5 | 4.61 (4.48 to 4.74), n=120 | 5.29 (5.27 to 5.30), n=10000 | -0.68 (-0.81 to -0.55) | ±0.6 | inconclusive (if it holds: harness) |
| Lands in play, turn 7 | 6.09 (5.90 to 6.29), n=116 | 6.77 (6.75 to 6.79), n=10000 | -0.68 (-0.88 to -0.48) | - | info |
| Games with a mulligan | 13.3% (8.4% to 20.6%), n=120 | 16.0% (15.3% to 16.7%), n=10000 | -2.7 pts (-7.7 pts to +4.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.74 (6.47 to 7.01), n=19 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.09 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 11.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.45 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.68 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.68 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 2.7 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### The Necrobloom

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.37 (4.16 to 4.58), n=102 | 3.91 (3.89 to 3.93), n=9399 | +0.47 (+0.25 to +0.68) | ±0.75 | ok |
| Commander not cast by turn 7 | 15.0% (9.7% to 22.5%), n=120 | 6.0% (5.6% to 6.5%), n=10000 | +9.0 pts (+3.7 pts to +16.5 pts) | - | info |
| Lands in play, turn 3 | 3.07 (2.93 to 3.20), n=120 | 3.49 (3.48 to 3.51), n=10000 | -0.43 (-0.56 to -0.29) | - | info |
| Lands in play, turn 5 | 4.78 (4.52 to 5.04), n=120 | 5.27 (5.24 to 5.30), n=10000 | -0.49 (-0.75 to -0.23) | ±0.6 | ok |
| Lands in play, turn 7 | 6.97 (6.55 to 7.38), n=120 | 6.50 (6.46 to 6.55), n=10000 | +0.46 (+0.05 to +0.88) | - | info |
| Games with a mulligan | 48.3% (39.6% to 57.2%), n=120 | 19.4% (18.6% to 20.2%), n=10000 | +28.9 pts (+20.2 pts to +37.8 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.47 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 9.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.43 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.49 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.46 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 28.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Edgar Markov

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.79 (5.52 to 6.05), n=84 | 5.64 (5.61 to 5.66), n=6897 | +0.15 (-0.12 to +0.42) | ±0.75 | ok |
| Commander not cast by turn 7 | 30.0% (22.5% to 38.7%), n=120 | 31.0% (30.1% to 31.9%), n=10000 | -1.0 pts (-8.6 pts to +7.7 pts) | - | info |
| Lands in play, turn 3 | 2.91 (2.86 to 2.96), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.01 (-0.06 to +0.04) | - | info |
| Lands in play, turn 5 | 4.45 (4.29 to 4.61), n=120 | 4.43 (4.41 to 4.45), n=10000 | +0.02 (-0.13 to +0.18) | ±0.6 | ok |
| Lands in play, turn 7 | 5.69 (5.46 to 5.92), n=117 | 5.54 (5.52 to 5.57), n=10000 | +0.15 (-0.08 to +0.38) | - | info |
| Games with a mulligan | 18.3% (12.4% to 26.2%), n=120 | 18.2% (17.4% to 18.9%), n=10000 | +0.2 pts (-5.8 pts to +8.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.67 (6.25 to 7.08), n=12 | 6.01 (5.94 to 6.07), n=822 | +0.66 (+0.24 to +1.08) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.15 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 1.0 points.
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.02 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.15 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.2 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.66 turns (expected direction: the Forge AI is not an optimal pilot).

### Pantlaza, Sun-Favored

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.39 (5.18 to 5.61), n=76 | 4.53 (4.51 to 4.55), n=9194 | +0.86 (+0.65 to +1.08) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 36.7% (28.6% to 45.6%), n=120 | 8.1% (7.5% to 8.6%), n=10000 | +28.6 pts (+20.5 pts to +37.5 pts) | - | info |
| Lands in play, turn 3 | 3.07 (3.01 to 3.13), n=120 | 3.44 (3.43 to 3.44), n=10000 | -0.37 (-0.43 to -0.31) | - | info |
| Lands in play, turn 5 | 4.74 (4.59 to 4.90), n=120 | 5.20 (5.19 to 5.22), n=10000 | -0.46 (-0.62 to -0.30) | ±0.6 | ok |
| Lands in play, turn 7 | 6.18 (5.91 to 6.45), n=111 | 6.62 (6.59 to 6.65), n=10000 | -0.44 (-0.71 to -0.17) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 16.0% (15.3% to 16.8%), n=10000 | +8.1 pts (+1.3 pts to +16.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.19 (5.74 to 6.63), n=16 | 7.00, n=1 | -0.81 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.86 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 28.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.37 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.46 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.44 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 8.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge faster by 0.81 turns.

### Y'shtola, Night's Blessed

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.79 (4.54 to 5.03), n=98 | 3.85 (3.84 to 3.87), n=9685 | +0.93 (+0.69 to +1.18) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 18.3% (12.4% to 26.2%), n=120 | 3.1% (2.8% to 3.5%), n=10000 | +15.2 pts (+9.3 pts to +23.1 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.98), n=120 | 2.94 (2.93 to 2.94), n=10000 | -0.01 (-0.07 to +0.05) | - | info |
| Lands in play, turn 5 | 4.56 (4.42 to 4.69), n=120 | 4.58 (4.57 to 4.60), n=10000 | -0.03 (-0.16 to +0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 6.05 (5.83 to 6.27), n=120 | 5.99 (5.97 to 6.01), n=10000 | +0.06 (-0.16 to +0.28) | - | info |
| Games with a mulligan | 31.7% (24.0% to 40.4%), n=120 | 17.2% (16.4% to 17.9%), n=10000 | +14.5 pts (+6.8 pts to +23.3 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.93 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 15.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.06 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 14.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Ms. Bumbleflower

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.65 (4.44 to 4.85), n=111 | 3.89 (3.87 to 3.91), n=9381 | +0.76 (+0.55 to +0.96) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 7.5% (4.0% to 13.6%), n=120 | 6.2% (5.7% to 6.7%), n=10000 | +1.3 pts (-2.2 pts to +7.5 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.86 to 2.98), n=120 | 3.09 (3.08 to 3.09), n=10000 | -0.17 (-0.23 to -0.11) | - | info |
| Lands in play, turn 5 | 4.52 (4.37 to 4.67), n=120 | 4.68 (4.66 to 4.69), n=10000 | -0.16 (-0.31 to -0.01) | ±0.6 | ok |
| Lands in play, turn 7 | 6.13 (5.88 to 6.37), n=120 | 5.94 (5.91 to 5.97), n=10000 | +0.18 (-0.07 to +0.43) | - | info |
| Games with a mulligan | 45.8% (37.2% to 54.7%), n=120 | 21.0% (20.3% to 21.8%), n=10000 | +24.8 pts (+16.1 pts to +33.7 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.76 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 1.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.17 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.16 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.18 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 24.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Kilo, Apogee Mind

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.88 (3.67 to 4.09), n=110 | 3.73 (3.70 to 3.75), n=8947 | +0.16 (-0.05 to +0.36) | ±0.75 | ok |
| Commander not cast by turn 7 | 8.3% (4.6% to 14.7%), n=120 | 10.5% (9.9% to 11.1%), n=10000 | -2.2 pts (-6.0 pts to +4.2 pts) | - | info |
| Lands in play, turn 3 | 2.86 (2.79 to 2.93), n=120 | 2.93 (2.92 to 2.94), n=10000 | -0.07 (-0.15 to -0.00) | - | info |
| Lands in play, turn 5 | 4.48 (4.33 to 4.64), n=120 | 4.53 (4.51 to 4.55), n=10000 | -0.05 (-0.20 to +0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 5.86 (5.63 to 6.08), n=120 | 5.80 (5.77 to 5.82), n=10000 | +0.06 (-0.16 to +0.29) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 17.2% (16.4% to 17.9%), n=10000 | +3.7 pts (-2.7 pts to +11.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.16 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 2.2 points.
- Lands in play, turn 3: Forge fewer by 0.07 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.06 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Atraxa, Praetors' Voice

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.00 (4.78 to 5.22), n=104 | 4.01 (3.99 to 4.03), n=9557 | +0.99 (+0.77 to +1.22) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 13.3% (8.4% to 20.6%), n=120 | 4.4% (4.0% to 4.9%), n=10000 | +8.9 pts (+3.9 pts to +16.1 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 3.18 (3.17 to 3.18), n=10000 | -0.26 (-0.31 to -0.21) | - | info |
| Lands in play, turn 5 | 4.40 (4.26 to 4.54), n=120 | 4.89 (4.88 to 4.91), n=10000 | -0.49 (-0.64 to -0.35) | ±0.6 | ok |
| Lands in play, turn 7 | 5.67 (5.45 to 5.89), n=120 | 6.29 (6.26 to 6.31), n=10000 | -0.62 (-0.84 to -0.40) | - | info |
| Games with a mulligan | 15.0% (9.7% to 22.5%), n=120 | 19.2% (18.5% to 20.0%), n=10000 | -4.2 pts (-9.6 pts to +3.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=5 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.99 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 8.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.26 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.49 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.62 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 4.2 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Breya, Etherium Shaper

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.16 (4.94 to 5.37), n=103 | 4.31 (4.29 to 4.34), n=8848 | +0.84 (+0.62 to +1.06) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 14.2% (9.0% to 21.5%), n=120 | 11.5% (10.9% to 12.2%), n=10000 | +2.6 pts (-2.5 pts to +10.0 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 2.96 (2.96 to 2.96), n=10000 | -0.01 (-0.05 to +0.03) | - | info |
| Lands in play, turn 5 | 4.66 (4.54 to 4.78), n=120 | 4.65 (4.63 to 4.66), n=10000 | +0.01 (-0.11 to +0.13) | ±0.6 | ok |
| Lands in play, turn 7 | 6.11 (5.91 to 6.30), n=120 | 6.00 (5.98 to 6.02), n=10000 | +0.11 (-0.08 to +0.31) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 15.9% (15.2% to 16.6%), n=10000 | +6.6 pts (+0.0 pts to +14.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | 6.29 (6.14 to 6.44), n=157 | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.84 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 2.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.01 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.11 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Aragorn, the Uniter

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.02 (4.79 to 5.25), n=102 | 3.85 (3.83 to 3.87), n=9609 | +1.17 (+0.94 to +1.40) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 15.0% (9.7% to 22.5%), n=120 | 3.9% (3.5% to 4.3%), n=10000 | +11.1 pts (+5.8 pts to +18.6 pts) | - | info |
| Lands in play, turn 3 | 2.94 (2.90 to 2.98), n=120 | 3.27 (3.26 to 3.27), n=10000 | -0.33 (-0.37 to -0.28) | - | info |
| Lands in play, turn 5 | 4.63 (4.50 to 4.75), n=120 | 5.09 (5.07 to 5.10), n=10000 | -0.46 (-0.59 to -0.34) | ±0.6 | ok |
| Lands in play, turn 7 | 6.01 (5.80 to 6.22), n=120 | 6.52 (6.50 to 6.54), n=10000 | -0.51 (-0.72 to -0.30) | - | info |
| Games with a mulligan | 10.8% (6.4% to 17.7%), n=120 | 15.0% (14.4% to 15.8%), n=10000 | -4.2 pts (-8.7 pts to +2.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.17 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 11.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.33 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.46 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.51 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 4.2 points; within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### The Ur-Dragon

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 6.29 (6.05 to 6.52), n=56 | 6.50 (6.48 to 6.53), n=2447 | -0.22 (-0.45 to +0.02) | ±0.75 | ok |
| Commander not cast by turn 7 | 52.9% (44.0% to 61.7%), n=119 | 75.5% (74.7% to 76.4%), n=10000 | -22.6 pts (-31.5 pts to -13.8 pts) | - | info |
| Lands in play, turn 3 | 2.91 (2.86 to 2.96), n=120 | 3.32 (3.31 to 3.32), n=10000 | -0.41 (-0.46 to -0.35) | - | info |
| Lands in play, turn 5 | 4.52 (4.37 to 4.66), n=120 | 5.09 (5.08 to 5.11), n=10000 | -0.58 (-0.73 to -0.43) | ±0.6 | ok |
| Lands in play, turn 7 | 5.99 (5.75 to 6.23), n=119 | 6.48 (6.45 to 6.50), n=10000 | -0.49 (-0.73 to -0.25) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 15.7% (15.0% to 16.4%), n=10000 | +3.5 pts (-2.6 pts to +11.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=4 | 6.45 (6.33 to 6.58), n=97 | +0.55 (+0.42 to +0.67) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge faster by 0.22 turns; within tolerance.
- Commander not cast by turn 7: Forge lower by 22.6 points.
- Lands in play, turn 3: Forge fewer by 0.41 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.58 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.49 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.55 turns (expected direction: the Forge AI is not an optimal pilot).

Forge output: 720 files in /home/runner/work/_temp/shards; 3600 calibration games used, 0 skipped. Goldfish: 10000 games per deck, seed 1, 7 turns, 3 opponents.

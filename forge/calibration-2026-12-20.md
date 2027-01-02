## Goldfish vs Forge

Forge plays each deck against three do-nothing decks; goldfish plays the same deck alone. Turns are the deck's own turns. Delta is Forge minus goldfish: positive turns mean Forge is slower, which is expected (the Forge AI is not an optimal pilot). The verdict is the pooled table: a deck's own rows are noisy at ~40 games and only informational. A miss (the delta's 95% interval wholly outside the tolerance) does not fail CI; it names the side to check first. Inconclusive: past the tolerance but within noise.

### Verdict: all decks pooled

Status: **ok**. 30 decks, 3600 Forge games. Per metric: the mean of the decks' deltas (each deck weighs the same), with a 95% interval over decks; a miss when that whole interval lies outside the tolerance.

| Metric | Decks | Forge mean (95% CI over decks) | Goldfish mean (95% CI over decks) | Mean delta F-G (95% CI over decks) | Tolerance | Result |
| --- | ---: | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 30 | 4.62 (4.29 to 4.96), n=2873 | 3.93 (3.54 to 4.31), n=266414 | +0.70 (+0.50 to +0.89) | ±0.75 | ok |
| Commander not cast by turn 7 | 30 | 20.1% (14.2% to 26.1%), n=3595 | 11.2% (5.3% to 17.1%), n=300000 | +8.9 pts (+3.4 pts to +14.4 pts) | - | info |
| Lands in play, turn 3 | 30 | 2.94 (2.92 to 2.96), n=3600 | 3.07 (2.99 to 3.14), n=300000 | -0.13 (-0.19 to -0.06) | - | info |
| Lands in play, turn 5 | 30 | 4.55 (4.49 to 4.61), n=3597 | 4.68 (4.57 to 4.79), n=300000 | -0.13 (-0.23 to -0.03) | ±0.6 | ok |
| Lands in play, turn 7 | 30 | 6.03 (5.85 to 6.20), n=3567 | 5.90 (5.76 to 6.04), n=300000 | +0.13 (-0.05 to +0.31) | - | info |
| Games with a mulligan | 30 | 24.9% (22.3% to 27.5%), n=3600 | 19.1% (18.7% to 19.5%), n=300000 | +5.8 pts (+3.2 pts to +8.4 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 4 | 6.74 (6.25 to 7.22), n=19 | 6.44 (5.75 to 7.14), n=1027 | +0.29 (-0.05 to +0.64) | - | info |

- Commander cast turn (cast by turn 7): Forge slower by 0.70 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 8.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.13 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.29 turns (expected direction: the Forge AI is not an optimal pilot).

### Forge run

- Own turn 7 reached: **99.1%** of games (3567 of 3600); won before it: 28; stopped by the clock before it: 5.
- Clock stops: 144 (4.0%); draws: 5.
- Own turns taken: median 10 (p10 8, p90 14).
- Forge ms per game: mean 14.0 s, median 9.8 s, p90 25.7 s.

### Per deck (informational)

| Deck | Forge games | Status | Misses |
| --- | ---: | --- | --- |
| Zhulodok, Void Gorger | 120 | inconclusive | - |
| Shirei, Shizo's Caretaker | 120 | ok | - |
| Tifa Lockhart | 120 | ok | - |
| Krenko, Mob Boss | 120 | ok | - |
| Urza, Lord High Artificer | 120 | ok | - |
| Giada, Font of Hope | 120 | ok | - |
| Lathril, Blade of the Elves | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Valgavoth, Harrower of Souls | 120 | ok | - |
| Bello, Bard of the Brambles | 120 | ok | - |
| Yuriko, the Tiger's Shadow | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Hakbal of the Surging Soul | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Vivi Ornitier | 120 | ok | - |
| Teysa Karlov | 120 | inconclusive | - |
| Sythis, Harvest's Hand | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Arabella, Abandoned Doll | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Shorikai, Genesis Engine | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Hearthhull, the Worldseed | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Teval, the Balanced Scale | 120 | inconclusive | - |
| Sauron, the Dark Lord | 120 | inconclusive | - |
| Miirym, Sentinel Wyrm | 120 | inconclusive | - |
| The Necrobloom | 120 | miss | Games with a mulligan (harness) |
| Edgar Markov | 120 | ok | - |
| Pantlaza, Sun-Favored | 120 | inconclusive | - |
| Y'shtola, Night's Blessed | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Ms. Bumbleflower | 120 | ok | - |
| Kilo, Apogee Mind | 120 | ok | - |
| Atraxa, Praetors' Voice | 120 | ok | - |
| Breya, Etherium Shaper | 120 | ok | - |
| Aragorn, the Uniter | 120 | inconclusive | - |
| The Ur-Dragon | 120 | ok | - |

### Zhulodok, Void Gorger

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.15 (4.87 to 5.43), n=73 | 4.98 (4.95 to 5.01), n=7709 | +0.17 (-0.11 to +0.45) | ±0.75 | ok |
| Commander not cast by turn 7 | 38.7% (30.4% to 47.6%), n=119 | 22.9% (22.1% to 23.7%), n=10000 | +15.7 pts (+7.4 pts to +24.8 pts) | - | info |
| Lands in play, turn 3 | 2.91 (2.86 to 2.96), n=120 | 2.94 (2.93 to 2.94), n=10000 | -0.03 (-0.08 to +0.02) | - | info |
| Lands in play, turn 5 | 4.53 (4.38 to 4.67), n=120 | 4.46 (4.44 to 4.48), n=10000 | +0.07 (-0.09 to +0.22) | ±0.6 | ok |
| Lands in play, turn 7 | 5.87 (5.64 to 6.11), n=119 | 5.54 (5.52 to 5.57), n=10000 | +0.33 (+0.09 to +0.57) | - | info |
| Games with a mulligan | 30.0% (22.5% to 38.7%), n=120 | 19.0% (18.2% to 19.8%), n=10000 | +11.0 pts (+3.5 pts to +19.8 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | 7.00, n=1 | ±0.00 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.17 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 15.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.07 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.33 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 11.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Forge equals goldfish.

### Shirei, Shizo's Caretaker

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.06 (4.88 to 5.25), n=108 | 4.72 (4.70 to 4.74), n=8962 | +0.35 (+0.16 to +0.54) | ±0.75 | ok |
| Commander not cast by turn 7 | 10.0% (5.8% to 16.7%), n=120 | 10.4% (9.8% to 11.0%), n=10000 | -0.4 pts (-4.6 pts to +6.3 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.83 to 2.94), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.04 (-0.10 to +0.02) | - | info |
| Lands in play, turn 5 | 4.53 (4.39 to 4.67), n=120 | 4.47 (4.45 to 4.48), n=10000 | +0.07 (-0.07 to +0.21) | ±0.6 | ok |
| Lands in play, turn 7 | 5.90 (5.68 to 6.11), n=119 | 5.64 (5.62 to 5.66), n=10000 | +0.26 (+0.04 to +0.48) | - | info |
| Games with a mulligan | 18.3% (12.4% to 26.2%), n=120 | 19.3% (18.5% to 20.1%), n=10000 | -1.0 pts (-6.9 pts to +6.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.75 (5.95 to 7.55), n=4 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.35 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 0.4 points.
- Lands in play, turn 3: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.07 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.26 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 1.0 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Tifa Lockhart

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 2.71 (2.50 to 2.91), n=117 | 2.04 (2.03 to 2.04), n=9999 | +0.67 (+0.47 to +0.88) | ±0.75 | ok |
| Commander not cast by turn 7 | 2.5% (0.9% to 7.1%), n=120 | 0.0% (0.0% to 0.1%), n=10000 | +2.5 pts (+0.8 pts to +7.1 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.88 to 3.02), n=120 | 3.25 (3.24 to 3.25), n=10000 | -0.30 (-0.37 to -0.23) | - | info |
| Lands in play, turn 5 | 4.66 (4.48 to 4.84), n=120 | 5.00 (4.98 to 5.02), n=10000 | -0.34 (-0.52 to -0.16) | ±0.6 | ok |
| Lands in play, turn 7 | 5.95 (5.65 to 6.25), n=119 | 6.30 (6.27 to 6.33), n=10000 | -0.35 (-0.65 to -0.05) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 19.6% (18.8% to 20.4%), n=10000 | +1.3 pts (-5.1 pts to +9.4 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.90 (6.67 to 7.13), n=10 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.67 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 2.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.30 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.34 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.35 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Krenko, Mob Boss

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.46 (4.24 to 4.68), n=102 | 4.00 (3.98 to 4.02), n=9584 | +0.46 (+0.23 to +0.68) | ±0.75 | ok |
| Commander not cast by turn 7 | 14.3% (9.1% to 21.7%), n=119 | 4.2% (3.8% to 4.6%), n=10000 | +10.1 pts (+4.9 pts to +17.5 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.85 to 2.95), n=120 | 2.91 (2.91 to 2.92), n=10000 | -0.01 (-0.07 to +0.04) | - | info |
| Lands in play, turn 5 | 4.33 (4.17 to 4.49), n=119 | 4.39 (4.37 to 4.41), n=10000 | -0.06 (-0.22 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 5.26 (5.04 to 5.49), n=118 | 5.45 (5.42 to 5.47), n=10000 | -0.19 (-0.41 to +0.04) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | +1.9 pts (-4.6 pts to +10.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.86 (6.51 to 7.21), n=7 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.46 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 10.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.19 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Urza, Lord High Artificer

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.88 (3.62 to 4.13), n=105 | 3.75 (3.73 to 3.77), n=9698 | +0.12 (-0.13 to +0.38) | ±0.75 | ok |
| Commander not cast by turn 7 | 12.5% (7.7% to 19.6%), n=120 | 3.0% (2.7% to 3.4%), n=10000 | +9.5 pts (+4.7 pts to +16.6 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.84 to 2.95), n=120 | 2.93 (2.92 to 2.93), n=10000 | -0.04 (-0.09 to +0.02) | - | info |
| Lands in play, turn 5 | 4.54 (4.40 to 4.68), n=120 | 4.47 (4.46 to 4.49), n=10000 | +0.07 (-0.07 to +0.21) | ±0.6 | ok |
| Lands in play, turn 7 | 6.04 (5.82 to 6.26), n=120 | 5.72 (5.70 to 5.74), n=10000 | +0.32 (+0.10 to +0.54) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 18.0% (17.3% to 18.8%), n=10000 | +8.7 pts (+1.5 pts to +17.2 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.12 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 9.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.07 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.32 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 8.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Giada, Font of Hope

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 2.27 (2.13 to 2.42), n=120 | 2.02 (2.01 to 2.02), n=9999 | +0.26 (+0.11 to +0.41) | ±0.75 | ok |
| Commander not cast by turn 7 | 0.0% (0.0% to 3.1%), n=120 | 0.0% (0.0% to 0.1%), n=10000 | -0.0 pts (-0.1 pts to +3.1 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.84 to 2.95), n=120 | 2.92 (2.91 to 2.93), n=10000 | -0.03 (-0.09 to +0.03) | - | info |
| Lands in play, turn 5 | 4.42 (4.27 to 4.57), n=120 | 4.46 (4.44 to 4.48), n=10000 | -0.04 (-0.20 to +0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 5.80 (5.58 to 6.02), n=120 | 5.65 (5.63 to 5.68), n=10000 | +0.15 (-0.07 to +0.36) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 19.2% (18.5% to 20.0%), n=10000 | +2.4 pts (-4.0 pts to +10.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.26 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 0.0 points.
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.15 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Lathril, Blade of the Elves

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.04 (4.78 to 5.29), n=82 | 3.95 (3.92 to 3.97), n=9026 | +1.09 (+0.84 to +1.34) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 31.7% (24.0% to 40.4%), n=120 | 9.7% (9.2% to 10.3%), n=10000 | +21.9 pts (+14.3 pts to +30.7 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.82 to 2.95), n=120 | 2.91 (2.91 to 2.92), n=10000 | -0.03 (-0.09 to +0.03) | - | info |
| Lands in play, turn 5 | 4.42 (4.26 to 4.57), n=120 | 4.37 (4.36 to 4.39), n=10000 | +0.04 (-0.11 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 5.75 (5.51 to 5.99), n=120 | 5.42 (5.39 to 5.44), n=10000 | +0.33 (+0.09 to +0.58) | - | info |
| Games with a mulligan | 25.8% (18.8% to 34.3%), n=120 | 19.8% (19.0% to 20.5%), n=10000 | +6.1 pts (-1.0 pts to +14.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.09 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 21.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.04 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.33 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Valgavoth, Harrower of Souls

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.47 (4.25 to 4.68), n=113 | 3.75 (3.73 to 3.77), n=9713 | +0.72 (+0.50 to +0.93) | ±0.75 | ok |
| Commander not cast by turn 7 | 5.8% (2.9% to 11.6%), n=120 | 2.9% (2.6% to 3.2%), n=10000 | +3.0 pts (-0.0 pts to +8.7 pts) | - | info |
| Lands in play, turn 3 | 2.94 (2.90 to 2.98), n=120 | 2.92 (2.92 to 2.93), n=10000 | +0.02 (-0.02 to +0.06) | - | info |
| Lands in play, turn 5 | 4.54 (4.42 to 4.67), n=120 | 4.50 (4.48 to 4.51), n=10000 | +0.04 (-0.08 to +0.17) | ±0.6 | ok |
| Lands in play, turn 7 | 6.08 (5.89 to 6.28), n=120 | 5.78 (5.76 to 5.80), n=10000 | +0.30 (+0.10 to +0.50) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 19.3% (18.5% to 20.1%), n=10000 | -0.1 pts (-6.2 pts to +7.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.72 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 3.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.04 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.30 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 0.1 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Bello, Bard of the Brambles

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.00 (2.89 to 3.11), n=117 | 2.95 (2.94 to 2.96), n=9955 | +0.05 (-0.06 to +0.16) | ±0.75 | ok |
| Commander not cast by turn 7 | 2.5% (0.9% to 7.1%), n=120 | 0.4% (0.3% to 0.6%), n=10000 | +2.1 pts (+0.4 pts to +6.6 pts) | - | info |
| Lands in play, turn 3 | 3.00 (2.93 to 3.07), n=120 | 3.11 (3.10 to 3.12), n=10000 | -0.11 (-0.18 to -0.04) | - | info |
| Lands in play, turn 5 | 4.59 (4.43 to 4.75), n=120 | 4.76 (4.74 to 4.77), n=10000 | -0.16 (-0.33 to -0.00) | ±0.6 | ok |
| Lands in play, turn 7 | 6.30 (6.08 to 6.52), n=120 | 6.02 (6.00 to 6.05), n=10000 | +0.28 (+0.06 to +0.49) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 20.1% (19.4% to 20.9%), n=10000 | +1.5 pts (-5.0 pts to +9.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=4 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.05 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 2.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.11 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.16 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.28 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Yuriko, the Tiger's Shadow

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.58 (4.07 to 5.09), n=38 | 3.13 (3.11 to 3.14), n=9736 | +1.45 (+0.94 to +1.96) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 68.3% (59.6% to 76.0%), n=120 | 2.6% (2.3% to 3.0%), n=10000 | +65.7 pts (+56.9 pts to +73.3 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 2.93 (2.92 to 2.93), n=10000 | +0.02 (-0.02 to +0.06) | - | info |
| Lands in play, turn 5 | 4.78 (4.66 to 4.89), n=120 | 4.47 (4.46 to 4.49), n=10000 | +0.30 (+0.19 to +0.42) | ±0.6 | ok |
| Lands in play, turn 7 | 6.50 (6.32 to 6.67), n=117 | 5.65 (5.63 to 5.67), n=10000 | +0.85 (+0.67 to +1.02) | - | info |
| Games with a mulligan | 33.3% (25.5% to 42.2%), n=120 | 17.7% (16.9% to 18.4%), n=10000 | +15.7 pts (+7.8 pts to +24.5 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 6.67 (6.28 to 7.05), n=9 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.45 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 65.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.30 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.85 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 15.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Hakbal of the Surging Soul

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.10 (4.85 to 5.36), n=98 | 3.96 (3.94 to 3.98), n=9246 | +1.14 (+0.89 to +1.40) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 18.3% (12.4% to 26.2%), n=120 | 7.5% (7.0% to 8.1%), n=10000 | +10.8 pts (+4.9 pts to +18.7 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.89 to 3.01), n=120 | 3.05 (3.04 to 3.06), n=10000 | -0.10 (-0.16 to -0.04) | - | info |
| Lands in play, turn 5 | 4.45 (4.31 to 4.59), n=120 | 4.62 (4.60 to 4.64), n=10000 | -0.17 (-0.32 to -0.03) | ±0.6 | ok |
| Lands in play, turn 7 | 5.85 (5.64 to 6.06), n=120 | 5.82 (5.79 to 5.84), n=10000 | +0.03 (-0.18 to +0.25) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 19.5% (18.7% to 20.2%), n=10000 | +4.7 pts (-2.1 pts to +13.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.14 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 10.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.10 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.17 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Vivi Ornitier

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.68 (3.44 to 3.91), n=114 | 3.02 (3.01 to 3.04), n=9892 | +0.65 (+0.42 to +0.88) | ±0.75 | ok |
| Commander not cast by turn 7 | 5.0% (2.3% to 10.5%), n=120 | 1.1% (0.9% to 1.3%), n=10000 | +3.9 pts (+1.2 pts to +9.4 pts) | - | info |
| Lands in play, turn 3 | 2.91 (2.85 to 2.97), n=120 | 2.93 (2.92 to 2.94), n=10000 | -0.02 (-0.08 to +0.04) | - | info |
| Lands in play, turn 5 | 4.47 (4.32 to 4.63), n=120 | 4.50 (4.48 to 4.52), n=10000 | -0.03 (-0.18 to +0.13) | ±0.6 | ok |
| Lands in play, turn 7 | 5.78 (5.54 to 6.01), n=120 | 5.74 (5.71 to 5.76), n=10000 | +0.04 (-0.20 to +0.28) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 18.0% (17.2% to 18.8%), n=10000 | +2.8 pts (-3.5 pts to +11.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | 6.38 (6.30 to 6.46), n=284 | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.65 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 3.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.02 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.04 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Teysa Karlov

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.95 (4.71 to 5.18), n=95 | 3.98 (3.96 to 4.00), n=9192 | +0.97 (+0.73 to +1.21) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 20.8% (14.5% to 28.9%), n=120 | 8.1% (7.6% to 8.6%), n=10000 | +12.8 pts (+6.4 pts to +20.9 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 2.92 (2.92 to 2.92), n=10000 | +0.03 (-0.01 to +0.07) | - | info |
| Lands in play, turn 5 | 4.40 (4.25 to 4.55), n=120 | 4.44 (4.42 to 4.46), n=10000 | -0.04 (-0.19 to +0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 5.70 (5.48 to 5.92), n=120 | 5.55 (5.52 to 5.57), n=10000 | +0.15 (-0.07 to +0.37) | - | info |
| Games with a mulligan | 17.5% (11.7% to 25.3%), n=120 | 19.6% (18.8% to 20.4%), n=10000 | -2.1 pts (-7.9 pts to +5.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | 6.31 (6.16 to 6.47), n=115 | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.97 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 12.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.15 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 2.1 points; within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Sythis, Harvest's Hand

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.71 (3.40 to 4.02), n=112 | 2.20 (2.19 to 2.22), n=9872 | +1.51 (+1.20 to +1.82) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 6.7% (3.4% to 12.6%), n=120 | 1.3% (1.1% to 1.5%), n=10000 | +5.4 pts (+2.1 pts to +11.3 pts) | - | info |
| Lands in play, turn 3 | 3.05 (2.97 to 3.13), n=120 | 3.00 (2.99 to 3.01), n=10000 | +0.05 (-0.04 to +0.13) | - | info |
| Lands in play, turn 5 | 4.78 (4.60 to 4.95), n=120 | 4.45 (4.43 to 4.47), n=10000 | +0.32 (+0.14 to +0.50) | ±0.6 | ok |
| Lands in play, turn 7 | 6.92 (6.62 to 7.22), n=120 | 5.52 (5.49 to 5.55), n=10000 | +1.40 (+1.10 to +1.70) | - | info |
| Games with a mulligan | 32.5% (24.8% to 41.3%), n=120 | 19.1% (18.3% to 19.9%), n=10000 | +13.4 pts (+5.6 pts to +22.2 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.51 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 5.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.05 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.32 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 1.40 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 13.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Arabella, Abandoned Doll

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.14 (3.82 to 4.45), n=110 | 2.33 (2.31 to 2.35), n=9816 | +1.81 (+1.49 to +2.12) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 8.3% (4.6% to 14.7%), n=120 | 1.8% (1.6% to 2.1%), n=10000 | +6.5 pts (+2.7 pts to +12.8 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.52 (4.38 to 4.65), n=120 | 4.50 (4.48 to 4.51), n=10000 | +0.02 (-0.12 to +0.16) | ±0.6 | ok |
| Lands in play, turn 7 | 5.83 (5.59 to 6.06), n=115 | 5.63 (5.61 to 5.66), n=10000 | +0.19 (-0.04 to +0.43) | - | info |
| Games with a mulligan | 18.3% (12.4% to 26.2%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | -1.4 pts (-7.4 pts to +6.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.80 (6.63 to 6.97), n=25 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.81 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 6.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.02 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.19 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 1.4 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Shorikai, Genesis Engine

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.10 (4.86 to 5.35), n=88 | 3.70 (3.68 to 3.72), n=9738 | +1.40 (+1.16 to +1.65) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 26.7% (19.6% to 35.2%), n=120 | 2.6% (2.3% to 3.0%), n=10000 | +24.0 pts (+16.9 pts to +32.6 pts) | - | info |
| Lands in play, turn 3 | 2.86 (2.79 to 2.93), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.06 (-0.13 to +0.01) | - | info |
| Lands in play, turn 5 | 4.43 (4.27 to 4.59), n=120 | 4.49 (4.48 to 4.51), n=10000 | -0.06 (-0.22 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 5.82 (5.60 to 6.03), n=120 | 5.72 (5.70 to 5.74), n=10000 | +0.10 (-0.12 to +0.31) | - | info |
| Games with a mulligan | 17.5% (11.7% to 25.3%), n=120 | 19.4% (18.6% to 20.2%), n=10000 | -1.9 pts (-7.7 pts to +5.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.40 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 24.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.10 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 1.9 points; within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Hearthhull, the Worldseed

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.58 (5.30 to 5.86), n=69 | 4.18 (4.16 to 4.21), n=8229 | +1.40 (+1.11 to +1.68) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 41.5% (33.0% to 50.5%), n=118 | 17.7% (17.0% to 18.5%), n=10000 | +23.8 pts (+15.3 pts to +32.9 pts) | - | info |
| Lands in play, turn 3 | 3.08 (2.98 to 3.18), n=120 | 3.42 (3.41 to 3.43), n=10000 | -0.33 (-0.43 to -0.23) | - | info |
| Lands in play, turn 5 | 5.17 (4.88 to 5.47), n=120 | 5.15 (5.12 to 5.18), n=10000 | +0.03 (-0.27 to +0.32) | ±0.6 | ok |
| Lands in play, turn 7 | 7.69 (7.13 to 8.26), n=117 | 6.38 (6.32 to 6.44), n=10000 | +1.31 (+0.74 to +1.88) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 19.4% (18.6% to 20.2%), n=10000 | +2.3 pts (-4.2 pts to +10.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.00 (-6.71 to 18.71), n=2 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.40 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 23.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.33 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.03 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 1.31 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Teval, the Balanced Scale

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.42 (4.23 to 4.62), n=106 | 3.98 (3.96 to 4.00), n=9202 | +0.44 (+0.25 to +0.64) | ±0.75 | ok |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 8.0% (7.5% to 8.5%), n=10000 | +3.7 pts (-0.9 pts to +10.7 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.90 to 3.00), n=120 | 3.26 (3.25 to 3.26), n=10000 | -0.31 (-0.35 to -0.26) | - | info |
| Lands in play, turn 5 | 4.56 (4.41 to 4.71), n=120 | 4.93 (4.91 to 4.95), n=10000 | -0.37 (-0.52 to -0.22) | ±0.6 | ok |
| Lands in play, turn 7 | 6.19 (5.91 to 6.48), n=120 | 6.17 (6.14 to 6.20), n=10000 | +0.02 (-0.27 to +0.31) | - | info |
| Games with a mulligan | 35.8% (27.8% to 44.7%), n=120 | 20.0% (19.2% to 20.8%), n=10000 | +15.8 pts (+7.8 pts to +24.8 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.44 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 3.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.31 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.37 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 15.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Sauron, the Dark Lord

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.87 (5.69 to 6.05), n=93 | 5.18 (5.16 to 5.20), n=8330 | +0.69 (+0.51 to +0.87) | ±0.75 | ok |
| Commander not cast by turn 7 | 22.5% (15.9% to 30.8%), n=120 | 16.7% (16.0% to 17.4%), n=10000 | +5.8 pts (-0.8 pts to +14.1 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.37 (4.21 to 4.52), n=120 | 4.41 (4.39 to 4.42), n=10000 | -0.04 (-0.19 to +0.12) | ±0.6 | ok |
| Lands in play, turn 7 | 5.58 (5.36 to 5.79), n=120 | 5.47 (5.45 to 5.50), n=10000 | +0.10 (-0.11 to +0.31) | - | info |
| Games with a mulligan | 30.0% (22.5% to 38.7%), n=120 | 19.9% (19.2% to 20.7%), n=10000 | +10.1 pts (+2.5 pts to +18.8 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.69 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 5.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.10 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 10.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Miirym, Sentinel Wyrm

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.62 (5.43 to 5.81), n=90 | 5.24 (5.22 to 5.26), n=7912 | +0.38 (+0.19 to +0.57) | ±0.75 | ok |
| Commander not cast by turn 7 | 25.0% (18.1% to 33.4%), n=120 | 20.9% (20.1% to 21.7%), n=10000 | +4.1 pts (-2.8 pts to +12.6 pts) | - | info |
| Lands in play, turn 3 | 2.94 (2.90 to 2.98), n=120 | 3.37 (3.36 to 3.37), n=10000 | -0.42 (-0.47 to -0.38) | - | info |
| Lands in play, turn 5 | 4.48 (4.34 to 4.63), n=120 | 5.15 (5.13 to 5.16), n=10000 | -0.66 (-0.81 to -0.52) | ±0.6 | inconclusive (if it holds: harness) |
| Lands in play, turn 7 | 5.82 (5.59 to 6.06), n=119 | 6.52 (6.49 to 6.54), n=10000 | -0.69 (-0.93 to -0.46) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 19.1% (18.4% to 19.9%), n=10000 | +7.5 pts (+0.4 pts to +16.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.94 (6.80 to 7.07), n=16 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.38 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 4.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.42 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.66 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.69 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 7.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### The Necrobloom

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.80 (4.58 to 5.03), n=106 | 3.95 (3.93 to 3.98), n=9033 | +0.85 (+0.62 to +1.07) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 9.7% (9.1% to 10.3%), n=10000 | +2.0 pts (-2.6 pts to +9.0 pts) | - | info |
| Lands in play, turn 3 | 2.96 (2.86 to 3.06), n=120 | 3.57 (3.56 to 3.58), n=10000 | -0.61 (-0.71 to -0.51) | - | info |
| Lands in play, turn 5 | 4.68 (4.46 to 4.90), n=120 | 5.40 (5.37 to 5.42), n=10000 | -0.71 (-0.94 to -0.49) | ±0.6 | inconclusive (if it holds: harness) |
| Lands in play, turn 7 | 6.83 (6.41 to 7.26), n=120 | 6.65 (6.60 to 6.69), n=10000 | +0.19 (-0.24 to +0.61) | - | info |
| Games with a mulligan | 46.7% (38.0% to 55.6%), n=120 | 19.0% (18.3% to 19.8%), n=10000 | +27.6 pts (+18.9 pts to +36.5 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.85 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 2.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.61 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.71 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.19 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 27.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Edgar Markov

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.47 (5.19 to 5.75), n=74 | 5.65 (5.63 to 5.67), n=6481 | -0.18 (-0.46 to +0.10) | ±0.75 | ok |
| Commander not cast by turn 7 | 38.3% (30.1% to 47.3%), n=120 | 35.2% (34.3% to 36.1%), n=10000 | +3.1 pts (-5.1 pts to +12.1 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.91 (2.91 to 2.92), n=10000 | +0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.40 (4.25 to 4.55), n=120 | 4.37 (4.36 to 4.39), n=10000 | +0.03 (-0.12 to +0.18) | ±0.6 | ok |
| Lands in play, turn 7 | 5.58 (5.35 to 5.81), n=116 | 5.46 (5.44 to 5.49), n=10000 | +0.12 (-0.12 to +0.35) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | -0.6 pts (-6.7 pts to +7.4 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.44 (5.89 to 7.00), n=9 | 5.99 (5.93 to 6.05), n=824 | +0.45 (-0.11 to +1.02) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge faster by 0.18 turns; within tolerance.
- Commander not cast by turn 7: Forge higher by 3.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.00 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.03 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.12 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 0.6 points; within tolerance.
- Win turn (won by turn 7): Forge slower by 0.45 turns (expected direction: the Forge AI is not an optimal pilot).

### Pantlaza, Sun-Favored

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.47 (5.24 to 5.70), n=83 | 4.64 (4.62 to 4.66), n=8642 | +0.83 (+0.60 to +1.06) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 30.8% (23.3% to 39.6%), n=120 | 13.6% (12.9% to 14.3%), n=10000 | +17.3 pts (+9.7 pts to +26.0 pts) | - | info |
| Lands in play, turn 3 | 3.02 (2.96 to 3.09), n=120 | 3.45 (3.45 to 3.46), n=10000 | -0.43 (-0.49 to -0.36) | - | info |
| Lands in play, turn 5 | 4.58 (4.43 to 4.74), n=118 | 5.10 (5.09 to 5.12), n=10000 | -0.52 (-0.68 to -0.36) | ±0.6 | ok |
| Lands in play, turn 7 | 5.96 (5.73 to 6.20), n=113 | 6.39 (6.37 to 6.42), n=10000 | -0.43 (-0.67 to -0.19) | - | info |
| Games with a mulligan | 36.7% (28.6% to 45.6%), n=120 | 19.2% (18.4% to 20.0%), n=10000 | +17.5 pts (+9.4 pts to +26.4 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 6.28 (5.74 to 6.81), n=18 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.83 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 17.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.43 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.52 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.43 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 17.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Y'shtola, Night's Blessed

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.86 (4.63 to 5.10), n=108 | 3.82 (3.81 to 3.84), n=9734 | +1.04 (+0.80 to +1.28) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 10.0% (5.8% to 16.7%), n=120 | 2.7% (2.4% to 3.0%), n=10000 | +7.3 pts (+3.1 pts to +14.0 pts) | - | info |
| Lands in play, turn 3 | 2.97 (2.93 to 3.00), n=120 | 2.93 (2.93 to 2.93), n=10000 | +0.04 (+0.00 to +0.07) | - | info |
| Lands in play, turn 5 | 4.68 (4.57 to 4.80), n=120 | 4.55 (4.54 to 4.56), n=10000 | +0.13 (+0.02 to +0.25) | ±0.6 | ok |
| Lands in play, turn 7 | 6.28 (6.11 to 6.46), n=120 | 5.92 (5.90 to 5.94), n=10000 | +0.37 (+0.19 to +0.54) | - | info |
| Games with a mulligan | 30.0% (22.5% to 38.7%), n=120 | 18.5% (17.7% to 19.3%), n=10000 | +11.5 pts (+4.0 pts to +20.3 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=2 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.04 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 7.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.04 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.13 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.37 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 11.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Ms. Bumbleflower

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.54 (4.32 to 4.75), n=112 | 3.83 (3.81 to 3.84), n=9692 | +0.71 (+0.49 to +0.93) | ±0.75 | ok |
| Commander not cast by turn 7 | 6.7% (3.4% to 12.6%), n=120 | 3.1% (2.8% to 3.4%), n=10000 | +3.6 pts (+0.3 pts to +9.5 pts) | - | info |
| Lands in play, turn 3 | 2.97 (2.93 to 3.01), n=120 | 3.14 (3.13 to 3.14), n=10000 | -0.17 (-0.21 to -0.13) | - | info |
| Lands in play, turn 5 | 4.65 (4.51 to 4.79), n=120 | 4.78 (4.77 to 4.80), n=10000 | -0.13 (-0.27 to +0.01) | ±0.6 | ok |
| Lands in play, turn 7 | 6.29 (6.08 to 6.50), n=120 | 6.09 (6.06 to 6.11), n=10000 | +0.20 (-0.01 to +0.42) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 20.1% (19.3% to 20.9%), n=10000 | +6.5 pts (-0.6 pts to +15.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.71 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 3.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.17 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.20 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Kilo, Apogee Mind

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.10 (3.87 to 4.33), n=107 | 3.76 (3.74 to 3.79), n=8650 | +0.34 (+0.11 to +0.57) | ±0.75 | ok |
| Commander not cast by turn 7 | 10.8% (6.4% to 17.7%), n=120 | 13.5% (12.8% to 14.2%), n=10000 | -2.7 pts (-7.1 pts to +4.2 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.89 to 2.98), n=120 | 2.92 (2.92 to 2.93), n=10000 | +0.01 (-0.03 to +0.06) | - | info |
| Lands in play, turn 5 | 4.40 (4.25 to 4.55), n=120 | 4.45 (4.44 to 4.47), n=10000 | -0.05 (-0.20 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 5.67 (5.46 to 5.89), n=119 | 5.62 (5.60 to 5.65), n=10000 | +0.05 (-0.17 to +0.27) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | +2.7 pts (-3.9 pts to +11.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.34 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 2.7 points.
- Lands in play, turn 3: Forge more by 0.01 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.05 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Atraxa, Praetors' Voice

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.58 (4.37 to 4.80), n=101 | 4.08 (4.06 to 4.10), n=9419 | +0.50 (+0.28 to +0.72) | ±0.75 | ok |
| Commander not cast by turn 7 | 15.8% (10.4% to 23.4%), n=120 | 5.8% (5.4% to 6.3%), n=10000 | +10.0 pts (+4.5 pts to +17.6 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.89 to 2.98), n=120 | 3.19 (3.19 to 3.20), n=10000 | -0.26 (-0.30 to -0.21) | - | info |
| Lands in play, turn 5 | 4.52 (4.37 to 4.66), n=120 | 4.92 (4.90 to 4.94), n=10000 | -0.40 (-0.55 to -0.26) | ±0.6 | ok |
| Lands in play, turn 7 | 5.73 (5.50 to 5.95), n=118 | 6.33 (6.31 to 6.36), n=10000 | -0.61 (-0.83 to -0.38) | - | info |
| Games with a mulligan | 20.0% (13.8% to 28.0%), n=120 | 19.9% (19.1% to 20.7%), n=10000 | +0.1 pts (-6.1 pts to +8.2 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.75 (6.36 to 7.14), n=8 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.50 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 10.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.26 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.40 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.61 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Breya, Etherium Shaper

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.14 (4.88 to 5.40), n=79 | 4.54 (4.51 to 4.57), n=7719 | +0.60 (+0.34 to +0.86) | ±0.75 | ok |
| Commander not cast by turn 7 | 34.2% (26.3% to 43.0%), n=120 | 22.8% (22.0% to 23.6%), n=10000 | +11.4 pts (+3.4 pts to +20.3 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.85 to 2.95), n=120 | 2.96 (2.96 to 2.97), n=10000 | -0.06 (-0.12 to -0.01) | - | info |
| Lands in play, turn 5 | 4.58 (4.44 to 4.71), n=120 | 4.65 (4.63 to 4.66), n=10000 | -0.07 (-0.21 to +0.07) | ±0.6 | ok |
| Lands in play, turn 7 | 6.05 (5.82 to 6.28), n=119 | 6.02 (5.99 to 6.04), n=10000 | +0.03 (-0.19 to +0.26) | - | info |
| Games with a mulligan | 15.0% (9.7% to 22.5%), n=120 | 16.3% (15.6% to 17.1%), n=10000 | -1.3 pts (-6.7 pts to +6.2 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.50 (0.15 to 12.85), n=2 | 6.23 (6.06 to 6.40), n=125 | +0.27 (-6.18 to +6.71) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.60 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 11.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.07 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 1.3 points; within tolerance.
- Win turn (won by turn 7): Forge slower by 0.27 turns (expected direction: the Forge AI is not an optimal pilot).

### Aragorn, the Uniter

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.83 (4.58 to 5.07), n=93 | 3.93 (3.91 to 3.95), n=9367 | +0.90 (+0.65 to +1.14) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 22.5% (15.9% to 30.8%), n=120 | 6.3% (5.9% to 6.8%), n=10000 | +16.2 pts (+9.6 pts to +24.4 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 3.28 (3.28 to 3.28), n=10000 | -0.33 (-0.37 to -0.29) | - | info |
| Lands in play, turn 5 | 4.55 (4.41 to 4.69), n=120 | 5.10 (5.09 to 5.12), n=10000 | -0.55 (-0.69 to -0.42) | ±0.6 | ok |
| Lands in play, turn 7 | 5.89 (5.68 to 6.10), n=120 | 6.55 (6.53 to 6.57), n=10000 | -0.66 (-0.87 to -0.45) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 14.6% (13.9% to 15.3%), n=10000 | +7.1 pts (+0.6 pts to +15.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.90 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 16.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.33 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.55 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.66 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 7.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### The Ur-Dragon

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 6.10 (5.89 to 6.31), n=60 | 6.50 (6.47 to 6.53), n=1867 | -0.40 (-0.61 to -0.18) | ±0.75 | ok |
| Commander not cast by turn 7 | 49.6% (40.8% to 58.4%), n=119 | 81.3% (80.6% to 82.1%), n=10000 | -31.8 pts (-40.6 pts to -22.9 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 3.25 (3.25 to 3.26), n=10000 | -0.34 (-0.39 to -0.29) | - | info |
| Lands in play, turn 5 | 4.45 (4.29 to 4.61), n=120 | 4.94 (4.92 to 4.96), n=10000 | -0.49 (-0.65 to -0.33) | ±0.6 | ok |
| Lands in play, turn 7 | 5.91 (5.67 to 6.14), n=119 | 6.18 (6.15 to 6.20), n=10000 | -0.27 (-0.51 to -0.03) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 20.2% (19.4% to 21.0%), n=10000 | +4.0 pts (-2.9 pts to +12.4 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=5 | 6.55 (6.40 to 6.69), n=77 | +0.45 (+0.31 to +0.60) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge faster by 0.40 turns; within tolerance.
- Commander not cast by turn 7: Forge lower by 31.8 points.
- Lands in play, turn 3: Forge fewer by 0.34 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.49 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.27 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.45 turns (expected direction: the Forge AI is not an optimal pilot).

Forge output: 720 files in /home/runner/work/_temp/shards; 3600 calibration games used, 0 skipped. Goldfish: 10000 games per deck, seed 1, 7 turns, 3 opponents.

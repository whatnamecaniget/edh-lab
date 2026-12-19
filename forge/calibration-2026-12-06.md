## Goldfish vs Forge

Forge plays each deck against three do-nothing decks; goldfish plays the same deck alone. Turns are the deck's own turns. Delta is Forge minus goldfish: positive turns mean Forge is slower, which is expected (the Forge AI is not an optimal pilot). The verdict is the pooled table: a deck's own rows are noisy at ~40 games and only informational. A miss (the delta's 95% interval wholly outside the tolerance) does not fail CI; it names the side to check first. Inconclusive: past the tolerance but within noise.

### Verdict: all decks pooled

Status: **ok**. 29 decks, 3480 Forge games. Per metric: the mean of the decks' deltas (each deck weighs the same), with a 95% interval over decks; a miss when that whole interval lies outside the tolerance.

| Metric | Decks | Forge mean (95% CI over decks) | Goldfish mean (95% CI over decks) | Mean delta F-G (95% CI over decks) | Tolerance | Result |
| --- | ---: | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 29 | 4.73 (4.44 to 5.03), n=2759 | 4.04 (3.65 to 4.42), n=256147 | +0.70 (+0.51 to +0.89) | ±0.75 | ok |
| Commander not cast by turn 7 | 29 | 20.6% (14.7% to 26.5%), n=3476 | 11.7% (5.6% to 17.8%), n=290000 | +9.0 pts (+3.4 pts to +14.5 pts) | - | info |
| Lands in play, turn 3 | 29 | 2.93 (2.91 to 2.96), n=3480 | 3.07 (2.99 to 3.14), n=290000 | -0.13 (-0.20 to -0.07) | - | info |
| Lands in play, turn 5 | 29 | 4.53 (4.46 to 4.59), n=3480 | 4.67 (4.56 to 4.78), n=290000 | -0.15 (-0.25 to -0.05) | ±0.6 | ok |
| Lands in play, turn 7 | 29 | 5.99 (5.82 to 6.15), n=3450 | 5.89 (5.75 to 6.04), n=290000 | +0.09 (-0.08 to +0.27) | - | info |
| Games with a mulligan | 29 | 25.3% (22.1% to 28.6%), n=3480 | 18.9% (18.5% to 19.4%), n=290000 | +6.4 pts (+3.1 pts to +9.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 5 | 6.87 (6.60 to 7.14), n=20 | 6.36 (5.88 to 6.85), n=1112 | +0.50 (+0.14 to +0.87) | - | info |

- Commander cast turn (cast by turn 7): Forge slower by 0.70 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 9.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.15 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.09 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.50 turns (expected direction: the Forge AI is not an optimal pilot).

Left out of the pooled verdict (harness-excluded): Anti-Venom, Horrifying Healer (Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one).

### Forge run

- Own turn 7 reached: **99.2%** of games (3570 of 3600); won before it: 26; stopped by the clock before it: 4.
- Clock stops: 161 (4.5%); draws: 5.
- Own turns taken: median 10 (p10 8, p90 14).
- Forge ms per game: mean 14.7 s, median 10.5 s, p90 28.3 s.

### Per deck (informational)

| Deck | Forge games | Status | Misses |
| --- | ---: | --- | --- |
| Zhulodok, Void Gorger | 120 | ok | - |
| Shirei, Shizo's Caretaker | 120 | ok | - |
| Tifa Lockhart | 120 | ok | - |
| Krenko, Mob Boss | 120 | ok | - |
| Urza, Lord High Artificer | 120 | ok | - |
| Anti-Venom, Horrifying Healer | 120 | harness-excluded: Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one | - |
| Lathril, Blade of the Elves | 120 | inconclusive | - |
| Valgavoth, Harrower of Souls | 120 | inconclusive | - |
| Bello, Bard of the Brambles | 120 | ok | - |
| Yuriko, the Tiger's Shadow | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Hakbal of the Surging Soul | 120 | inconclusive | - |
| Vivi Ornitier | 120 | ok | - |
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
| Atraxa, Praetors' Voice | 120 | inconclusive | - |
| Breya, Etherium Shaper | 120 | inconclusive | - |
| Aragorn, the Uniter | 120 | inconclusive | - |
| The Ur-Dragon | 120 | ok | - |

### Zhulodok, Void Gorger

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.23 (4.96 to 5.50), n=86 | 5.01 (4.99 to 5.04), n=7765 | +0.22 (-0.05 to +0.49) | ±0.75 | ok |
| Commander not cast by turn 7 | 28.3% (21.0% to 37.0%), n=120 | 22.4% (21.5% to 23.2%), n=10000 | +6.0 pts (-1.4 pts to +14.7 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.83 to 2.94), n=120 | 2.94 (2.93 to 2.95), n=10000 | -0.06 (-0.11 to +0.00) | - | info |
| Lands in play, turn 5 | 4.47 (4.32 to 4.61), n=120 | 4.46 (4.44 to 4.47), n=10000 | +0.01 (-0.14 to +0.16) | ±0.6 | ok |
| Lands in play, turn 7 | 5.75 (5.52 to 5.98), n=120 | 5.55 (5.53 to 5.58), n=10000 | +0.20 (-0.03 to +0.43) | - | info |
| Games with a mulligan | 29.2% (21.8% to 37.8%), n=120 | 19.8% (19.0% to 20.5%), n=10000 | +9.4 pts (+2.0 pts to +18.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=2 | 7.00 (7.00 to 7.00), n=2 | ±0.00 (±0.00 to ±0.00) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.22 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 6.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.01 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.20 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 9.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge equals goldfish.

### Shirei, Shizo's Caretaker

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.18 (4.98 to 5.39), n=99 | 4.94 (4.92 to 4.96), n=8509 | +0.24 (+0.04 to +0.45) | ±0.75 | ok |
| Commander not cast by turn 7 | 17.5% (11.7% to 25.3%), n=120 | 14.9% (14.2% to 15.6%), n=10000 | +2.6 pts (-3.2 pts to +10.4 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.92 (2.91 to 2.93), n=10000 | -0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.38 (4.23 to 4.54), n=120 | 4.46 (4.44 to 4.48), n=10000 | -0.08 (-0.23 to +0.08) | ±0.6 | ok |
| Lands in play, turn 7 | 5.69 (5.45 to 5.93), n=119 | 5.62 (5.59 to 5.64), n=10000 | +0.07 (-0.17 to +0.31) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 18.9% (18.1% to 19.6%), n=10000 | +0.3 pts (-5.8 pts to +8.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.24 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 2.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.08 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.07 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Tifa Lockhart

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 2.72 (2.49 to 2.94), n=116 | 2.04 (2.03 to 2.04), n=9998 | +0.68 (+0.46 to +0.90) | ±0.75 | ok |
| Commander not cast by turn 7 | 3.3% (1.3% to 8.3%), n=120 | 0.0% (0.0% to 0.1%), n=10000 | +3.3 pts (+1.3 pts to +8.2 pts) | - | info |
| Lands in play, turn 3 | 3.01 (2.93 to 3.09), n=120 | 3.26 (3.26 to 3.27), n=10000 | -0.26 (-0.34 to -0.18) | - | info |
| Lands in play, turn 5 | 4.90 (4.67 to 5.13), n=120 | 5.02 (5.00 to 5.05), n=10000 | -0.12 (-0.35 to +0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 6.60 (6.21 to 7.00), n=118 | 6.30 (6.25 to 6.34), n=10000 | +0.31 (-0.09 to +0.70) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 19.1% (18.4% to 19.9%), n=10000 | +1.7 pts (-4.7 pts to +9.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.89 (6.74 to 7.05), n=19 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.68 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 3.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.26 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.12 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.31 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.7 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Krenko, Mob Boss

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.41 (4.18 to 4.64), n=109 | 4.02 (4.00 to 4.04), n=9580 | +0.39 (+0.16 to +0.62) | ±0.75 | ok |
| Commander not cast by turn 7 | 9.2% (5.2% to 15.7%), n=120 | 4.2% (3.8% to 4.6%), n=10000 | +5.0 pts (+1.0 pts to +11.5 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.85 to 2.95), n=120 | 2.91 (2.91 to 2.92), n=10000 | -0.01 (-0.07 to +0.04) | - | info |
| Lands in play, turn 5 | 4.31 (4.15 to 4.47), n=120 | 4.39 (4.37 to 4.41), n=10000 | -0.08 (-0.24 to +0.08) | ±0.6 | ok |
| Lands in play, turn 7 | 5.47 (5.24 to 5.69), n=116 | 5.45 (5.42 to 5.47), n=10000 | +0.02 (-0.21 to +0.25) | - | info |
| Games with a mulligan | 25.8% (18.8% to 34.3%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | +6.0 pts (-1.0 pts to +14.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.56 (6.15 to 6.96), n=9 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.39 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 5.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.08 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Urza, Lord High Artificer

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.94 (3.67 to 4.21), n=99 | 3.84 (3.82 to 3.86), n=9710 | +0.10 (-0.18 to +0.37) | ±0.75 | ok |
| Commander not cast by turn 7 | 17.5% (11.7% to 25.3%), n=120 | 2.9% (2.6% to 3.2%), n=10000 | +14.6 pts (+8.8 pts to +22.4 pts) | - | info |
| Lands in play, turn 3 | 2.81 (2.72 to 2.89), n=120 | 2.93 (2.92 to 2.94), n=10000 | -0.12 (-0.20 to -0.03) | - | info |
| Lands in play, turn 5 | 4.38 (4.20 to 4.55), n=120 | 4.51 (4.49 to 4.53), n=10000 | -0.13 (-0.31 to +0.04) | ±0.6 | ok |
| Lands in play, turn 7 | 5.92 (5.68 to 6.16), n=120 | 5.82 (5.80 to 5.85), n=10000 | +0.09 (-0.15 to +0.33) | - | info |
| Games with a mulligan | 20.0% (13.8% to 28.0%), n=120 | 18.2% (17.4% to 18.9%), n=10000 | +1.8 pts (-4.4 pts to +9.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.10 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 14.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.12 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.09 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Anti-Venom, Horrifying Healer

Status: **harness-excluded**: Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one (left out of the pooled verdict). Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | n/a | 5.35 (5.33 to 5.37), n=7924 | n/a | ±0.75 | no data |
| Commander not cast by turn 7 | 100.0% (96.9% to 100.0%), n=120 | 20.8% (20.0% to 21.6%), n=10000 | +79.2 pts (+76.0 pts to +80.0 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.88 to 2.97), n=120 | 2.96 (2.96 to 2.97), n=10000 | -0.04 (-0.08 to +0.01) | - | info |
| Lands in play, turn 5 | 4.59 (4.45 to 4.73), n=120 | 4.63 (4.62 to 4.65), n=10000 | -0.04 (-0.18 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 6.01 (5.80 to 6.22), n=120 | 5.95 (5.92 to 5.97), n=10000 | +0.06 (-0.15 to +0.27) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 18.4% (17.6% to 19.1%), n=10000 | +8.3 pts (+1.2 pts to +16.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | 5.36 (5.19 to 5.53), n=170 | +1.64 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).
- Commander not cast by turn 7: Forge higher by 79.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.06 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 8.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 1.64 turns (expected direction: the Forge AI is not an optimal pilot).

### Lathril, Blade of the Elves

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.95 (4.67 to 5.23), n=83 | 3.96 (3.94 to 3.98), n=9025 | +0.99 (+0.71 to +1.27) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 30.8% (23.3% to 39.6%), n=120 | 9.8% (9.2% to 10.3%), n=10000 | +21.1 pts (+13.5 pts to +29.9 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.91 (2.90 to 2.92), n=10000 | +0.01 (-0.04 to +0.06) | - | info |
| Lands in play, turn 5 | 4.34 (4.19 to 4.49), n=120 | 4.37 (4.35 to 4.39), n=10000 | -0.03 (-0.18 to +0.12) | ±0.6 | ok |
| Lands in play, turn 7 | 5.49 (5.25 to 5.74), n=120 | 5.42 (5.40 to 5.45), n=10000 | +0.07 (-0.18 to +0.31) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 20.0% (19.3% to 20.8%), n=10000 | -0.9 pts (-7.0 pts to +7.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=4 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.99 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 21.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.01 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.07 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 0.9 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Valgavoth, Harrower of Souls

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.65 (4.44 to 4.86), n=111 | 3.83 (3.81 to 3.85), n=9724 | +0.82 (+0.61 to +1.03) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 7.5% (4.0% to 13.6%), n=120 | 2.8% (2.5% to 3.1%), n=10000 | +4.7 pts (+1.2 pts to +10.9 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.88 to 2.97), n=120 | 2.93 (2.92 to 2.93), n=10000 | -0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.47 (4.33 to 4.62), n=120 | 4.52 (4.50 to 4.54), n=10000 | -0.05 (-0.19 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 6.04 (5.84 to 6.25), n=120 | 5.80 (5.78 to 5.83), n=10000 | +0.24 (+0.03 to +0.44) | - | info |
| Games with a mulligan | 16.7% (11.1% to 24.3%), n=120 | 18.8% (18.0% to 19.5%), n=10000 | -2.1 pts (-7.7 pts to +5.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.82 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 4.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.24 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 2.1 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Bello, Bard of the Brambles

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.27 (3.12 to 3.41), n=120 | 2.98 (2.97 to 2.99), n=9975 | +0.29 (+0.14 to +0.43) | ±0.75 | ok |
| Commander not cast by turn 7 | 0.0% (0.0% to 3.1%), n=120 | 0.3% (0.2% to 0.4%), n=10000 | -0.3 pts (-0.4 pts to +2.9 pts) | - | info |
| Lands in play, turn 3 | 2.94 (2.87 to 3.02), n=120 | 3.11 (3.10 to 3.12), n=10000 | -0.17 (-0.24 to -0.09) | - | info |
| Lands in play, turn 5 | 4.58 (4.43 to 4.73), n=120 | 4.79 (4.78 to 4.81), n=10000 | -0.21 (-0.36 to -0.06) | ±0.6 | ok |
| Lands in play, turn 7 | 6.21 (5.99 to 6.43), n=119 | 6.11 (6.09 to 6.14), n=10000 | +0.10 (-0.12 to +0.32) | - | info |
| Games with a mulligan | 14.2% (9.0% to 21.5%), n=120 | 19.8% (19.1% to 20.6%), n=10000 | -5.7 pts (-10.9 pts to +1.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.88 (6.58 to 7.17), n=8 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.29 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 0.3 points.
- Lands in play, turn 3: Forge fewer by 0.17 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.21 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.10 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 5.7 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Yuriko, the Tiger's Shadow

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.71 (4.21 to 5.21), n=45 | 3.10 (3.09 to 3.11), n=9789 | +1.61 (+1.11 to +2.11) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 62.5% (53.6% to 70.6%), n=120 | 2.1% (1.8% to 2.4%), n=10000 | +60.4 pts (+51.5 pts to +68.5 pts) | - | info |
| Lands in play, turn 3 | 2.97 (2.93 to 3.00), n=120 | 2.93 (2.93 to 2.94), n=10000 | +0.03 (+0.00 to +0.07) | - | info |
| Lands in play, turn 5 | 4.78 (4.67 to 4.88), n=120 | 4.48 (4.47 to 4.49), n=10000 | +0.29 (+0.19 to +0.40) | ±0.6 | ok |
| Lands in play, turn 7 | 6.58 (6.44 to 6.73), n=120 | 5.69 (5.68 to 5.71), n=10000 | +0.89 (+0.75 to +1.04) | - | info |
| Games with a mulligan | 34.2% (26.3% to 43.0%), n=120 | 17.1% (16.3% to 17.8%), n=10000 | +17.1 pts (+9.2 pts to +26.0 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.61 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 60.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.29 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.89 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 17.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Hakbal of the Surging Soul

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.97 (4.68 to 5.26), n=95 | 4.03 (4.01 to 4.05), n=9074 | +0.94 (+0.65 to +1.23) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 20.8% (14.5% to 28.9%), n=120 | 9.3% (8.7% to 9.8%), n=10000 | +11.6 pts (+5.2 pts to +19.7 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.87 to 2.99), n=120 | 3.05 (3.04 to 3.05), n=10000 | -0.11 (-0.18 to -0.05) | - | info |
| Lands in play, turn 5 | 4.46 (4.30 to 4.61), n=120 | 4.62 (4.60 to 4.64), n=10000 | -0.16 (-0.32 to -0.01) | ±0.6 | ok |
| Lands in play, turn 7 | 5.86 (5.63 to 6.08), n=120 | 5.80 (5.78 to 5.83), n=10000 | +0.05 (-0.17 to +0.28) | - | info |
| Games with a mulligan | 31.7% (24.0% to 40.4%), n=120 | 20.1% (19.4% to 20.9%), n=10000 | +11.5 pts (+3.9 pts to +20.4 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.94 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 11.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.11 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.16 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.05 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 11.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Vivi Ornitier

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.75 (3.52 to 3.99), n=113 | 3.01 (3.00 to 3.02), n=9892 | +0.74 (+0.51 to +0.98) | ±0.75 | ok |
| Commander not cast by turn 7 | 4.2% (1.8% to 9.5%), n=118 | 1.1% (0.9% to 1.3%), n=10000 | +3.2 pts (+0.7 pts to +8.5 pts) | - | info |
| Lands in play, turn 3 | 2.97 (2.93 to 3.00), n=120 | 2.93 (2.93 to 2.94), n=10000 | +0.03 (+0.00 to +0.07) | - | info |
| Lands in play, turn 5 | 4.61 (4.50 to 4.72), n=120 | 4.51 (4.50 to 4.52), n=10000 | +0.10 (-0.01 to +0.21) | ±0.6 | ok |
| Lands in play, turn 7 | 5.94 (5.74 to 6.14), n=118 | 5.73 (5.71 to 5.75), n=10000 | +0.21 (+0.01 to +0.41) | - | info |
| Games with a mulligan | 17.5% (11.7% to 25.3%), n=120 | 18.1% (17.3% to 18.8%), n=10000 | -0.6 pts (-6.4 pts to +7.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | 6.43 (6.35 to 6.50), n=295 | +0.57 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.74 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 3.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.10 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.21 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 0.6 points; within tolerance.
- Win turn (won by turn 7): Forge slower by 0.57 turns (expected direction: the Forge AI is not an optimal pilot).

### Teysa Karlov

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.84 (4.60 to 5.09), n=102 | 3.98 (3.96 to 4.00), n=9179 | +0.86 (+0.62 to +1.11) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 15.0% (9.7% to 22.5%), n=120 | 8.2% (7.7% to 8.8%), n=10000 | +6.8 pts (+1.5 pts to +14.3 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.84 to 2.96), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.02 (-0.09 to +0.04) | - | info |
| Lands in play, turn 5 | 4.47 (4.32 to 4.63), n=120 | 4.46 (4.44 to 4.48), n=10000 | +0.02 (-0.14 to +0.17) | ±0.6 | ok |
| Lands in play, turn 7 | 5.81 (5.58 to 6.03), n=120 | 5.56 (5.54 to 5.58), n=10000 | +0.25 (+0.02 to +0.47) | - | info |
| Games with a mulligan | 27.5% (20.3% to 36.1%), n=120 | 19.2% (18.5% to 20.0%), n=10000 | +8.3 pts (+1.0 pts to +16.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | 6.25 (6.09 to 6.41), n=105 | +0.75 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.86 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 6.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.02 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.02 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.25 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 8.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.75 turns (expected direction: the Forge AI is not an optimal pilot).

### Sythis, Harvest's Hand

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.89 (3.61 to 4.18), n=114 | 2.20 (2.19 to 2.22), n=9877 | +1.69 (+1.41 to +1.97) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 5.0% (2.3% to 10.5%), n=120 | 1.2% (1.0% to 1.5%), n=10000 | +3.8 pts (+1.1 pts to +9.3 pts) | - | info |
| Lands in play, turn 3 | 3.08 (2.98 to 3.19), n=120 | 3.01 (3.00 to 3.03), n=10000 | +0.07 (-0.04 to +0.18) | - | info |
| Lands in play, turn 5 | 4.88 (4.67 to 5.08), n=120 | 4.46 (4.44 to 4.48), n=10000 | +0.41 (+0.21 to +0.62) | ±0.6 | ok |
| Lands in play, turn 7 | 6.98 (6.65 to 7.32), n=120 | 5.53 (5.50 to 5.57), n=10000 | +1.45 (+1.12 to +1.79) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 20.7% (19.9% to 21.5%), n=10000 | +0.2 pts (-6.2 pts to +8.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.69 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 3.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.07 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.41 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 1.45 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.2 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Arabella, Abandoned Doll

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.94 (3.62 to 4.25), n=108 | 2.33 (2.32 to 2.35), n=9856 | +1.60 (+1.29 to +1.92) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 10.0% (5.8% to 16.7%), n=120 | 1.4% (1.2% to 1.7%), n=10000 | +8.6 pts (+4.4 pts to +15.2 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.88 to 2.97), n=120 | 2.93 (2.92 to 2.93), n=10000 | -0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.48 (4.34 to 4.63), n=120 | 4.51 (4.49 to 4.52), n=10000 | -0.02 (-0.17 to +0.12) | ±0.6 | ok |
| Lands in play, turn 7 | 5.88 (5.65 to 6.11), n=115 | 5.65 (5.63 to 5.67), n=10000 | +0.23 (-0.00 to +0.46) | - | info |
| Games with a mulligan | 23.3% (16.7% to 31.7%), n=120 | 19.0% (18.2% to 19.8%), n=10000 | +4.4 pts (-2.4 pts to +12.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.77 (6.56 to 6.98), n=26 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.60 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 8.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.02 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.23 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Shorikai, Genesis Engine

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.86 (4.57 to 5.14), n=83 | 3.66 (3.64 to 3.67), n=9764 | +1.20 (+0.91 to +1.48) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 30.8% (23.3% to 39.6%), n=120 | 2.4% (2.1% to 2.7%), n=10000 | +28.5 pts (+20.9 pts to +37.2 pts) | - | info |
| Lands in play, turn 3 | 2.86 (2.80 to 2.92), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.06 (-0.12 to +0.00) | - | info |
| Lands in play, turn 5 | 4.34 (4.18 to 4.51), n=120 | 4.47 (4.45 to 4.49), n=10000 | -0.13 (-0.30 to +0.04) | ±0.6 | ok |
| Lands in play, turn 7 | 5.70 (5.46 to 5.94), n=120 | 5.60 (5.57 to 5.62), n=10000 | +0.10 (-0.13 to +0.34) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 19.1% (18.3% to 19.9%), n=10000 | +3.4 pts (-3.2 pts to +11.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.20 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 28.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.10 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Hearthhull, the Worldseed

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.62 (5.33 to 5.90), n=65 | 4.25 (4.23 to 4.28), n=8170 | +1.36 (+1.07 to +1.65) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 45.4% (36.7% to 54.3%), n=119 | 18.3% (17.6% to 19.1%), n=10000 | +27.1 pts (+18.4 pts to +36.1 pts) | - | info |
| Lands in play, turn 3 | 3.02 (2.93 to 3.12), n=120 | 3.38 (3.37 to 3.40), n=10000 | -0.36 (-0.46 to -0.26) | - | info |
| Lands in play, turn 5 | 4.82 (4.60 to 5.04), n=120 | 5.11 (5.09 to 5.14), n=10000 | -0.30 (-0.52 to -0.07) | ±0.6 | ok |
| Lands in play, turn 7 | 7.06 (6.60 to 7.51), n=118 | 6.38 (6.33 to 6.42), n=10000 | +0.68 (+0.23 to +1.14) | - | info |
| Games with a mulligan | 25.0% (18.1% to 33.4%), n=120 | 19.2% (18.4% to 20.0%), n=10000 | +5.8 pts (-1.1 pts to +14.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.67 (5.23 to 8.10), n=3 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.36 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 27.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.36 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.30 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.68 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Teval, the Balanced Scale

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.52 (4.33 to 4.71), n=106 | 4.17 (4.15 to 4.19), n=9067 | +0.35 (+0.16 to +0.54) | ±0.75 | ok |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 9.3% (8.8% to 9.9%), n=10000 | +2.3 pts (-2.3 pts to +9.3 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.81 to 2.94), n=120 | 3.23 (3.22 to 3.24), n=10000 | -0.36 (-0.43 to -0.29) | - | info |
| Lands in play, turn 5 | 4.56 (4.41 to 4.71), n=120 | 4.93 (4.91 to 4.94), n=10000 | -0.37 (-0.52 to -0.22) | ±0.6 | ok |
| Lands in play, turn 7 | 6.19 (5.90 to 6.48), n=120 | 6.17 (6.14 to 6.20), n=10000 | +0.02 (-0.27 to +0.31) | - | info |
| Games with a mulligan | 40.8% (32.5% to 49.8%), n=120 | 19.4% (18.6% to 20.2%), n=10000 | +21.5 pts (+13.0 pts to +30.4 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.35 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 2.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.36 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.37 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 21.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Sauron, the Dark Lord

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.83 (5.61 to 6.06), n=83 | 5.25 (5.23 to 5.27), n=8267 | +0.58 (+0.35 to +0.81) | ±0.75 | ok |
| Commander not cast by turn 7 | 30.8% (23.3% to 39.6%), n=120 | 17.3% (16.6% to 18.1%), n=10000 | +13.5 pts (+5.9 pts to +22.3 pts) | - | info |
| Lands in play, turn 3 | 2.87 (2.80 to 2.93), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.05 (-0.12 to +0.02) | - | info |
| Lands in play, turn 5 | 4.26 (4.11 to 4.41), n=120 | 4.39 (4.37 to 4.40), n=10000 | -0.13 (-0.28 to +0.03) | ±0.6 | ok |
| Lands in play, turn 7 | 5.38 (5.14 to 5.61), n=120 | 5.44 (5.41 to 5.47), n=10000 | -0.06 (-0.30 to +0.17) | - | info |
| Games with a mulligan | 36.7% (28.6% to 45.6%), n=120 | 18.9% (18.1% to 19.6%), n=10000 | +17.8 pts (+9.7 pts to +26.8 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.58 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 13.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 17.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Miirym, Sentinel Wyrm

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.35 (5.14 to 5.56), n=95 | 5.26 (5.24 to 5.28), n=8069 | +0.09 (-0.12 to +0.30) | ±0.75 | ok |
| Commander not cast by turn 7 | 20.2% (13.9% to 28.3%), n=119 | 19.3% (18.5% to 20.1%), n=10000 | +0.9 pts (-5.4 pts to +9.0 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.89 to 2.98), n=120 | 3.39 (3.38 to 3.39), n=10000 | -0.45 (-0.50 to -0.41) | - | info |
| Lands in play, turn 5 | 4.45 (4.30 to 4.60), n=120 | 5.18 (5.16 to 5.20), n=10000 | -0.73 (-0.88 to -0.58) | ±0.6 | inconclusive (if it holds: harness) |
| Lands in play, turn 7 | 5.71 (5.47 to 5.95), n=114 | 6.53 (6.50 to 6.55), n=10000 | -0.82 (-1.06 to -0.58) | - | info |
| Games with a mulligan | 23.3% (16.7% to 31.7%), n=120 | 19.2% (18.4% to 20.0%), n=10000 | +4.1 pts (-2.6 pts to +12.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.74 (6.52 to 6.95), n=19 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.09 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 0.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.45 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.73 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.82 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### The Necrobloom

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.65 (4.42 to 4.89), n=101 | 4.08 (4.06 to 4.10), n=9063 | +0.57 (+0.33 to +0.81) | ±0.75 | ok |
| Commander not cast by turn 7 | 15.8% (10.4% to 23.4%), n=120 | 9.4% (8.8% to 10.0%), n=10000 | +6.5 pts (+1.0 pts to +14.1 pts) | - | info |
| Lands in play, turn 3 | 3.07 (2.95 to 3.18), n=120 | 3.56 (3.55 to 3.57), n=10000 | -0.49 (-0.61 to -0.38) | - | info |
| Lands in play, turn 5 | 4.65 (4.46 to 4.84), n=120 | 5.37 (5.35 to 5.39), n=10000 | -0.72 (-0.91 to -0.53) | ±0.6 | inconclusive (if it holds: harness) |
| Lands in play, turn 7 | 6.63 (6.22 to 7.03), n=120 | 6.65 (6.61 to 6.70), n=10000 | -0.03 (-0.43 to +0.38) | - | info |
| Games with a mulligan | 52.5% (43.6% to 61.2%), n=120 | 18.0% (17.2% to 18.7%), n=10000 | +34.5 pts (+25.6 pts to +43.3 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.57 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 6.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.49 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.72 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 34.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Edgar Markov

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.66 (5.45 to 5.88), n=86 | 5.63 (5.61 to 5.65), n=6724 | +0.03 (-0.18 to +0.25) | ±0.75 | ok |
| Commander not cast by turn 7 | 28.3% (21.0% to 37.0%), n=120 | 32.8% (31.8% to 33.7%), n=10000 | -4.4 pts (-11.8 pts to +4.3 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 2.92 (2.91 to 2.92), n=10000 | +0.03 (-0.01 to +0.07) | - | info |
| Lands in play, turn 5 | 4.56 (4.42 to 4.70), n=120 | 4.40 (4.38 to 4.41), n=10000 | +0.16 (+0.02 to +0.31) | ±0.6 | ok |
| Lands in play, turn 7 | 5.82 (5.61 to 6.02), n=119 | 5.49 (5.47 to 5.51), n=10000 | +0.32 (+0.12 to +0.53) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | +1.9 pts (-4.6 pts to +10.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.50 (4.91 to 8.09), n=4 | 5.98 (5.90 to 6.05), n=643 | +0.52 (-1.07 to +2.12) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.03 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 4.4 points.
- Lands in play, turn 3: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.16 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.32 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.52 turns (expected direction: the Forge AI is not an optimal pilot).

### Pantlaza, Sun-Favored

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.55 (5.29 to 5.82), n=65 | 4.83 (4.80 to 4.85), n=7245 | +0.72 (+0.46 to +0.99) | ±0.75 | ok |
| Commander not cast by turn 7 | 45.8% (37.2% to 54.7%), n=120 | 27.6% (26.7% to 28.4%), n=10000 | +18.3 pts (+9.6 pts to +27.2 pts) | - | info |
| Lands in play, turn 3 | 2.98 (2.91 to 3.04), n=120 | 3.31 (3.30 to 3.31), n=10000 | -0.33 (-0.40 to -0.27) | - | info |
| Lands in play, turn 5 | 4.50 (4.33 to 4.67), n=120 | 4.91 (4.89 to 4.93), n=10000 | -0.41 (-0.58 to -0.24) | ±0.6 | ok |
| Lands in play, turn 7 | 5.71 (5.45 to 5.96), n=116 | 6.13 (6.10 to 6.16), n=10000 | -0.42 (-0.68 to -0.17) | - | info |
| Games with a mulligan | 37.5% (29.4% to 46.4%), n=120 | 19.1% (18.3% to 19.9%), n=10000 | +18.4 pts (+10.2 pts to +27.4 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | 6.17 (5.38 to 6.96), n=6 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.72 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 18.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.33 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.41 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.42 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 18.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Y'shtola, Night's Blessed

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.73 (4.49 to 4.96), n=106 | 3.81 (3.79 to 3.82), n=9742 | +0.92 (+0.68 to +1.15) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 2.6% (2.3% to 2.9%), n=10000 | +9.1 pts (+4.5 pts to +16.1 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.83 to 2.95), n=120 | 2.93 (2.92 to 2.94), n=10000 | -0.04 (-0.10 to +0.02) | - | info |
| Lands in play, turn 5 | 4.48 (4.33 to 4.64), n=120 | 4.54 (4.53 to 4.56), n=10000 | -0.06 (-0.21 to +0.09) | ±0.6 | ok |
| Lands in play, turn 7 | 6.02 (5.78 to 6.25), n=120 | 5.92 (5.90 to 5.95), n=10000 | +0.09 (-0.14 to +0.33) | - | info |
| Games with a mulligan | 30.8% (23.3% to 39.6%), n=120 | 17.9% (17.2% to 18.7%), n=10000 | +12.9 pts (+5.3 pts to +21.7 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.92 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 9.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.09 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 12.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Ms. Bumbleflower

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.70 (4.50 to 4.89), n=109 | 3.93 (3.91 to 3.95), n=9687 | +0.77 (+0.57 to +0.97) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 9.2% (5.2% to 15.7%), n=120 | 3.1% (2.8% to 3.5%), n=10000 | +6.0 pts (+2.0 pts to +12.5 pts) | - | info |
| Lands in play, turn 3 | 2.96 (2.89 to 3.03), n=120 | 3.05 (3.04 to 3.06), n=10000 | -0.09 (-0.16 to -0.02) | - | info |
| Lands in play, turn 5 | 4.70 (4.55 to 4.85), n=120 | 4.65 (4.63 to 4.67), n=10000 | +0.05 (-0.11 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 6.37 (6.12 to 6.61), n=120 | 5.93 (5.90 to 5.95), n=10000 | +0.44 (+0.19 to +0.69) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 19.9% (19.1% to 20.7%), n=10000 | +6.8 pts (-0.4 pts to +15.4 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.77 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 6.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.09 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.05 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.44 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Kilo, Apogee Mind

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.91 (3.73 to 4.09), n=112 | 3.75 (3.73 to 3.77), n=9194 | +0.16 (-0.02 to +0.34) | ±0.75 | ok |
| Commander not cast by turn 7 | 6.7% (3.4% to 12.6%), n=120 | 8.1% (7.5% to 8.6%), n=10000 | -1.4 pts (-4.7 pts to +4.6 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.83 to 2.94), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.04 (-0.10 to +0.02) | - | info |
| Lands in play, turn 5 | 4.39 (4.25 to 4.54), n=120 | 4.43 (4.42 to 4.45), n=10000 | -0.04 (-0.19 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 5.53 (5.29 to 5.76), n=120 | 5.58 (5.56 to 5.61), n=10000 | -0.06 (-0.29 to +0.18) | - | info |
| Games with a mulligan | 20.0% (13.8% to 28.0%), n=120 | 19.2% (18.5% to 20.0%), n=10000 | +0.8 pts (-5.5 pts to +8.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.16 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 1.4 points.
- Lands in play, turn 3: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Atraxa, Praetors' Voice

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.94 (4.74 to 5.14), n=107 | 4.09 (4.07 to 4.11), n=9583 | +0.86 (+0.66 to +1.06) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 10.8% (6.4% to 17.7%), n=120 | 4.2% (3.8% to 4.6%), n=10000 | +6.7 pts (+2.3 pts to +13.5 pts) | - | info |
| Lands in play, turn 3 | 2.94 (2.90 to 2.98), n=120 | 3.20 (3.19 to 3.20), n=10000 | -0.26 (-0.30 to -0.21) | - | info |
| Lands in play, turn 5 | 4.47 (4.33 to 4.62), n=120 | 4.91 (4.90 to 4.93), n=10000 | -0.44 (-0.58 to -0.29) | ±0.6 | ok |
| Lands in play, turn 7 | 5.48 (5.27 to 5.70), n=120 | 6.33 (6.31 to 6.36), n=10000 | -0.85 (-1.07 to -0.63) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 19.3% (18.6% to 20.1%), n=10000 | +1.5 pts (-4.8 pts to +9.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=4 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.86 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 6.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.26 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.44 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.85 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Breya, Etherium Shaper

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.46 (5.24 to 5.69), n=82 | 4.57 (4.55 to 4.60), n=8275 | +0.89 (+0.67 to +1.12) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 31.7% (24.0% to 40.4%), n=120 | 17.3% (16.5% to 18.0%), n=10000 | +14.4 pts (+6.7 pts to +23.2 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.89 to 2.98), n=120 | 2.96 (2.95 to 2.96), n=10000 | -0.02 (-0.07 to +0.02) | - | info |
| Lands in play, turn 5 | 4.55 (4.41 to 4.69), n=120 | 4.63 (4.62 to 4.65), n=10000 | -0.08 (-0.22 to +0.05) | ±0.6 | ok |
| Lands in play, turn 7 | 6.03 (5.84 to 6.21), n=120 | 5.99 (5.97 to 6.01), n=10000 | +0.03 (-0.15 to +0.22) | - | info |
| Games with a mulligan | 20.0% (13.8% to 28.0%), n=120 | 16.2% (15.5% to 16.9%), n=10000 | +3.8 pts (-2.4 pts to +11.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | 6.34 (6.20 to 6.48), n=135 | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.89 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 14.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.02 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.08 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Aragorn, the Uniter

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.89 (4.68 to 5.10), n=100 | 3.98 (3.96 to 4.00), n=9550 | +0.91 (+0.70 to +1.13) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 16.7% (11.1% to 24.3%), n=120 | 4.5% (4.1% to 4.9%), n=10000 | +12.2 pts (+6.5 pts to +19.9 pts) | - | info |
| Lands in play, turn 3 | 2.97 (2.93 to 3.00), n=120 | 3.27 (3.27 to 3.28), n=10000 | -0.31 (-0.34 to -0.27) | - | info |
| Lands in play, turn 5 | 4.60 (4.47 to 4.73), n=120 | 5.11 (5.09 to 5.12), n=10000 | -0.51 (-0.63 to -0.38) | ±0.6 | ok |
| Lands in play, turn 7 | 5.97 (5.76 to 6.19), n=120 | 6.55 (6.53 to 6.57), n=10000 | -0.57 (-0.79 to -0.36) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 15.3% (14.6% to 16.0%), n=10000 | +3.9 pts (-2.2 pts to +11.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.91 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 12.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.31 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.51 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.57 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### The Ur-Dragon

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 6.15 (5.93 to 6.38), n=59 | 6.50 (6.47 to 6.53), n=1794 | -0.35 (-0.58 to -0.12) | ±0.75 | ok |
| Commander not cast by turn 7 | 50.8% (42.0% to 59.6%), n=120 | 82.1% (81.3% to 82.8%), n=10000 | -31.2 pts (-40.1 pts to -22.4 pts) | - | info |
| Lands in play, turn 3 | 2.87 (2.80 to 2.93), n=120 | 3.28 (3.27 to 3.28), n=10000 | -0.41 (-0.47 to -0.35) | - | info |
| Lands in play, turn 5 | 4.44 (4.30 to 4.58), n=120 | 4.95 (4.94 to 4.97), n=10000 | -0.51 (-0.65 to -0.37) | ±0.6 | ok |
| Lands in play, turn 7 | 5.78 (5.57 to 5.99), n=118 | 6.20 (6.18 to 6.23), n=10000 | -0.43 (-0.64 to -0.21) | - | info |
| Games with a mulligan | 17.5% (11.7% to 25.3%), n=120 | 19.7% (18.9% to 20.5%), n=10000 | -2.2 pts (-8.0 pts to +5.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.83 (6.59 to 7.08), n=12 | 6.16 (5.94 to 6.39), n=67 | +0.67 (+0.35 to +0.99) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge faster by 0.35 turns; within tolerance.
- Commander not cast by turn 7: Forge lower by 31.2 points.
- Lands in play, turn 3: Forge fewer by 0.41 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.51 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.43 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 2.2 points; within tolerance.
- Win turn (won by turn 7): Forge slower by 0.67 turns (expected direction: the Forge AI is not an optimal pilot).

Forge output: 720 files in /home/runner/work/_temp/shards; 3600 calibration games used, 0 skipped. Goldfish: 10000 games per deck, seed 1, 7 turns, 3 opponents.

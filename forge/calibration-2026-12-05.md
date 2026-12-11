## Goldfish vs Forge

Forge plays each deck against three do-nothing decks; goldfish plays the same deck alone. Turns are the deck's own turns. Delta is Forge minus goldfish: positive turns mean Forge is slower, which is expected (the Forge AI is not an optimal pilot). The verdict is the pooled table: a deck's own rows are noisy at ~40 games and only informational. A miss (the delta's 95% interval wholly outside the tolerance) does not fail CI; it names the side to check first. Inconclusive: past the tolerance but within noise.

### Verdict: all decks pooled

Status: **ok**. 29 decks, 3480 Forge games. Per metric: the mean of the decks' deltas (each deck weighs the same), with a 95% interval over decks; a miss when that whole interval lies outside the tolerance.

| Metric | Decks | Forge mean (95% CI over decks) | Goldfish mean (95% CI over decks) | Mean delta F-G (95% CI over decks) | Tolerance | Result |
| --- | ---: | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 29 | 4.79 (4.50 to 5.07), n=2751 | 4.05 (3.67 to 4.44), n=255186 | +0.73 (+0.52 to +0.94) | ±0.75 | ok |
| Commander not cast by turn 7 | 29 | 20.8% (14.4% to 27.3%), n=3475 | 12.0% (5.9% to 18.2%), n=290000 | +8.8 pts (+3.0 pts to +14.7 pts) | - | info |
| Lands in play, turn 3 | 29 | 2.93 (2.91 to 2.94), n=3480 | 3.06 (2.99 to 3.13), n=290000 | -0.13 (-0.20 to -0.07) | - | info |
| Lands in play, turn 5 | 29 | 4.53 (4.48 to 4.59), n=3480 | 4.66 (4.55 to 4.76), n=290000 | -0.13 (-0.22 to -0.03) | ±0.6 | ok |
| Lands in play, turn 7 | 29 | 5.98 (5.82 to 6.15), n=3450 | 5.86 (5.73 to 6.00), n=290000 | +0.12 (-0.04 to +0.28) | - | info |
| Games with a mulligan | 29 | 26.0% (23.2% to 28.7%), n=3480 | 19.1% (18.6% to 19.5%), n=290000 | +6.9 pts (+4.2 pts to +9.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 5 | 6.96 (6.85 to 7.07), n=17 | 6.35 (5.87 to 6.84), n=1095 | +0.61 (+0.13 to +1.09) | - | info |

- Commander cast turn (cast by turn 7): Forge slower by 0.73 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 8.8 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.13 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.12 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 6.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.61 turns (expected direction: the Forge AI is not an optimal pilot).

Left out of the pooled verdict (harness-excluded): Anti-Venom, Horrifying Healer (Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one).

### Forge run

- Own turn 7 reached: **99.1%** of games (3569 of 3600); won before it: 26; stopped by the clock before it: 2.
- Clock stops: 153 (4.3%); draws: 4.
- Own turns taken: median 10 (p10 8, p90 15).
- Forge ms per game: mean 15.1 s, median 10.8 s, p90 28.8 s.

### Per deck (informational)

| Deck | Forge games | Status | Misses |
| --- | ---: | --- | --- |
| Zhulodok, Void Gorger | 120 | inconclusive | - |
| Shirei, Shizo's Caretaker | 120 | ok | - |
| Tifa Lockhart | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Krenko, Mob Boss | 120 | ok | - |
| Urza, Lord High Artificer | 120 | ok | - |
| Anti-Venom, Horrifying Healer | 120 | harness-excluded: Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one | - |
| Lathril, Blade of the Elves | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Valgavoth, Harrower of Souls | 120 | ok | - |
| Bello, Bard of the Brambles | 120 | ok | - |
| Yuriko, the Tiger's Shadow | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Hakbal of the Surging Soul | 120 | inconclusive | - |
| Vivi Ornitier | 120 | ok | - |
| Teysa Karlov | 120 | inconclusive | - |
| Sythis, Harvest's Hand | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Arabella, Abandoned Doll | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Shorikai, Genesis Engine | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Hearthhull, the Worldseed | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Teval, the Balanced Scale | 120 | inconclusive | - |
| Sauron, the Dark Lord | 120 | miss | Games with a mulligan (harness) |
| Miirym, Sentinel Wyrm | 120 | ok | - |
| The Necrobloom | 120 | miss | Games with a mulligan (harness) |
| Edgar Markov | 120 | ok | - |
| Pantlaza, Sun-Favored | 120 | inconclusive | - |
| Y'shtola, Night's Blessed | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| Ms. Bumbleflower | 120 | inconclusive | - |
| Kilo, Apogee Mind | 120 | ok | - |
| Atraxa, Praetors' Voice | 120 | ok | - |
| Breya, Etherium Shaper | 120 | ok | - |
| Aragorn, the Uniter | 120 | miss | Commander cast turn (cast by turn 7) (harness) |
| The Ur-Dragon | 120 | ok | - |

### Zhulodok, Void Gorger

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.38 (5.14 to 5.61), n=85 | 5.01 (4.98 to 5.03), n=7724 | +0.37 (+0.13 to +0.61) | ±0.75 | ok |
| Commander not cast by turn 7 | 28.0% (20.7% to 36.7%), n=118 | 22.8% (21.9% to 23.6%), n=10000 | +5.2 pts (-2.1 pts to +13.9 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.83 to 2.96), n=120 | 2.94 (2.93 to 2.94), n=10000 | -0.05 (-0.11 to +0.02) | - | info |
| Lands in play, turn 5 | 4.42 (4.26 to 4.57), n=120 | 4.47 (4.45 to 4.49), n=10000 | -0.05 (-0.21 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 5.64 (5.40 to 5.89), n=118 | 5.56 (5.53 to 5.58), n=10000 | +0.09 (-0.16 to +0.34) | - | info |
| Games with a mulligan | 34.2% (26.3% to 43.0%), n=120 | 19.4% (18.6% to 20.2%), n=10000 | +14.8 pts (+6.9 pts to +23.7 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=2 | 7.00, n=1 | ±0.00 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.37 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 5.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.09 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 14.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Forge equals goldfish.

### Shirei, Shizo's Caretaker

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.20 (4.97 to 5.44), n=103 | 4.94 (4.92 to 4.97), n=8502 | +0.26 (+0.03 to +0.50) | ±0.75 | ok |
| Commander not cast by turn 7 | 14.2% (9.0% to 21.5%), n=120 | 15.0% (14.3% to 15.7%), n=10000 | -0.8 pts (-6.0 pts to +6.6 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.83 to 2.95), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.03 (-0.09 to +0.03) | - | info |
| Lands in play, turn 5 | 4.36 (4.19 to 4.53), n=120 | 4.46 (4.45 to 4.48), n=10000 | -0.11 (-0.27 to +0.06) | ±0.6 | ok |
| Lands in play, turn 7 | 5.72 (5.49 to 5.95), n=118 | 5.63 (5.60 to 5.65), n=10000 | +0.09 (-0.14 to +0.32) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 18.7% (17.9% to 19.5%), n=10000 | +8.0 pts (+0.8 pts to +16.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.00 (6.00 to 6.00), n=2 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.26 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 0.8 points.
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.11 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.09 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 8.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Tifa Lockhart

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.09 (2.83 to 3.35), n=112 | 2.03 (2.03 to 2.04), n=9998 | +1.05 (+0.79 to +1.32) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 6.7% (3.4% to 12.6%), n=120 | 0.0% (0.0% to 0.1%), n=10000 | +6.6 pts (+3.4 pts to +12.6 pts) | - | info |
| Lands in play, turn 3 | 3.01 (2.93 to 3.09), n=120 | 3.24 (3.23 to 3.25), n=10000 | -0.23 (-0.31 to -0.15) | - | info |
| Lands in play, turn 5 | 4.78 (4.56 to 5.00), n=120 | 5.01 (4.99 to 5.03), n=10000 | -0.23 (-0.45 to -0.01) | ±0.6 | ok |
| Lands in play, turn 7 | 6.45 (6.09 to 6.82), n=119 | 6.28 (6.25 to 6.32), n=10000 | +0.17 (-0.20 to +0.53) | - | info |
| Games with a mulligan | 30.0% (22.5% to 38.7%), n=120 | 19.4% (18.7% to 20.2%), n=10000 | +10.6 pts (+3.1 pts to +19.3 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 6.90 (6.67 to 7.13), n=10 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.05 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 6.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.23 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.23 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.17 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 10.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Krenko, Mob Boss

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.32 (4.11 to 4.52), n=104 | 4.02 (4.00 to 4.04), n=9572 | +0.30 (+0.09 to +0.50) | ±0.75 | ok |
| Commander not cast by turn 7 | 13.3% (8.4% to 20.6%), n=120 | 4.3% (3.9% to 4.7%), n=10000 | +9.1 pts (+4.1 pts to +16.3 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.86 to 2.99), n=120 | 2.91 (2.91 to 2.92), n=10000 | +0.01 (-0.05 to +0.07) | - | info |
| Lands in play, turn 5 | 4.47 (4.32 to 4.62), n=120 | 4.39 (4.37 to 4.41), n=10000 | +0.08 (-0.07 to +0.23) | ±0.6 | ok |
| Lands in play, turn 7 | 5.58 (5.35 to 5.81), n=119 | 5.45 (5.42 to 5.47), n=10000 | +0.13 (-0.10 to +0.36) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | +4.4 pts (-2.5 pts to +12.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.88 (6.58 to 7.17), n=8 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.30 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 9.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.01 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.08 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.13 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Urza, Lord High Artificer

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.23 (3.96 to 4.49), n=111 | 3.86 (3.84 to 3.88), n=9694 | +0.37 (+0.10 to +0.64) | ±0.75 | ok |
| Commander not cast by turn 7 | 7.5% (4.0% to 13.6%), n=120 | 3.1% (2.7% to 3.4%), n=10000 | +4.4 pts (+0.9 pts to +10.6 pts) | - | info |
| Lands in play, turn 3 | 2.85 (2.76 to 2.94), n=120 | 2.93 (2.92 to 2.94), n=10000 | -0.08 (-0.17 to +0.01) | - | info |
| Lands in play, turn 5 | 4.49 (4.34 to 4.65), n=120 | 4.50 (4.48 to 4.51), n=10000 | -0.01 (-0.16 to +0.15) | ±0.6 | ok |
| Lands in play, turn 7 | 6.08 (5.87 to 6.30), n=120 | 5.77 (5.75 to 5.79), n=10000 | +0.31 (+0.10 to +0.53) | - | info |
| Games with a mulligan | 23.3% (16.7% to 31.7%), n=120 | 17.8% (17.1% to 18.6%), n=10000 | +5.5 pts (-1.2 pts to +13.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.37 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 4.4 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.08 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.31 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Anti-Venom, Horrifying Healer

Status: **harness-excluded**: Forge's AI casts it only with a creature card in its graveyard, as its enter trigger needs a target; games against idle decks seldom give one (left out of the pooled verdict). Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | n/a | 5.36 (5.34 to 5.38), n=7903 | n/a | ±0.75 | no data |
| Commander not cast by turn 7 | 100.0% (96.9% to 100.0%), n=120 | 21.0% (20.2% to 21.8%), n=10000 | +79.0 pts (+75.8 pts to +79.8 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 2.96 (2.96 to 2.97), n=10000 | -0.01 (-0.05 to +0.03) | - | info |
| Lands in play, turn 5 | 4.53 (4.39 to 4.66), n=120 | 4.64 (4.63 to 4.65), n=10000 | -0.11 (-0.25 to +0.02) | ±0.6 | ok |
| Lands in play, turn 7 | 5.92 (5.71 to 6.12), n=119 | 5.95 (5.93 to 5.97), n=10000 | -0.04 (-0.25 to +0.17) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 18.2% (17.5% to 19.0%), n=10000 | +2.6 pts (-3.7 pts to +10.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.00, n=1 | 5.43 (5.25 to 5.61), n=154 | +0.57 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).
- Commander not cast by turn 7: Forge higher by 79.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.01 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.11 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.04 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.57 turns (expected direction: the Forge AI is not an optimal pilot).

### Lathril, Blade of the Elves

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.23 (4.97 to 5.49), n=87 | 3.97 (3.94 to 3.99), n=9023 | +1.26 (+1.00 to +1.52) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 27.5% (20.3% to 36.1%), n=120 | 9.8% (9.2% to 10.4%), n=10000 | +17.7 pts (+10.5 pts to +26.3 pts) | - | info |
| Lands in play, turn 3 | 2.91 (2.86 to 2.96), n=120 | 2.91 (2.90 to 2.92), n=10000 | -0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.51 (4.36 to 4.65), n=120 | 4.37 (4.35 to 4.39), n=10000 | +0.14 (-0.01 to +0.29) | ±0.6 | ok |
| Lands in play, turn 7 | 5.80 (5.57 to 6.03), n=120 | 5.42 (5.40 to 5.45), n=10000 | +0.38 (+0.14 to +0.61) | - | info |
| Games with a mulligan | 30.0% (22.5% to 38.7%), n=120 | 20.0% (19.3% to 20.8%), n=10000 | +10.0 pts (+2.4 pts to +18.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.26 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 17.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.14 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.38 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 10.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Valgavoth, Harrower of Souls

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.53 (4.31 to 4.75), n=117 | 3.86 (3.84 to 3.89), n=9651 | +0.67 (+0.45 to +0.88) | ±0.75 | ok |
| Commander not cast by turn 7 | 2.5% (0.9% to 7.1%), n=120 | 3.5% (3.1% to 3.9%), n=10000 | -1.0 pts (-2.7 pts to +3.6 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.88 to 2.97), n=120 | 2.92 (2.92 to 2.93), n=10000 | +0.00 (-0.04 to +0.05) | - | info |
| Lands in play, turn 5 | 4.51 (4.38 to 4.64), n=120 | 4.48 (4.46 to 4.49), n=10000 | +0.03 (-0.10 to +0.16) | ±0.6 | ok |
| Lands in play, turn 7 | 6.04 (5.84 to 6.24), n=120 | 5.66 (5.64 to 5.69), n=10000 | +0.38 (+0.17 to +0.58) | - | info |
| Games with a mulligan | 15.0% (9.7% to 22.5%), n=120 | 19.2% (18.4% to 20.0%), n=10000 | -4.2 pts (-9.6 pts to +3.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.67 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 1.0 points.
- Lands in play, turn 3: Forge more by 0.00 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.03 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.38 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 4.2 points; within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Bello, Bard of the Brambles

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.10 (2.98 to 3.22), n=120 | 2.99 (2.98 to 3.00), n=9983 | +0.11 (-0.01 to +0.24) | ±0.75 | ok |
| Commander not cast by turn 7 | 0.0% (0.0% to 3.1%), n=120 | 0.2% (0.1% to 0.3%), n=10000 | -0.2 pts (-0.3 pts to +2.9 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.87 to 3.03), n=120 | 3.10 (3.09 to 3.11), n=10000 | -0.15 (-0.23 to -0.07) | - | info |
| Lands in play, turn 5 | 4.52 (4.35 to 4.68), n=120 | 4.76 (4.75 to 4.78), n=10000 | -0.25 (-0.41 to -0.08) | ±0.6 | ok |
| Lands in play, turn 7 | 6.23 (6.01 to 6.44), n=119 | 6.09 (6.06 to 6.11), n=10000 | +0.14 (-0.08 to +0.36) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 20.3% (19.5% to 21.1%), n=10000 | +0.5 pts (-5.8 pts to +8.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.89 (6.63 to 7.15), n=9 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.11 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 0.2 points.
- Lands in play, turn 3: Forge fewer by 0.15 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.25 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.14 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.5 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Yuriko, the Tiger's Shadow

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.67 (4.10 to 5.23), n=33 | 3.10 (3.09 to 3.11), n=9777 | +1.57 (+1.00 to +2.13) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 72.5% (63.9% to 79.7%), n=120 | 2.2% (2.0% to 2.5%), n=10000 | +70.3 pts (+61.7 pts to +77.5 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 2.93 (2.93 to 2.94), n=10000 | +0.02 (-0.02 to +0.06) | - | info |
| Lands in play, turn 5 | 4.84 (4.75 to 4.93), n=120 | 4.48 (4.47 to 4.49), n=10000 | +0.36 (+0.27 to +0.45) | ±0.6 | ok |
| Lands in play, turn 7 | 6.67 (6.54 to 6.79), n=120 | 5.69 (5.68 to 5.70), n=10000 | +0.98 (+0.85 to +1.10) | - | info |
| Games with a mulligan | 30.8% (23.3% to 39.6%), n=120 | 17.0% (16.3% to 17.7%), n=10000 | +13.8 pts (+6.2 pts to +22.6 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=7 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.57 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 70.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.02 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.36 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.98 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 13.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Hakbal of the Surging Soul

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.84 (4.59 to 5.08), n=92 | 4.05 (4.03 to 4.07), n=9071 | +0.79 (+0.54 to +1.03) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 23.3% (16.7% to 31.7%), n=120 | 9.3% (8.7% to 9.9%), n=10000 | +14.0 pts (+7.3 pts to +22.4 pts) | - | info |
| Lands in play, turn 3 | 2.98 (2.91 to 3.06), n=120 | 3.04 (3.03 to 3.05), n=10000 | -0.05 (-0.13 to +0.02) | - | info |
| Lands in play, turn 5 | 4.46 (4.30 to 4.62), n=120 | 4.58 (4.56 to 4.60), n=10000 | -0.12 (-0.28 to +0.04) | ±0.6 | ok |
| Lands in play, turn 7 | 5.73 (5.49 to 5.97), n=120 | 5.76 (5.73 to 5.79), n=10000 | -0.03 (-0.27 to +0.21) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 19.6% (18.8% to 20.4%), n=10000 | +7.1 pts (-0.1 pts to +15.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.79 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 14.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.12 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 7.1 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Vivi Ornitier

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.60 (3.38 to 3.82), n=112 | 3.03 (3.02 to 3.04), n=9907 | +0.57 (+0.34 to +0.79) | ±0.75 | ok |
| Commander not cast by turn 7 | 5.9% (2.9% to 11.6%), n=119 | 0.9% (0.8% to 1.1%), n=10000 | +5.0 pts (+1.9 pts to +10.7 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.89 to 2.98), n=120 | 2.93 (2.93 to 2.94), n=10000 | +0.00 (-0.04 to +0.05) | - | info |
| Lands in play, turn 5 | 4.42 (4.27 to 4.58), n=120 | 4.48 (4.46 to 4.50), n=10000 | -0.06 (-0.21 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 5.76 (5.54 to 5.99), n=119 | 5.69 (5.66 to 5.71), n=10000 | +0.08 (-0.15 to +0.30) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 18.3% (17.6% to 19.1%), n=10000 | +4.2 pts (-2.4 pts to +12.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | 6.39 (6.32 to 6.47), n=269 | +0.61 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.57 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 5.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.00 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.08 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.2 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.61 turns (expected direction: the Forge AI is not an optimal pilot).

### Teysa Karlov

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.84 (4.60 to 5.09), n=103 | 3.99 (3.97 to 4.01), n=9145 | +0.86 (+0.61 to +1.10) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 14.2% (9.0% to 21.5%), n=120 | 8.6% (8.0% to 9.1%), n=10000 | +5.6 pts (+0.5 pts to +13.0 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 2.92 (2.92 to 2.93), n=10000 | +0.03 (-0.01 to +0.07) | - | info |
| Lands in play, turn 5 | 4.52 (4.37 to 4.66), n=120 | 4.45 (4.43 to 4.47), n=10000 | +0.07 (-0.08 to +0.21) | ±0.6 | ok |
| Lands in play, turn 7 | 5.82 (5.58 to 6.05), n=120 | 5.55 (5.52 to 5.57), n=10000 | +0.27 (+0.04 to +0.50) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 19.1% (18.4% to 19.9%), n=10000 | +0.0 pts (-6.1 pts to +8.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | 6.22 (6.07 to 6.37), n=105 | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.86 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 5.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.03 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.07 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.27 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Sythis, Harvest's Hand

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.06 (3.75 to 4.38), n=110 | 2.20 (2.18 to 2.21), n=9868 | +1.87 (+1.55 to +2.18) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 8.3% (4.6% to 14.7%), n=120 | 1.3% (1.1% to 1.6%), n=10000 | +7.0 pts (+3.3 pts to +13.3 pts) | - | info |
| Lands in play, turn 3 | 3.02 (2.95 to 3.08), n=120 | 3.01 (3.01 to 3.02), n=10000 | +0.00 (-0.06 to +0.07) | - | info |
| Lands in play, turn 5 | 4.76 (4.59 to 4.93), n=120 | 4.47 (4.45 to 4.49), n=10000 | +0.29 (+0.12 to +0.46) | ±0.6 | ok |
| Lands in play, turn 7 | 6.75 (6.42 to 7.08), n=120 | 5.54 (5.50 to 5.58), n=10000 | +1.21 (+0.87 to +1.54) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 20.8% (20.0% to 21.6%), n=10000 | +5.9 pts (-1.3 pts to +14.5 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.87 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 7.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge more by 0.00 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.29 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 1.21 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Arabella, Abandoned Doll

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.49 (4.18 to 4.80), n=110 | 2.34 (2.33 to 2.36), n=9857 | +2.15 (+1.84 to +2.46) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 8.3% (4.6% to 14.7%), n=120 | 1.4% (1.2% to 1.7%), n=10000 | +6.9 pts (+3.2 pts to +13.2 pts) | - | info |
| Lands in play, turn 3 | 2.87 (2.80 to 2.93), n=120 | 2.93 (2.92 to 2.93), n=10000 | -0.06 (-0.13 to +0.01) | - | info |
| Lands in play, turn 5 | 4.38 (4.23 to 4.53), n=120 | 4.51 (4.49 to 4.52), n=10000 | -0.12 (-0.27 to +0.03) | ±0.6 | ok |
| Lands in play, turn 7 | 5.61 (5.37 to 5.84), n=112 | 5.65 (5.63 to 5.68), n=10000 | -0.05 (-0.28 to +0.19) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 20.0% (19.2% to 20.8%), n=10000 | +0.8 pts (-5.5 pts to +9.0 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.65 (6.43 to 6.88), n=26 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 2.15 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 6.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.12 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Shorikai, Genesis Engine

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.93 (4.66 to 5.19), n=94 | 3.63 (3.61 to 3.65), n=9766 | +1.30 (+1.04 to +1.56) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 21.7% (15.2% to 29.9%), n=120 | 2.3% (2.1% to 2.7%), n=10000 | +19.3 pts (+12.9 pts to +27.5 pts) | - | info |
| Lands in play, turn 3 | 2.89 (2.83 to 2.95), n=120 | 2.92 (2.91 to 2.93), n=10000 | -0.03 (-0.09 to +0.03) | - | info |
| Lands in play, turn 5 | 4.43 (4.29 to 4.58), n=120 | 4.47 (4.45 to 4.48), n=10000 | -0.03 (-0.18 to +0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 5.67 (5.44 to 5.90), n=120 | 5.59 (5.56 to 5.61), n=10000 | +0.08 (-0.15 to +0.31) | - | info |
| Games with a mulligan | 21.7% (15.2% to 29.9%), n=120 | 19.3% (18.5% to 20.0%), n=10000 | +2.4 pts (-4.1 pts to +10.6 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.30 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 19.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.08 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Hearthhull, the Worldseed

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.46 (5.19 to 5.74), n=71 | 4.26 (4.23 to 4.28), n=8247 | +1.21 (+0.93 to +1.49) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 40.8% (32.5% to 49.8%), n=120 | 17.5% (16.8% to 18.3%), n=10000 | +23.3 pts (+14.9 pts to +32.3 pts) | - | info |
| Lands in play, turn 3 | 2.98 (2.87 to 3.09), n=120 | 3.38 (3.37 to 3.40), n=10000 | -0.40 (-0.51 to -0.29) | - | info |
| Lands in play, turn 5 | 4.74 (4.52 to 4.97), n=120 | 5.08 (5.06 to 5.11), n=10000 | -0.34 (-0.56 to -0.11) | ±0.6 | ok |
| Lands in play, turn 7 | 7.08 (6.59 to 7.57), n=120 | 6.34 (6.29 to 6.39), n=10000 | +0.74 (+0.25 to +1.24) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 19.5% (18.7% to 20.3%), n=10000 | +3.0 pts (-3.6 pts to +11.3 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.21 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 23.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.40 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.34 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.74 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Teval, the Balanced Scale

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.57 (4.36 to 4.78), n=106 | 4.14 (4.12 to 4.16), n=9094 | +0.43 (+0.22 to +0.64) | ±0.75 | ok |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 9.1% (8.5% to 9.6%), n=10000 | +2.6 pts (-2.0 pts to +9.6 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.98), n=120 | 3.25 (3.24 to 3.25), n=10000 | -0.32 (-0.38 to -0.26) | - | info |
| Lands in play, turn 5 | 4.54 (4.36 to 4.72), n=120 | 4.94 (4.92 to 4.96), n=10000 | -0.40 (-0.57 to -0.22) | ±0.6 | ok |
| Lands in play, turn 7 | 6.11 (5.78 to 6.44), n=120 | 6.20 (6.16 to 6.23), n=10000 | -0.09 (-0.42 to +0.24) | - | info |
| Games with a mulligan | 35.8% (27.8% to 44.7%), n=120 | 19.6% (18.8% to 20.4%), n=10000 | +16.3 pts (+8.2 pts to +25.2 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.43 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 2.6 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.32 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.40 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.09 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 16.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Sauron, the Dark Lord

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.63 (5.41 to 5.85), n=86 | 5.36 (5.34 to 5.38), n=8087 | +0.27 (+0.05 to +0.49) | ±0.75 | ok |
| Commander not cast by turn 7 | 28.3% (21.0% to 37.0%), n=120 | 19.1% (18.4% to 19.9%), n=10000 | +9.2 pts (+1.9 pts to +17.9 pts) | - | info |
| Lands in play, turn 3 | 2.86 (2.79 to 2.93), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.06 (-0.13 to +0.01) | - | info |
| Lands in play, turn 5 | 4.24 (4.07 to 4.41), n=120 | 4.38 (4.36 to 4.40), n=10000 | -0.14 (-0.31 to +0.03) | ±0.6 | ok |
| Lands in play, turn 7 | 5.27 (5.01 to 5.52), n=120 | 5.43 (5.41 to 5.46), n=10000 | -0.17 (-0.42 to +0.09) | - | info |
| Games with a mulligan | 38.3% (30.1% to 47.3%), n=120 | 19.3% (18.6% to 20.1%), n=10000 | +19.0 pts (+10.7 pts to +28.0 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.27 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 9.2 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.06 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.14 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.17 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 19.0 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Miirym, Sentinel Wyrm

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.54 (5.31 to 5.77), n=89 | 5.31 (5.29 to 5.33), n=7928 | +0.23 (-0.00 to +0.45) | ±0.75 | ok |
| Commander not cast by turn 7 | 24.6% (17.7% to 33.1%), n=118 | 20.7% (19.9% to 21.5%), n=10000 | +3.9 pts (-3.1 pts to +12.4 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 3.36 (3.35 to 3.37), n=10000 | -0.44 (-0.49 to -0.39) | - | info |
| Lands in play, turn 5 | 4.58 (4.44 to 4.71), n=120 | 5.14 (5.12 to 5.15), n=10000 | -0.56 (-0.70 to -0.43) | ±0.6 | ok |
| Lands in play, turn 7 | 5.97 (5.75 to 6.20), n=116 | 6.49 (6.46 to 6.51), n=10000 | -0.51 (-0.74 to -0.29) | - | info |
| Games with a mulligan | 17.5% (11.7% to 25.3%), n=120 | 19.6% (18.9% to 20.4%), n=10000 | -2.1 pts (-8.0 pts to +5.7 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.87 (6.67 to 7.06), n=15 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.23 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 3.9 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.44 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.56 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.51 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge lower by 2.1 points; within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### The Necrobloom

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.95 (4.72 to 5.18), n=97 | 4.08 (4.06 to 4.10), n=8987 | +0.87 (+0.64 to +1.10) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 19.2% (13.1% to 27.1%), n=120 | 10.1% (9.6% to 10.7%), n=10000 | +9.0 pts (+3.0 pts to +17.0 pts) | - | info |
| Lands in play, turn 3 | 2.96 (2.88 to 3.04), n=120 | 3.54 (3.53 to 3.54), n=10000 | -0.58 (-0.66 to -0.49) | - | info |
| Lands in play, turn 5 | 4.82 (4.61 to 5.02), n=120 | 5.31 (5.29 to 5.33), n=10000 | -0.50 (-0.70 to -0.29) | ±0.6 | ok |
| Lands in play, turn 7 | 6.99 (6.61 to 7.37), n=120 | 6.56 (6.52 to 6.60), n=10000 | +0.43 (+0.05 to +0.81) | - | info |
| Games with a mulligan | 46.7% (38.0% to 55.6%), n=120 | 19.0% (18.3% to 19.8%), n=10000 | +27.6 pts (+18.9 pts to +36.6 pts) | ±10.0 pts | **miss**: check harness |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.87 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 9.0 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.58 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.50 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.43 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 27.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); outside tolerance, check the harness first.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Edgar Markov

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.61 (5.39 to 5.83), n=85 | 5.68 (5.66 to 5.70), n=6512 | -0.07 (-0.29 to +0.15) | ±0.75 | ok |
| Commander not cast by turn 7 | 29.2% (21.8% to 37.8%), n=120 | 34.9% (34.0% to 35.8%), n=10000 | -5.7 pts (-13.2 pts to +3.0 pts) | - | info |
| Lands in play, turn 3 | 2.92 (2.87 to 2.97), n=120 | 2.92 (2.91 to 2.92), n=10000 | -0.00 (-0.05 to +0.05) | - | info |
| Lands in play, turn 5 | 4.49 (4.36 to 4.63), n=120 | 4.39 (4.38 to 4.40), n=10000 | +0.10 (-0.04 to +0.24) | ±0.6 | ok |
| Lands in play, turn 7 | 5.59 (5.38 to 5.81), n=120 | 5.47 (5.45 to 5.50), n=10000 | +0.12 (-0.10 to +0.34) | - | info |
| Games with a mulligan | 22.5% (15.9% to 30.8%), n=120 | 19.7% (19.0% to 20.5%), n=10000 | +2.8 pts (-3.8 pts to +11.1 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00 (7.00 to 7.00), n=3 | 5.99 (5.92 to 6.06), n=649 | +1.01 (+0.94 to +1.08) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge faster by 0.07 turns; within tolerance.
- Commander not cast by turn 7: Forge lower by 5.7 points.
- Lands in play, turn 3: Forge fewer by 0.00 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.10 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.12 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 2.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 1.01 turns (expected direction: the Forge AI is not an optimal pilot).

### Pantlaza, Sun-Favored

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.56 (5.28 to 5.85), n=55 | 4.86 (4.84 to 4.88), n=7298 | +0.70 (+0.42 to +0.99) | ±0.75 | ok |
| Commander not cast by turn 7 | 54.2% (45.3% to 62.8%), n=120 | 27.0% (26.2% to 27.9%), n=10000 | +27.1 pts (+18.2 pts to +35.8 pts) | - | info |
| Lands in play, turn 3 | 2.97 (2.90 to 3.03), n=120 | 3.30 (3.30 to 3.31), n=10000 | -0.34 (-0.40 to -0.27) | - | info |
| Lands in play, turn 5 | 4.47 (4.32 to 4.62), n=120 | 4.91 (4.89 to 4.93), n=10000 | -0.44 (-0.59 to -0.29) | ±0.6 | ok |
| Lands in play, turn 7 | 5.81 (5.57 to 6.05), n=113 | 6.15 (6.12 to 6.17), n=10000 | -0.34 (-0.58 to -0.10) | - | info |
| Games with a mulligan | 35.8% (27.8% to 44.7%), n=120 | 19.0% (18.3% to 19.8%), n=10000 | +16.8 pts (+8.7 pts to +25.7 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | 6.08 (5.51 to 6.66), n=12 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.70 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 27.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.34 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.44 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.34 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 16.8 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Y'shtola, Night's Blessed

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.84 (4.60 to 5.08), n=102 | 3.83 (3.81 to 3.84), n=9747 | +1.02 (+0.78 to +1.26) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 15.0% (9.7% to 22.5%), n=120 | 2.5% (2.2% to 2.9%), n=10000 | +12.5 pts (+7.2 pts to +19.9 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.83 to 2.97), n=120 | 2.93 (2.93 to 2.94), n=10000 | -0.03 (-0.10 to +0.04) | - | info |
| Lands in play, turn 5 | 4.51 (4.35 to 4.66), n=120 | 4.54 (4.52 to 4.55), n=10000 | -0.03 (-0.18 to +0.13) | ±0.6 | ok |
| Lands in play, turn 7 | 6.12 (5.90 to 6.34), n=120 | 5.90 (5.88 to 5.93), n=10000 | +0.21 (-0.01 to +0.43) | - | info |
| Games with a mulligan | 29.2% (21.8% to 37.8%), n=120 | 18.8% (18.0% to 19.5%), n=10000 | +10.4 pts (+3.0 pts to +19.1 pts) | ±10.0 pts | inconclusive (if it holds: harness) |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.02 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 12.5 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.21 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 10.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Ms. Bumbleflower

Status: **inconclusive**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.74 (4.51 to 4.96), n=106 | 3.92 (3.91 to 3.94), n=9639 | +0.81 (+0.59 to +1.04) | ±0.75 | inconclusive (if it holds: harness) |
| Commander not cast by turn 7 | 11.7% (7.1% to 18.6%), n=120 | 3.6% (3.3% to 4.0%), n=10000 | +8.1 pts (+3.5 pts to +15.0 pts) | - | info |
| Lands in play, turn 3 | 2.96 (2.90 to 3.01), n=120 | 3.05 (3.04 to 3.06), n=10000 | -0.09 (-0.15 to -0.04) | - | info |
| Lands in play, turn 5 | 4.66 (4.50 to 4.82), n=120 | 4.64 (4.62 to 4.65), n=10000 | +0.02 (-0.14 to +0.19) | ±0.6 | ok |
| Lands in play, turn 7 | 6.16 (5.89 to 6.43), n=120 | 5.83 (5.80 to 5.85), n=10000 | +0.33 (+0.06 to +0.60) | - | info |
| Games with a mulligan | 26.7% (19.6% to 35.2%), n=120 | 19.3% (18.6% to 20.1%), n=10000 | +7.3 pts (+0.2 pts to +15.9 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.81 turns (expected direction: the Forge AI is not an optimal pilot); past the tolerance but the delta's interval still reaches it: inconclusive, more Forge games needed (if it holds, check the harness).
- Commander not cast by turn 7: Forge higher by 8.1 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.09 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.02 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.33 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 7.3 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### Kilo, Apogee Mind

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 3.96 (3.76 to 4.15), n=114 | 3.78 (3.76 to 3.80), n=9117 | +0.17 (-0.02 to +0.37) | ±0.75 | ok |
| Commander not cast by turn 7 | 5.0% (2.3% to 10.5%), n=120 | 8.8% (8.3% to 9.4%), n=10000 | -3.8 pts (-6.6 pts to +1.7 pts) | - | info |
| Lands in play, turn 3 | 2.88 (2.81 to 2.94), n=120 | 2.92 (2.92 to 2.93), n=10000 | -0.05 (-0.11 to +0.01) | - | info |
| Lands in play, turn 5 | 4.45 (4.29 to 4.61), n=120 | 4.41 (4.39 to 4.43), n=10000 | +0.04 (-0.12 to +0.20) | ±0.6 | ok |
| Lands in play, turn 7 | 5.58 (5.35 to 5.82), n=120 | 5.51 (5.49 to 5.54), n=10000 | +0.07 (-0.16 to +0.31) | - | info |
| Games with a mulligan | 20.8% (14.5% to 28.9%), n=120 | 19.2% (18.4% to 20.0%), n=10000 | +1.6 pts (-4.7 pts to +9.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.17 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge lower by 3.8 points.
- Lands in play, turn 3: Forge fewer by 0.05 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge more by 0.04 lands; within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.07 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 1.6 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Atraxa, Praetors' Voice

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 4.70 (4.48 to 4.92), n=101 | 4.15 (4.13 to 4.17), n=9491 | +0.55 (+0.33 to +0.77) | ±0.75 | ok |
| Commander not cast by turn 7 | 15.8% (10.4% to 23.4%), n=120 | 5.1% (4.7% to 5.5%), n=10000 | +10.7 pts (+5.3 pts to +18.3 pts) | - | info |
| Lands in play, turn 3 | 2.90 (2.85 to 2.95), n=120 | 3.17 (3.17 to 3.18), n=10000 | -0.27 (-0.33 to -0.22) | - | info |
| Lands in play, turn 5 | 4.34 (4.19 to 4.49), n=120 | 4.83 (4.82 to 4.85), n=10000 | -0.49 (-0.64 to -0.34) | ±0.6 | ok |
| Lands in play, turn 7 | 5.50 (5.26 to 5.73), n=119 | 6.20 (6.17 to 6.22), n=10000 | -0.70 (-0.94 to -0.47) | - | info |
| Games with a mulligan | 24.2% (17.4% to 32.6%), n=120 | 19.8% (19.0% to 20.6%), n=10000 | +4.4 pts (-2.4 pts to +12.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.75 (6.16 to 7.34), n=8 | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.55 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 10.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.27 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.49 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.70 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 4.4 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Goldfish has no value for this metric (beyond its turns, or never happened).

### Breya, Etherium Shaper

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.38 (5.16 to 5.60), n=86 | 4.65 (4.62 to 4.67), n=8193 | +0.74 (+0.52 to +0.96) | ±0.75 | ok |
| Commander not cast by turn 7 | 28.3% (21.0% to 37.0%), n=120 | 18.1% (17.3% to 18.8%), n=10000 | +10.3 pts (+2.9 pts to +18.9 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.89 to 2.98), n=120 | 2.96 (2.95 to 2.96), n=10000 | -0.03 (-0.07 to +0.02) | - | info |
| Lands in play, turn 5 | 4.59 (4.46 to 4.72), n=120 | 4.62 (4.61 to 4.64), n=10000 | -0.03 (-0.16 to +0.10) | ±0.6 | ok |
| Lands in play, turn 7 | 6.00 (5.81 to 6.19), n=120 | 5.96 (5.94 to 5.98), n=10000 | +0.04 (-0.16 to +0.24) | - | info |
| Games with a mulligan | 15.8% (10.4% to 23.4%), n=120 | 15.7% (15.0% to 16.4%), n=10000 | +0.2 pts (-5.3 pts to +7.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 7.00, n=1 | 6.14 (5.98 to 6.31), n=126 | +0.86 | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 0.74 turns (expected direction: the Forge AI is not an optimal pilot); within tolerance.
- Commander not cast by turn 7: Forge higher by 10.3 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.03 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge more by 0.04 lands. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 0.2 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.86 turns (expected direction: the Forge AI is not an optimal pilot).

### Aragorn, the Uniter

Status: **miss**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 5.04 (4.82 to 5.26), n=105 | 4.03 (4.01 to 4.05), n=9516 | +1.01 (+0.79 to +1.24) | ±0.75 | **miss**: check harness |
| Commander not cast by turn 7 | 12.5% (7.7% to 19.6%), n=120 | 4.8% (4.4% to 5.3%), n=10000 | +7.7 pts (+2.9 pts to +14.8 pts) | - | info |
| Lands in play, turn 3 | 2.95 (2.91 to 2.99), n=120 | 3.24 (3.24 to 3.24), n=10000 | -0.29 (-0.33 to -0.25) | - | info |
| Lands in play, turn 5 | 4.60 (4.48 to 4.72), n=120 | 5.04 (5.03 to 5.06), n=10000 | -0.44 (-0.57 to -0.32) | ±0.6 | ok |
| Lands in play, turn 7 | 5.95 (5.76 to 6.14), n=120 | 6.51 (6.49 to 6.53), n=10000 | -0.56 (-0.74 to -0.37) | - | info |
| Games with a mulligan | 19.2% (13.1% to 27.1%), n=120 | 15.3% (14.6% to 16.0%), n=10000 | +3.9 pts (-2.2 pts to +11.8 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | n/a | n/a | n/a | - | no data |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge slower by 1.01 turns (expected direction: the Forge AI is not an optimal pilot); outside tolerance, check the harness first.
- Commander not cast by turn 7: Forge higher by 7.7 points (expected direction: the Forge AI is not an optimal pilot).
- Lands in play, turn 3: Forge fewer by 0.29 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.44 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.56 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 3.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): No Forge game has this metric (e.g. the event never happened by the horizon).

### The Ur-Dragon

Status: **ok**. Forge games: 120; goldfish games: 10000, 7 turns.

| Metric | Forge mean (95% CI) | Goldfish mean (95% CI) | Delta F-G (95% CI) | Tolerance | Result |
| --- | --- | --- | --- | --- | --- |
| Commander cast turn (cast by turn 7) | 6.36 (6.17 to 6.56), n=55 | 6.53 (6.50 to 6.57), n=1792 | -0.17 (-0.37 to +0.03) | ±0.75 | ok |
| Commander not cast by turn 7 | 54.2% (45.3% to 62.8%), n=120 | 82.1% (81.3% to 82.8%), n=10000 | -27.9 pts (-36.8 pts to -19.2 pts) | - | info |
| Lands in play, turn 3 | 2.93 (2.88 to 2.98), n=120 | 3.26 (3.25 to 3.26), n=10000 | -0.32 (-0.37 to -0.27) | - | info |
| Lands in play, turn 5 | 4.53 (4.39 to 4.66), n=120 | 4.93 (4.92 to 4.95), n=10000 | -0.41 (-0.55 to -0.27) | ±0.6 | ok |
| Lands in play, turn 7 | 5.86 (5.64 to 6.07), n=118 | 6.18 (6.15 to 6.20), n=10000 | -0.32 (-0.54 to -0.10) | - | info |
| Games with a mulligan | 25.8% (18.8% to 34.3%), n=120 | 20.0% (19.2% to 20.8%), n=10000 | +5.9 pts (-1.2 pts to +14.4 pts) | ±10.0 pts | ok |
| Win turn (won by turn 7) | 6.80 (6.50 to 7.10), n=10 | 6.24 (6.00 to 6.48), n=50 | +0.56 (+0.19 to +0.93) | - | info |

Goldfish lands intervals use the Forge sample's spread (the goldfish report keeps mean lands only).

- Commander cast turn (cast by turn 7): Forge faster by 0.17 turns; within tolerance.
- Commander not cast by turn 7: Forge lower by 27.9 points.
- Lands in play, turn 3: Forge fewer by 0.32 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 5: Forge fewer by 0.41 lands (expected direction: Forge counts land drops only, goldfish also ramped lands); within tolerance. The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Lands in play, turn 7: Forge fewer by 0.32 lands (expected direction: Forge counts land drops only, goldfish also ramped lands). The goldfish interval uses the Forge sample's spread (the goldfish report keeps means only).
- Games with a mulligan: Forge higher by 5.9 points (expected direction: Forge's AI keeps by a hand score, pickier than goldfish's 2-5 lands rule); within tolerance.
- Win turn (won by turn 7): Forge slower by 0.56 turns (expected direction: the Forge AI is not an optimal pilot).

Forge output: 720 files in /home/runner/work/_temp/shards; 3600 calibration games used, 0 skipped. Goldfish: 10000 games per deck, seed 1, 7 turns, 3 opponents.

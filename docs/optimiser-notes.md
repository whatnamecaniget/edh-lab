# Optimiser notes

Notes on the optimiser's statistics (F12). Code: `packages/core/src/optimise` (design, judge),
`packages/forge-runner/src/parse/sim.ts` (placements), `packages/forge-runner/src/run/merge.ts` (night files).

## Placement score (T-121b)

A Forge game used to give the optimiser one bit per deck under test: won or not. Most games are lost by
most decks, so a variant that survives longer but still loses looks the same as one that dies first. T-121b
adds each game's finishing place and judges variants on a placement score as well as on win rate.

### Step 1: is elimination order in the sim output?

Checked against every real capture in `packages/forge-runner/fixtures/real` (Forge 2.0.16) and the outcome
blocks in `packages/forge-runner/test/parse/real-outcomes`.

- **`Game Outcome` lines do not give the order.** Forge prints one line per player in seat order
  (`Ai(1)`, `Ai(2)`, ...), winner and losers alike, with the loss text (`lossReasons`) but no turn. In
  `verbose.stdout.txt` seat 3 (Edgar Markov) went out first, yet its line is printed last.
- **There is no "player lost" log line.** The full log has no entry when a player leaves the game
  (docs/forge-notes.md, "Who lost last"). Quiet (`-q`) output has no log at all, so in quiet output only the
  winner is known.
- **The order is recoverable from the full log**, which every nightly and optimiser pod has (`pod.ts` never
  passes `-q`). A player who has left the game is never named again (CR 800.4a: its objects leave too), so
  the last line that still shows a player in the game dates its knock-out. The parser takes the later of:
  - its last `Life` line or `Damage` line dealing damage to it (what `endReason` already uses), and
  - its last own `Turn: Turn T` line (a player decked on its draw, CR 704.5b, or killed by its own Pact of
    Negation upkeep is not hit, but it does start its turn).

  Checked by hand against the life totals in the captures:

  | Capture                        | Knock-outs (log turn)                                                                        | `placements` (seat 0..3) |
  | ------------------------------ | -------------------------------------------------------------------------------------------- | ------------------------ |
  | `verbose`                      | Edgar Markov 25 (21 commander damage), Krenko 41 (life -10), Tifa 45 (life 0); Y'shtola wins | `[1, 3, 2, 4]`           |
  | `verbose-seat3`                | Krenko 28 (life -5), Edgar Markov 29 (life 0), Y'shtola 32 (life -34); Tifa wins             | `[2, 4, 1, 3]`           |
  | `verbose-two-clock`, `timeout` | clock stops, nobody out                                                                      | `[4, 4, 4, 4]`           |

So no fallback to "turns survived" is needed for the optimiser: its pods always run with the log. Quiet
output gets no `placements` (and is judged on wins only, like files from before T-121b).

### Rules for places

`GameResult.placements` (and `GameRecord.placements`) maps seat index to place 1..n.

- The winner is 1st. Losers are ordered by knock-out time, last out best.
- Ties take the lowest place they span (2nd and 3rd tied are both 3rd), so a tie never earns more than an
  untied finish could.
- Players who lose to an opponent's alternate win (`has lost because an opponent has won by spell`, CR
  104.2b) lose at the same moment and tie.
- A game nobody won (clock stop, draw): no one is 1st; the survivors tie above every player already out, so
  four survivors are all 4th (score 0, the same as the win test, which counts the game as nobody's win), and
  two survivors are both 2nd.
- No placements when the result could not be read (truncated output, no winner read) or the game was killed
  by our wall clock (no result block at all).

Known gap: `endReason` still picks the last loser by last hit only, so a game whose last loser decked on its
own turn can report the earlier loser's reason. Placements use the stricter rule above.

### Score and night files

`PLACEMENT_SCORES` (core): 1st 1, 2nd 0.5, 3rd 0.2, 4th 0. The optimise night file and the totals keep, per
arm, `placeGames` (games with a place), `placeSum` and `placeSumSq` (sum of scores and of squared scores).
All three are additive, so `accumulate` and the re-run replacement in `updateOptimiseTotals` work as for wins.
Files without them still load: the arm is judged on wins alone. A night with placements added to legacy
totals adds placed games only for that night; the score test then uses only the placed games, which every
arm of an experiment shares (same nights, same groups).

### The test

- **Score test:** one-sided Welch z on mean score (unpaired; `placeSum` / `placeSumSq` give mean and sample
  variance). The arms share opponents, seats and seeds (`plan.ts` groups), so pairing by group could cut
  variance, but the night file only keeps sums per arm; unpaired Welch is simpler and still valid.
- **Family:** every variant's win test and every variant's score test are one Holm family (2m tests for m
  variants), in each direction. Holm holds the family-wise error at alpha for any dependence between the
  tests, and the two tests on one variant are strongly correlated.
- **Verdict:** better when the win test (adjusted p < alpha and Newcombe lower bound > 0) or the score test
  (adjusted p < alpha and Welch lower bound > 0) passes and no "worse" test does; worse is the mirror; tests
  pointing opposite ways stay inconclusive. The page shows the smaller adjusted p of the deciding direction.
- **Design:** `designExperiment({ scoreSd })` sizes both tests at alpha / 2m. `requiredScoreGames` is
  2 ((z_a + z_b) sd / effect)^2 with sd from the baseline arm (`scoreSd` of its counts; the page uses it once
  the baseline has 100 placed games). `requiredGamesPerArm` is the smaller of the two needs, and both minimum
  detectable effects are reported (`minDetectableEffect`, `score.minDetectableEffect`). Without `scoreSd` the
  design is exactly the win-rate design (the gate scripts use that).

### What it buys (simulation, seeded, core `judge`)

Places drawn independently per game; baseline 25% in every place (mean score 0.425, sd 0.377).

| Case                                          | Games per arm | "better" with score + wins | wins only |
| --------------------------------------------- | ------------- | -------------------------- | --------- |
| Null variant, 2,000 runs                      | 400           | 3.6% (worse 4.1%)          | 3.9%      |
| Null, 3 variants, 2,000 runs                  | 1,000         | 1.0%                       | 2.0%      |
| Flat win rate, 7 points more 2nds, fewer 4ths | 1,000         | 55%                        | 4%        |
| +5 win points taken from 4th place            | 1,000         | 83%                        | 82%       |
| +5 win points taken from 2nd place            | 1,000         | 71%                        | 82%       |

So the score test finds variants that survive longer without winning more, which wins alone cannot see,
and costs some power when a gain is all wins (the win test then runs at alpha / 2m instead of alpha / m).
With the baseline's spread (0.377) and a 0.05 score target, the plan needs 896 games per arm for one variant
(992 for wins alone), 1,080 for two (1,256) and 1,272 for four (1,520), in blocks of 8. That smaller plan
guarantees the planned power for a 0.05 score gain; a 5-point win gain that comes from 2nd places moves the
score by only 0.025 and gets less than the planned power at that sample.

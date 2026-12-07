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
- Players last seen in the same unbroken run of `Damage` / `Life` lines (no `Turn` or other line between,
  e.g. one combat damage step or one spell hitting everyone) lose together and tie: state-based actions see
  them all at once (CR 704.3, 704.5a). The hand-checked captures above have no such case; their placements
  are unchanged by this rule.
- Players who lose to an opponent's alternate win (`has lost because an opponent has won by spell`, CR
  104.2b) lose at the same moment and tie.
- A game nobody won (clock stop, draw): no one is 1st; the survivors tie above every player already out, so
  four survivors are all 4th (score 0, the same as the win test, which counts the game as nobody's win), and
  two survivors are both 2nd.
- No placements when the result could not be read (truncated output, no winner read) or the game was killed
  by our wall clock (no result block at all). Such a game still counts in the arm's `games` (as a game
  nobody won, for the win test) but not in `placeGames`, so the score test simply has fewer games.

Known gaps:

- A player who loses without being hit and not on its own turn is dated by an earlier line, so it can be
  placed too low: "target player loses the game" effects cast on another player's turn (CR 104.3c), and
  poison counters added without damage, e.g. by proliferate (CR 704.5c; Forge logs no `Damage` or `Life`
  line for them). Rare in the archetype pods; it moves a place, never the winner.
- `endReason` still picks the last loser by last hit only, so a game whose last loser decked on its own turn
  can report the earlier loser's reason. Placements use the stricter rule above.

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
  pointing opposite ways stay inconclusive. The page shows the smaller adjusted p of the deciding direction;
  when the score test carries the verdict on its own, the card says "Proven on placement score" with the
  score interval, then the win-rate range.
- **Design:** `designExperiment({ scoreSd })` sizes both tests at alpha / 2m. `requiredScoreGames` is
  2 ((z_a + z_b) sd / effect)^2 with sd from the baseline arm (`scoreSd` of its counts; the page uses it once
  the baseline has 100 placed games). `requiredGamesPerArm` is the **larger** of the two needs, in practice
  the win test's at alpha / 2m, so the page's promise ("needed to detect a gain of 5 points") holds on the win
  test alone and the score test is extra power. Both minimum detectable effects are reported
  (`minDetectableEffect`, and `score.minDetectableEffect` in the "Smallest gain it can see" hint). Without
  `scoreSd` the design is exactly the win-rate design (the gate scripts use that).

### What it buys (simulation, seeded, core `judge`)

Places drawn independently per game; baseline 25% in every place (mean score 0.425, sd 0.377) unless noted.
"Wins only" judges the same games without placements (Holm over the win tests alone, alpha / m).

| Case                                                 | Games per arm | "better" with score + wins | wins only |
| ---------------------------------------------------- | ------------- | -------------------------- | --------- |
| Null variant, 2,000 runs                             | 400           | 3.6% (worse 4.1%)          | 3.9%      |
| Null, uneven places (30 / 15 / 25 / 30%), 2,000 runs | 400           | 3.4% (worse 3.9%)          | 5.3%      |
| Null, 3 variants, any called better, 2,000 runs      | 400           | 3.7% (worse 3.7%)          | -         |
| Flat win rate, 7 points more 2nds, fewer 4ths        | 1,256         | 69%                        | 5%        |
| +5 win points taken from 4th place                   | 1,256         | 94%                        | 91%       |
| +5 win points taken evenly from 2nd, 3rd and 4th     | 1,256         | 85%                        | 91%       |
| +5 win points taken from 2nd place                   | 1,256         | 83%                        | 91%       |

1,256 is the plan for one variant with placements (the win test's need at alpha / 2 = 0.025). The plan needs
1,256 games per deck for one variant, 1,520 for two and 1,784 for four (blocks of 8), against 992, 1,256 and
1,520 for wins alone at alpha / m: more games, so that a 5-point win gain keeps at least the planned 80% power
(83 to 94% above) even though the win test now shares its Holm family with the score test. In exchange the
score test finds variants that survive longer without winning more, which wins alone cannot see (69% against
5%). The false-positive rates stay under alpha in every null case, as Holm guarantees.

## Goldfish pre-filter (T-121a)

The upgrader can propose more variants than Forge can test in a night (Forge needs about 1,000 games per deck
to see a 5-point gain, and a night is about 2,200 games). The pre-filter decides which variants get those
games. It does not decide which variant is better: Forge does.

### What it does

- The optimiser page asks `proposeVariants` for up to 12 candidates (`PREFILTER_CANDIDATES`).
- `prefilterVariants` (`packages/core/src/optimise/prefilter.ts`) plays the baseline and every candidate in the
  goldfish engine, 1,000 games each (`PREFILTER_GAMES`), and scores each game with the T-113 objective
  (`gameScore`: the turn the plan is online, every commander cast or a combo assembled, minus 0.05 per mana
  spent; lower is better).
- Every deck plays the same game seeds: game i uses `createRng(deriveSeed(seed, i))` (`playPolicy`). The
  difference is paired per game, and `pairedInterval` gives the mean of variant − baseline with a 95% interval.
  Negative means the variant is faster in the goldfish.
- The candidates are ranked by that mean; the page keeps the best `MAX_VARIANTS` it was asked for (1 to 4)
  and shows each one's delta as "Goldfish estimate, not a result".
- A variant that fails deck validation (more errors than the baseline, or a new kind of error) or that the
  goldfish cannot compile or play is dropped with a reason. Nothing throws.
- "Skip goldfish filter" on the page restores the behaviour before T-121a: the upgrader's top picks, in its
  own order, go to Forge.
- The switch changes which variants, and so which deck keys, go in the request: results published for one
  setting do not show under the other. It is not kept in the URL; the page opens with the filter on.
- `scripts/gate/optimise-request.mjs --prefilter` does the same for the gate's weakened deck: it makes more
  candidates (all cards restored, the best half, the other half, each card alone), scores them with the same
  core function and keeps as many as it would without the filter.

Deviation from the card: the card says "run `runBatch` on the same seeds". `runBatch` uses one random
generator for a whole batch, so two different decks drift apart after the first game that draws a different
number of random numbers, and the pairing is lost. The filter uses `playPolicy` (tune.ts) instead, which
seeds every game on its own, with the default policy (`DEFAULT_POLICY` plays card for card like no policy).

Cost: 13 decks x 1,000 games. In Node this is well under a second for a small test deck; the page runs it on
the main thread in steps of 200 games with a yield between steps and shows progress.

### What it claims

- Among the candidates, the ones with the lowest goldfish score get the plan online soonest (or spend the most
  mana) against no opposition, on the same shuffles as the baseline.
- The interval is the uncertainty of that goldfish difference only, on these 1,000 seeds.

### What it does not claim

- Goldfish has no opponents. It cannot see what removal, counterspells, board wipes, protection, lifegain or
  any interaction are worth, nor how a card fares against a real table. A variant that adds removal for a
  ramp spell will usually score worse in the goldfish even when it wins more games in Forge.
- Cards the engine does not model (`coverage.unmodelled`) count as blanks: a swap between two unmodelled
  cards scores about 0.
- A goldfish delta is never a verdict. Only Forge's win rates, judged by `judge` with Holm correction, say
  "better" or "worse". The judge, the experiment design and the gate are unchanged by the filter.
- The ranking can drop a variant that Forge would have called better (most likely an interaction-heavy one).
  If that matters for a deck, switch the filter off.

### Data for later

Every deck in an optimise request made with the filter carries `meta.goldfish` (the runner ignores `meta`;
`deckKey` reads only the list, so keys are unchanged):

```json
{
  "role": "variant",
  "note": "goldfish estimate, not a result",
  "games": 1000,
  "seed": 121,
  "candidates": 12,
  "rank": 1,
  "delta": -0.31,
  "lo": -0.38,
  "hi": -0.24,
  "se": 0.036
}
```

The baseline has `role: "baseline"` with games, seed and candidates. A later task can line up these goldfish
deltas with Forge's win-rate differences for the same keys and measure how well the filter predicts Forge.

## First real run with the filter and placements (forge-nightly 47715230944, 2026-12-07)

Request: `optimise-request.mjs --prefilter` for the weakened Edgar Markov (8 staples swapped for vanilla creatures), 11 candidates scored, the top 2 sent (restore all 8, restore the best 4). 728 games per arm, 364 groups, no timeouts reported in the night file. Night file `forge/optimise-2026-12-06-c56a86875069edb3.json.gz` (placements recorded for all 728 games per arm).

| Variant        | Goldfish delta (lower is better) | Forge win rate | Forge diff vs baseline (35.4%) | Placement score diff | Verdict (this night) |
| -------------- | -------------------------------- | -------------- | ------------------------------ | -------------------- | -------------------- |
| restore all 8  | -0.98                            | 40.1%          | +4.7 points (adj. p 0.13)      | +0.030 (adj. p 0.27) | inconclusive         |
| restore best 4 | -0.62                            | 35.0%          | -0.4 points                    | +0.010               | inconclusive         |

Read together with the earlier F12 night (992 games per arm, same baseline and restored decks): 1,720 games each, baseline 618 wins (35.9%), restored 690 (40.1%), +4.2 points, one-sided pooled z about 2.5 (p about 0.006, unadjusted). So the restore-all effect is real but small; one night of 728 games cannot call it, as the design said (minimum detectable 6.6 points).

What this says about the new parts:

- Goldfish order matched Forge order here (all 8 > best 4 > nothing), but both effects are small, so two variants say little about how well the filter predicts. The goldfish delta is 20 to 30 times larger in size than Forge's (one is turns of plan speed, the other is win probability); do not read them on one scale. Only a rank correlation over many decks and swaps can show whether it helps.
- Placement score added no power on this deck: the score diff is +0.030 on a standard deviation of 0.42 (z about 1.6) against z about 1.8 for the win rate. Place and win are strongly tied here, because seats that do not win are mostly eliminated late or in similar order. The score test also costs a Holm slot (four tests instead of two), which is why the adjusted p of the win test went up. Keep it (it never hurts type I error) but do not count on it to shrink the budget.
- Placements are only in the new night file, so the earlier night is judged on wins only when the two are added (placeGames 728 of 1,720).

Consequence for T-121c: with effects of 4 points per 8 good cards, a single swap is worth about half a point, far below anything 728 games per arm can see. Successive halving on single swaps would spend its first rounds on noise. Reasonable next design: judge swap groups (all ramp, all removal, all draw), and use the goldfish only to order groups and to size structural changes (T-121d), where goldfish effects are large.

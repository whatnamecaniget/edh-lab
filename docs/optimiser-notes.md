# Optimiser notes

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

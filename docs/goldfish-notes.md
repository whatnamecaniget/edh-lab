# Goldfish simulator notes

Notes on the goldfish simulator (`packages/core/src/sim`) that do not fit in code comments.

## Play-policy search (T-113)

`tunePolicy` (`sim/tune.ts`) searches the engine's play decisions, a 12-field `Policy` (`sim/policy.ts`),
for one deck. `DEFAULT_POLICY` is the engine's behaviour before T-113: a game played with it is identical,
card for card, to one played without a policy (checked against `origin/main` by a hash of five bench runs, and
by the "default policy" tests). The script `scripts/tune/tune.mjs` and the manual workflow
`.github/workflows/policy-tune.yml` write `policy/<deckKey>.json` to `data`.

### Objective: mean key turn, not median (deviation from the card)

The card asks for the "median turn the commander is cast or the combo fires, mana spent". The search instead
minimises, per game, `keyTurn - manaWeight * manaSpent` and averages it over games:

- `keyTurn`: the turn every commander has been cast, or a combo was assembled, whichever comes first;
  `maxTurns + 1` when neither happened.
- `manaSpent`: all mana spent over the game's turns.

The median is a whole turn. It moves only when half the games cross a turn boundary, so it cannot rank
policies that differ by a few percent of games, and it has no usable paired interval. The mean is smooth, and
its paired differences (every policy meets the same shuffles) have tight intervals. The median is still
reported for both policies (`heldOut.before.keyTurn.median`, `heldOut.after.keyTurn.median`).

### Seeds: selection, ablation, held-out

Game i of a run seeded s uses `createRng(deriveSeed(s, i))`. Three ranges that never share a seed
(`deriveSeed(s, ·)` is one-to-one on 32-bit indices):

| games     | indices         | used for                                   |
| --------- | --------------- | ------------------------------------------ |
| selection | 0 … 2^30 − 1    | random search, local refinement, tie prune |
| ablation  | 2^30 … 2^31 − 1 | prune with a margin                        |
| held-out  | 2^31 … 2^32 − 1 | the only numbers reported                  |

The same seed replays the same games, so the workflow seeds each run with its run id; give a seed only to
reproduce a run.

### Prune with a margin

After the refinement, each changed field is put back to its default in turn on the ablation games. The field
that helps least goes back for good while reverting it costs no more than `pruneMargin` (2) paired standard
errors; this repeats until every remaining field helps by more than 2 SE. The held-out report is for the
pruned policy.

### Claim

`improved` (and the tuned policy published as `policy`) only when, on held-out games:

1. the 95% interval of the paired objective difference (tuned − default) lies entirely below zero;
2. its mean gain is at least `minEffect` (0.02);
3. the key turn is not worse: the mean paired key-turn difference is ≤ 0.

The key-turn and mana-spent differences are reported separately, each with its interval
(`heldOut.keyTurnDifference`, `heldOut.manaDifference`), with the trade-off in one sentence
(`heldOut.tradeOff`) and the reason for the published policy (`verdict`).

### Mana weight 0.05

First local runs used 0.01 per mana. Four archetype decks from `data` (2026-12-06), seed 1, default budgets,
held-out 10,000 games per policy, tuned − default per game:

| deck                      | weight | fields kept | key turn             | mana spent           | published             |
| ------------------------- | ------ | ----------- | -------------------- | -------------------- | --------------------- |
| Zhulodok, Void Gorger     | 0.01   | 7           | −0.64 [−0.68, −0.59] | −0.42 [−0.70, −0.15] | tuned                 |
| Zhulodok, Void Gorger     | 0.05   | 6           | −0.59 [−0.63, −0.55] | −0.29 [−0.56, −0.03] | tuned                 |
| Shirei, Shizo's Caretaker | 0.01   | 5           | −0.52 [−0.56, −0.49] | −1.43 [−1.53, −1.33] | tuned                 |
| Shirei, Shizo's Caretaker | 0.05   | 7           | −0.54 [−0.58, −0.50] | −1.42 [−1.52, −1.32] | tuned                 |
| Tifa Lockhart             | 0.01   | 2           | 0.00                 | +0.11 [+0.06, +0.16] | default (gain < 0.02) |
| Tifa Lockhart             | 0.05   | 2           | 0.00                 | +0.11 [+0.06, +0.16] | default (gain < 0.02) |
| Atraxa, Praetors' Voice   | 0.01   | 3           | −0.20 [−0.23, −0.17] | −1.35 [−1.49, −1.21] | tuned                 |
| Atraxa, Praetors' Voice   | 0.05   | 2           | −0.10 [−0.11, −0.09] | +0.17 [+0.10, +0.23] | tuned                 |

At 0.01 a policy losing 1.35 mana a game is charged 0.014 turns, which is below the noise of the search: mana
spent hardly enters the choice. At 0.05 the same loss costs 0.07 turns, so the search prefers policies that do
not give mana away. On Atraxa it then found a policy that is better on both counts, instead of one that trades
mana for a faster key turn. A turn still outweighs a lot of mana: 20 mana per turn, while these decks spend
30–40 mana in ten turns. Where a deck really has to trade (Shirei: about half a turn earlier for 1.4 mana less),
the trade is kept and stated in `tradeOff`. The key-turn guard in the claim stops mana from ever buying a later
plan. The cost: on Atraxa the key-turn gain is smaller (−0.10 against −0.20). Use `--mana-weight 0.01` if the
key turn is all that matters.

### Cost

Measured locally with the defaults: 8–31 s per deck, typically 200–500k games. The worst case (10 full
refinement rounds plus an ablation prune of all 12 fields) is about 1M games.

### Limits

- The policy is confirmed as a whole on held-out games, not field by field: the prune only shows each kept
  field helps more than 2 SE given the others, on games that are neither selection nor held-out.
- `holdOnceMana` holds single-use mana only while a commander is in the command zone, or the deck has combos
  and none has been assembled yet; after that it is spent as usual.
- `runBatch`, the runner and the web worker take an optional policy (T-117). The goldfish page offers "Use tuned
  play" (default off) when `data/policy/<deckKey>.json` exists; the tuned mulligan rule replaces the page's rule.

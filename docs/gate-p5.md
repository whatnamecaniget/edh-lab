# Gate P5: optimiser and play guides (F12, F13)

Status: **pending run**. There is no real optimise run and no real guide on the `data` branch yet, so both rows
print PENDING (checked 2026-12-06: `forge/optimise-totals.json.gz` and `guide/*.json` absent). The gate script and
its tests are done (T-099); the gate is closed when a real run makes every row PASS. If a row FAILs, mark the gate
failed here and list the blocking task.

## Rows

| Row | Rule                                                                         | How it is checked                                                                                                                                          |
| --- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F12 | At least one variant is `better` than its baseline at Holm-adjusted p < 0.05 | core `judge` over `forge/optimise-totals.json.gz`; one experiment per `forge/optimise-<date>-<experiment>.json.gz` (baseline, variant arms, planned games) |
| F13 | Every guide passes the card-name check                                       | core `checkGuide` on every `guide/*.json`                                                                                                                  |

F12 details: only runs the totals hold count. `minGames` per experiment is the games the design planned per arm
(sum over its runs of `groups.planned x gamesPerPod`); below that a variant stays inconclusive, so a half-finished
experiment reads "no verdict yet" and not a false PASS (override with `--min-games`). Totals add up per deck
key, so a baseline reused in several experiments is judged on all its games.

F13 details: with `--request <file>` (the request the guides were written from) each guide is re-checked against
its full deck (names, only deck cards outside matchup notes, card count, colour identity, commanders); the deck is
matched by `deckKey`, then by `deckId`. Without it the guide file alone is checked: the recorded `check.ok` must be
true, and every `[[Card Name]]` in the text and every card in `check.cards` must be a real card in `cards.json.gz`.
Pass `--request` for the real gate.

## Run it

```
git fetch origin data --depth 1
node scripts/gate/optimise-gate.mjs --request request.json   # prints PASS / FAIL / PENDING per row, exit 0
node scripts/gate/optimise-gate.mjs --request request.json --strict --out gate-p5-report.md   # exit 1 on FAIL
```

Other options: `--data <dir>` (an extracted `data` branch instead of `origin/data`), `--alpha`, `--min-games`.
Tests: `node --test scripts/gate/optimise-gate.test.mjs` (synthetic data, also run by CI's
`node --test "scripts/**/*.test.mjs"`).

## Produce the real run

1. **F12, weakened baseline.** Build a baseline that is deliberately worse so the effect is large enough to detect
   in one night: take a good list and swap about 8 of its best cards (the ones the optimiser should put back)
   for filler (vanilla creatures, off-plan cards). Variants: the original list, and optionally one or two other
   tweaks. In the app open `/lab/optimise/`, put the weakened list first (the baseline) and the variants after
   it, and copy the request it builds: `{ schema: 1, games, opponents: "archetypes", purpose: "optimise",
   gauntlet }`. Use enough games for the design (the page shows the planned games per arm).
2. Actions > forge-nightly > Run workflow, paste the request. The merge job writes
   `forge/optimise-<date>-<experiment>.json.gz` and updates `forge/optimise-totals.json.gz` on `data`.
3. **F13.** Actions > guide > Run workflow with a request holding the decks to write (the same request JSON
   works; `games` and `opponents` are ignored). Needs the `CLAUDE_CODE_OAUTH_TOKEN` secret (docs/guide-notes.md).
   Guides land in `guide/<deckKey>.json`. Keep that request file for `--request`.
4. Run the gate (above). When every row is PASS, replace the status line at the top with the date, the run ids and
   the printed table.

## Blocking tasks if a row fails

- F12 FAIL with complete data: the variant did not beat even a weakened baseline: look at T-093 (design and
  judge) and T-094 (experiment planning and merge), and the variant lists. "no verdict yet" means run more games.
- F13 FAIL: T-095 to T-098 (guide schema, checker, prompt, writer); the printed problems name the card.

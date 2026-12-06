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

F12 details: only runs the totals hold count. A verdict needs the full design: `minGames` per experiment is the
larger of the games the runs planned per arm (sum of `groups.planned x gamesPerPod`) and the design's
`requiredGamesPerArm`, computed with core `designExperiment` and the optimiser page's own settings
(`apps/web/src/lib/optimise/model.ts`: one night of 2,192 games, minEffect 0.05, 8 seats, the experiment's
variants). Three arms need 1,256 games per arm, which is two nights: after night 1 (728 each) the row prints
"no verdict yet" (FAIL), not a PASS, however large the difference. Judging only once the planned sample is in
keeps the false-positive rate at its design level; looking after every night would inflate it. `--min-games`
overrides the threshold (only for checks, not for the real gate). Totals add up per deck key, so a baseline
reused in several experiments is judged on all its games. A variant or baseline missing from the totals is an
ERROR row and FAILs F12. A run in the totals without a night file with `inTotals: true` prints a warning.

With several experiments each is judged on its own (Holm over its own variants) and no correction is applied
across experiments; the output says so. Use `--experiment <id>` (the id or a unique prefix, as in
`optimise-<date>-<id>.json.gz`) to judge only the weakened-baseline experiment. Night files are read only
directly in `forge/`, not in subfolders such as `forge/ai-experiment/`.

F13 details: with `--request <file>` (the request the guides were written from) each guide is re-checked against
its full deck (names, only deck cards outside matchup notes, card count, colour identity, commanders); the deck is
matched by `deckKey`, then by `deckId`. Without it the guide file alone is checked, and F13 prints "PASS (names only)" and the gate ends "PASSED (partial)": only names were checked, not the deck. The check is: the recorded `check.ok` must be
true, and every `[[Card Name]]` in the text and every card in `check.cards` must be a real card in `cards.json.gz`.
Pass `--request` for the real gate.

## Run it

```
git fetch origin data --depth 1
node scripts/gate/optimise-gate.mjs --request request.json   # prints PASS / FAIL / PENDING per row, exit 0
node scripts/gate/optimise-gate.mjs --request request.json --experiment <id>   # judge one experiment
node scripts/gate/optimise-gate.mjs --request request.json --strict --out gate-p5-report.md   # exit 1 on FAIL
```

A data source that cannot be read (`origin/data` not fetched, a bad `--data` directory) and bad option values exit 2; they never read as PENDING.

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

## Result (2026-12-06, session 13)

F12 **PASS**: optimise run forge-nightly 47615075161 (T-118 request, `--no-half`). Weakened Edgar Markov baseline 360/992 (36.3%), original deck 398/992 (40.1%), difference +3.8 points, adjusted p 0.040, better. It is a thin pass: restoring eight staples moved the win rate by under four points and the p value is close to 0.05.

F13 **PENDING**: no guide on `data`. The repo has no Actions secrets, so `guide.yml` cannot run until the owner adds `CLAUDE_CODE_OAUTH_TOKEN`. Gate status: pending (F13).

## Update (2026-12-06, secret added)

F13 **PASS**: guide.yml run 47669507379 wrote guide/46082da933037180.json for the restored deck; `optimise-gate.mjs --request` checked it against the full deck: 1 of 1 passes. **Gate P5: PASSED** (F12 is a thin pass, see above).

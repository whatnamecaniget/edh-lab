# Gate P4 run (2026-12-06 nightly, data from git ref origin/data)

**Gate P4: PASS.** 5 of 5 rows pass.

| Row | Check                                                                              | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                 | Result |
| --- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| F9  | >= 2,000 games in one nightly within free Actions limits, win rates with intervals | run 47574133622: 2,184 games, 16 shards, longest 106.1 min, 1,329 runner min, public repo; stats recomputed with core mergeResults identical; seat bias p 0.13; parser agrees with the results on 270/270 of this night's kept log games (0 more kept log games are leftovers of earlier runs)                                                                                                                                           | PASS   |
| F10 | every claim in a sample matchup report has resolvable evidence                     | 3 real decks (best, median, worst win rate): Valgavoth, Harrower of Souls: 54 claims, 292 pod refs all in results, 16 linked replays: 16 open and agree, 0 show another game; Tifa Lockhart: 36 claims, 292 pod refs all in results, 36 linked replays: 36 open and agree, 0 show another game; Urza, Lord High Artificer: 52 claims, 292 pod refs all in results, 62 linked replays: 62 open and agree, 0 show another game; 0 problems | PASS   |
| F11 | any 5 nightly games open and play to the end                                       | 5 random replays (seed 20261205): 5 open, play to the last frame and agree with the results. Over all 270 replays: 270 of 270 from this night's run pass, 0 are leftovers of earlier runs that show another game than their pod record                                                                                                                                                                                                   | PASS   |
| CAL | calibration table within tolerance, or a follow-up task per miss                   | run 47571615299: pooled verdict ok; 3 toleranced metrics all ok; 11 per-deck misses and 1 harness-excluded deck informational; re-run from the raw logs identical                                                                                                                                                                                                                                                                        | PASS   |
| UNK | unknown cards < 2% of archetype cards                                              | 0 unknown card names in the 2,184-game night (0 of 1,622 distinct archetype cards = 0.00%; 3,000 slots, 0 unmatched); all archetype cards present in cards.json: true                                                                                                                                                                                                                                                                    | PASS   |

## (1) F9: games per night and win rates

Nightly run [47574133622](https://github.com/whatnamecaniget/edh-lab/actions/runs/47574133622) (forge-nightly (workflow_dispatch), gh): 2,184 games played of 2,190 planned, 16 shards, longest shard 106.1 min (job limit 360), wall time 102.7 min, 16 jobs adding up to 1,329 runner minutes, 16 concurrent jobs (limit 20), public repo (gh: private = false), so the minutes are free. Forge 2.0.16.

Games: 2,184 (1,092 Forge processes of 2 games). Ends: life 1875, poison 117, timeout 125, commander 23, decked 20, altwin 18, draw 6. Decided 2,053 (94.0%); clock stops 125 (5.7%); skipped pods 3; failures 0; retries 0; Forge time per game 61.6 s. Seat bias: wins by seat 512/556/502/483 (expected 513.25 each), chi-square 5.59 on 3 df, p 0.133 (recomputed with core `seatBias`; the summary says 0.133).

Stats recomputed with core `mergeResults` over the 2,184 pods: identical to the published stats. 30 archetype decks, 290 to 292 games each, 2,053 wins in total (fair share 25%; draws and clock stops count as no win, so the mean win rate is 23.5%). Intervals are Wilson 95% (core `winRate`); "vs 25%" is the exact binomial test of core `compareToBaseline` (not corrected for 30 comparisons; the fair share is below 25% when games end with no winner).

Parser check: the repo's `parseSimOutput` over the 135 kept logs on `data` (270 games, parser warnings: 0). 270 games belong to this night (Forge's printed game time equals the results file's `ms`) and all agree with the results on winner, end reason and turns. The other 0 games (0 logs) are leftovers of earlier runs on the same date: pod ids restart at a0001 on every run, so the kept logs and replays of an earlier run stay under ids this night's results reuse (see rows 2 and 3).

| Deck                          | Archetype                      | Games | Wins | Win rate | 95% interval   | vs 25%           | Mean win turn | No winner |
| ----------------------------- | ------------------------------ | ----- | ---- | -------- | -------------- | ---------------- | ------------- | --------- |
| Valgavoth, Harrower of Souls  | politics/group-slug            | 292   | 142  | 48.6%    | 43.0% to 54.3% | above (p <0.001) | 36.0          | 6         |
| Y'shtola, Night's Blessed     | control/control                | 290   | 138  | 47.6%    | 41.9% to 53.3% | above (p <0.001) | 40.5          | 11        |
| Atraxa, Praetors' Voice       | aggro/infect                   | 292   | 125  | 42.8%    | 37.3% to 48.5% | above (p <0.001) | 37.8          | 4         |
| Edgar Markov                  | tribal/vampires                | 290   | 119  | 41.0%    | 35.5% to 46.8% | above (p <0.001) | 35.9          | 12        |
| The Ur-Dragon                 | tribal/dragons                 | 292   | 117  | 40.1%    | 34.6% to 45.8% | above (p <0.001) | 34.6          | 19        |
| Miirym, Sentinel Wyrm         | midrange/clones                | 292   | 100  | 34.2%    | 29.0% to 39.9% | above (p <0.001) | 35.1          | 12        |
| Pantlaza, Sun-Favored         | tribal/dinosaurs               | 292   | 87   | 29.8%    | 24.8% to 35.3% | above (p 0.068)  | 39.9          | 26        |
| Zhulodok, Void Gorger         | tribal/eldrazi                 | 292   | 87   | 29.8%    | 24.8% to 35.3% | above (p 0.068)  | 40.2          | 39        |
| Bello, Bard of the Brambles   | enchantments/enchantress       | 290   | 81   | 27.9%    | 23.1% to 33.4% | above (p 0.249)  | 34.9          | 7         |
| Teysa Karlov                  | graveyard/sacrifice            | 292   | 77   | 26.4%    | 21.6% to 31.7% | above (p 0.589)  | 40.1          | 14        |
| Sythis, Harvest's Hand        | enchantments/auras             | 290   | 73   | 25.2%    | 20.5% to 30.5% | above (p 0.946)  | 39.3          | 29        |
| Teval, the Balanced Scale     | graveyard/reanimator           | 290   | 73   | 25.2%    | 20.5% to 30.5% | above (p 0.946)  | 40.8          | 15        |
| Lathril, Blade of the Elves   | tribal/elves                   | 292   | 73   | 25.0%    | 20.4% to 30.3% | even             | 37.9          | 15        |
| Arabella, Abandoned Doll      | aggro/aggro                    | 290   | 66   | 22.8%    | 18.3% to 27.9% | below (p 0.416)  | 36.4          | 15        |
| Anti-Venom, Horrifying Healer | aggro/voltron                  | 290   | 65   | 22.4%    | 18.0% to 27.6% | below (p 0.342)  | 44.8          | 25        |
| Tifa Lockhart                 | ramp/lands-matter              | 292   | 65   | 22.3%    | 17.9% to 27.4% | below (p 0.311)  | 33.5          | 17        |
| Krenko, Mob Boss              | tribal/goblins                 | 290   | 64   | 22.1%    | 17.7% to 27.2% | below (p 0.278)  | 33.6          | 16        |
| Hakbal of the Surging Soul    | go-wide/plus-1-plus-1-counters | 292   | 64   | 21.9%    | 17.6% to 27.0% | below (p 0.250)  | 38.3          | 14        |
| Shirei, Shizo's Caretaker     | graveyard/aristocrats          | 292   | 53   | 18.2%    | 14.2% to 23.0% | below (p 0.007)  | 43.2          | 10        |
| Aragorn, the Uniter           | midrange/legends               | 290   | 47   | 16.2%    | 12.4% to 20.9% | below (p <0.001) | 42.1          | 20        |
| Hearthhull, the Worldseed     | ramp/landfall                  | 292   | 44   | 15.1%    | 11.4% to 19.6% | below (p <0.001) | 43.0          | 19        |
| Vivi Ornitier                 | spells/spellslinger            | 292   | 43   | 14.7%    | 11.1% to 19.2% | below (p <0.001) | 37.7          | 5         |
| Breya, Etherium Shaper        | go-wide/tokens                 | 292   | 41   | 14.0%    | 10.5% to 18.5% | below (p <0.001) | 41.8          | 24        |
| Ms. Bumbleflower              | politics/group-hug             | 290   | 39   | 13.4%    | 10.0% to 17.9% | below (p <0.001) | 41.6          | 27        |
| Kilo, Apogee Mind             | combo/proliferate              | 292   | 36   | 12.3%    | 9.0% to 16.6%  | below (p <0.001) | 39.2          | 13        |
| Yuriko, the Tiger's Shadow    | aggro/ninjutsu                 | 290   | 35   | 12.1%    | 8.8% to 16.3%  | below (p <0.001) | 40.2          | 13        |
| Sauron, the Dark Lord         | midrange/amass                 | 290   | 31   | 10.7%    | 7.6% to 14.8%  | below (p <0.001) | 40.7          | 14        |
| Shorikai, Genesis Engine      | artifacts/vehicles             | 292   | 26   | 8.9%     | 6.1% to 12.7%  | below (p <0.001) | 48.5          | 18        |
| The Necrobloom                | graveyard/dredge               | 292   | 24   | 8.2%     | 5.6% to 11.9%  | below (p <0.001) | 37.5          | 34        |
| Urza, Lord High Artificer     | artifacts/artifacts            | 292   | 18   | 6.2%     | 3.9% to 9.5%   | below (p <0.001) | 51.3          | 31        |

## (2) F10: sample matchup reports

Reports built with core `buildMatchupReport` (model features from archetypes.json, roles.json and cards.json; default weights) from the 2,184 real pods, for the decks with the best, median and worst win rate. This script audits every evidence item against the results file, independently of the report code: pod ids exist and contain the subject (and the named opponent), the listed won pods are exactly the pods that deck won, counts equal list lengths, win counts and Wilson intervals equal the recomputed `mergeResults` head-to-head, mean winning turns equal the mean of the listed pods, model terms are known. Core `reportProblems` must also return nothing. Then every referenced pod must exist in the results. A pod's log (`forge/logs/<night>-aNNNN.log.gz`) and replay (`forge/replays/<pod>.json.gz`) are kept only for samples; every replay that does exist is opened with the web loader and must agree with its pod (seats, winner, end reason). The report text names opponents by deck id (the page maps ids to names), so the sample claims below show ids.

| Subject                      | Games | Win rate               | Claims beats/loses/pros/cons/threats | strong/weak/model-only | Evidence items | Pod refs | In results | With log | With replay                                 | Measured claims with a pod that has this night's replay | Problems |
| ---------------------------- | ----- | ---------------------- | ------------------------------------ | ---------------------- | -------------- | -------- | ---------- | -------- | ------------------------------------------- | ------------------------------------------------------- | -------- |
| Valgavoth, Harrower of Souls | 292   | 48.6% (43.0% to 54.3%) | 23/0/2/2/27                          | 24/0/3                 | 105            | 292      | 292        | 16       | 16 (16 open and agree, 0 show another game) | 34 of 51                                                | 0        |
| Tifa Lockhart                | 292   | 22.3% (17.9% to 27.4%) | 0/2/2/3/29                           | 1/2/4                  | 68             | 292      | 292        | 36       | 36 (36 open and agree, 0 show another game) | 28 of 32                                                | 0        |
| Urza, Lord High Artificer    | 292   | 6.2% (3.9% to 9.5%)    | 0/17/3/3/29                          | 15/4/4                 | 100            | 292      | 292        | 62       | 62 (62 open and agree, 0 show another game) | 45 of 48                                                | 0        |

Sample claims and their evidence:

- Valgavoth, Harrower of Souls (beats, strong): Wins 63% of 30 games (46-78%) against 25636214-c6ea-4655-a5e8-98e735da5b05. Fair share is 24%.
  - Forge totals; deck Ms. Bumbleflower; 19 wins of 30 by Valgavoth, Harrower of Souls; interval 45.5% to 78.1%
  - 30 pods; deck Ms. Bumbleflower; 19 wins of 30 by Valgavoth, Harrower of Souls; first pods 2026-12-06-a0513-g1, 2026-12-06-a0513-g2
- Valgavoth, Harrower of Souls (pros, model-only): Model estimates a plus: more removal than a typical deck (13 cards). No goldfish report for 5401439c-4068-4490-8d53-8ffd0026dd7d, so its speed is assumed average.
  - model term removal of Valgavoth, Harrower of Souls
- Tifa Lockhart (pros, strong): Wins on turn 33.5 on average (31.7-35.3). Opponents in its pods win on turn 37.5 (36.4-38.5).
  - 65 pods; deck Tifa Lockhart; 65 wins of 65 by Tifa Lockhart; mean turn 33.5; first pods 2026-12-06-a0065-g1, 2026-12-06-a0065-g2
  - 210 pods; 210 wins of 210 by opponents; mean turn 37.5; first pods 2026-12-06-a0417-g1, 2026-12-06-a0417-g2
- Urza, Lord High Artificer (loses to, strong): Wins 0% of 30 games (0-11%) against 7e6b9b59-cd68-4e3c-827b-38833c92d6eb. Fair share is 25%.
  - Forge totals; deck Atraxa, Praetors' Voice; 0 wins of 30 by Urza, Lord High Artificer; interval 0.0% to 11.4%
  - 30 pods; deck Atraxa, Praetors' Voice; 0 wins of 30 by Urza, Lord High Artificer; first pods 2026-12-06-a0033-g1, 2026-12-06-a0033-g2

## (3) F11: replays open and play to the end

Replays on `data`: 270 files in `forge/replays` (280,267 frames) from 135 Forge processes; 270 open with the web loader. 5 are picked with a seeded shuffle (seed 20261205). Each is opened with the web viewer's own loader (`decodeReplayBytes`: gunzip, JSON, schema validation) and stepped with the viewer's playback state machine (`step`, then `play` and `tick`) to the last frame, which must carry the winner and end reason and agree with the results file (seat names, winner seat, end reason, first seat).

| Game id             | Seats (winner bold)                                                                                     | Frames | End reason (replay) | Results file says               | From this night | Opens, plays to end, agrees |
| ------------------- | ------------------------------------------------------------------------------------------------------- | ------ | ------------------- | ------------------------------- | --------------- | --------------------------- |
| 2026-12-06-a0463-g1 | The Necrobloom / Pantlaza, Sun-Favored / **Y'shtola, Night's Blessed** / Teval, the Balanced Scale      | 1039   | life                | life, Y'shtola, Night's Blessed | yes             | yes                         |
| 2026-12-06-a0027-g2 | Zhulodok, Void Gorger / Vivi Ornitier / Shorikai, Genesis Engine / The Ur-Dragon                        | 991    | timeout             | timeout, no winner              | yes             | yes                         |
| 2026-12-06-a0548-g2 | Kilo, Apogee Mind / **Sythis, Harvest's Hand** / Yuriko, the Tiger's Shadow / Shirei, Shizo's Caretaker | 1263   | life                | life, Sythis, Harvest's Hand    | yes             | yes                         |
| 2026-12-06-a0390-g2 | Anti-Venom, Horrifying Healer / Shorikai, Genesis Engine / **Edgar Markov** / Ms. Bumbleflower          | 551    | life                | life, Edgar Markov              | yes             | yes                         |
| 2026-12-06-a0008-g2 | Shirei, Shizo's Caretaker / Krenko, Mob Boss / Y'shtola, Night's Blessed / Shorikai, Genesis Engine     | 1292   | timeout             | timeout, no winner              | yes             | yes                         |

All 270 replays: **270 belong to this night's run and all pass** (open, play to the last frame, seats, winner, end reason and first seat equal the results); **0 are leftovers** of earlier runs on the same date (an earlier run's kept replay under an id this night's results reuse; its log's game time differs from the results' `ms`, and in nearly all of them the four decks differ). End reasons of all replays: life 133, timeout 125, commander 3, altwin 2, poison 3, decked 4.

Browser side (not re-run here): the Playwright spec `apps/web/e2e/replay.spec.ts` plays a fixture to the last frame and checks the winner and reason line (T-081; CI results on `ci-status`).

## (4) Calibration: goldfish vs Forge

Calibration run [47571615299](https://github.com/whatnamecaniget/edh-lab/actions/runs/47571615299) (forge-calibrate (workflow_dispatch), gh): 3,600 games of 3,600, 6 shards, longest 99.5 min, 524 runner minutes (8 jobs), clock 60 s, 153 clock stops (4.3%), skipped pods 0, failures 0. re-run from the 720 raw logs (calibrate.mjs: 10,000 goldfish games per deck, seed 1, 7 turns) gives a pooled verdict section identical to the published one.

Pooled verdict (published `forge/calibration-latest.md`): status **ok**. Per metric: the mean of the decks' Forge minus goldfish deltas with a 95% interval over decks; a miss is a whole interval outside the tolerance.

| Metric                               | Decks | Forge                          | Goldfish                         | Mean delta F-G (95% CI over decks) | Tolerance | Result |
| ------------------------------------ | ----- | ------------------------------ | -------------------------------- | ---------------------------------- | --------- | ------ |
| Commander cast turn (cast by turn 7) | 29    | 4.79 (4.50 to 5.07), n=2751    | 4.05 (3.67 to 4.44), n=255186    | +0.73 (+0.52 to +0.94)             | ±0.75     | ok     |
| Commander not cast by turn 7         | 29    | 20.8% (14.4% to 27.3%), n=3475 | 12.0% (5.9% to 18.2%), n=290000  | +8.8 pts (+3.0 pts to +14.7 pts)   | -         | info   |
| Lands in play, turn 3                | 29    | 2.93 (2.91 to 2.94), n=3480    | 3.06 (2.99 to 3.13), n=290000    | -0.13 (-0.20 to -0.07)             | -         | info   |
| Lands in play, turn 5                | 29    | 4.53 (4.48 to 4.59), n=3480    | 4.66 (4.55 to 4.76), n=290000    | -0.13 (-0.22 to -0.03)             | ±0.6      | ok     |
| Lands in play, turn 7                | 29    | 5.98 (5.82 to 6.15), n=3450    | 5.86 (5.73 to 6.00), n=290000    | +0.12 (-0.04 to +0.28)             | -         | info   |
| Games with a mulligan                | 29    | 26.0% (23.2% to 28.7%), n=3480 | 19.1% (18.6% to 19.5%), n=290000 | +6.9 pts (+4.2 pts to +9.6 pts)    | ±10.0 pts | ok     |
| Win turn (won by turn 7)             | 5     | 6.96 (6.85 to 7.07), n=17      | 6.35 (5.87 to 6.84), n=1095      | +0.61 (+0.13 to +1.09)             | -         | info   |

Per deck (informational, about 120 games each): 12 ok, 6 inconclusive, 11 miss (every miss is flagged as a harness effect of the Forge AI, not pooled as a model bug), 1 harness-excluded.

| Deck                          | Status                                                                          | Misses                                         |
| ----------------------------- | ------------------------------------------------------------------------------- | ---------------------------------------------- |
| Tifa Lockhart                 | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Lathril, Blade of the Elves   | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Yuriko, the Tiger's Shadow    | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Sythis, Harvest's Hand        | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Arabella, Abandoned Doll      | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Shorikai, Genesis Engine      | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Hearthhull, the Worldseed     | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Sauron, the Dark Lord         | miss                                                                            | Games with a mulligan (harness)                |
| The Necrobloom                | miss                                                                            | Games with a mulligan (harness)                |
| Y'shtola, Night's Blessed     | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Aragorn, the Uniter           | miss                                                                            | Commander cast turn (cast by turn 7) (harness) |
| Anti-Venom, Horrifying Healer | harness-excluded (Forge AI casts it only with a creature card in its graveyard) | -                                              |

## (5) Unknown cards

Forge prints unknown cards on stderr while loading decks (`unknownToForge`); the nightly collects them in `forge/summary.json` (`unknownCards`, `unknownCardDecks`) and `latest.json`. Night 2026-12-06: **0 unknown card names** (0 decks affected). The 30 archetype decks hold 3,000 card slots and 1,622 distinct cards (commanders included); distinct cards Forge did not know: 0 (0.00%; gate < 2%). Archetype cards missing from cards.json: 0; slots unmatched when the archetypes were built: 0.

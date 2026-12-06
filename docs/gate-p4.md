# Gate P4: F9 to F11 and calibration verification

## Re-check 2026-12-06: Gate P4 PASS

Clean nightly [47586012116](https://github.com/whatnamecaniget/edh-lab/actions/runs/47586012116) (2026-12-06, 2,184 games of 2,190 planned, 16 shards, longest 106.1 min, 0 failures, 0 unknown cards, 3 skipped pods, 125 clock stops, seat bias p 0.13). `node scripts/gate/forge-gate.mjs --strict` on the code the nightly ran (d9ce629) exits 0: F9, F10, F11, CAL and UNK all PASS (all 270 replays belong to this night's run; T-088 fixed the earlier F10/F11 failure). The full generated report is `docs/gate-p4-recheck-2026-12-06.md` (its F9 evidence line still names the pinned run id 47574133622 and its job minutes: the script pins `NIGHTLY_RUN`, see T-100).

Calibration refresh (2026-12-06): forge-calibrate run [47598059565](https://github.com/whatnamecaniget/edh-lab/actions/runs/47598059565) on main 94b6126 (3,590 games, 29 decks, new goldfish engine) gives pooled verdict **ok**: commander cast turn +0.69 against ±0.75, lands turn 5 -0.14 against ±0.6, mulligans +6.3 pts against ±10. `node scripts/gate/forge-gate.mjs --strict` exits 0 with CAL PASS (the re-run from the raw logs is identical). The first re-run differed only because `data` still held the previous night's calibration logs (6,950 games); the gate now re-runs only the logs of the summary's night. The commander cast row is close to its edge (+0.69 of +0.75; a re-run over the previous night's logs too gave +0.72), so watch it after any goldfish engine change.

Run on 2026-12-06 against the `data` branch snapshot of 2026-12-05 23:40Z (commit cdfe9aa): the 2,400-game nightly [47574133622](https://github.com/whatnamecaniget/edh-lab/actions/runs/47574133622) and the calibration run [47571615299](https://github.com/whatnamecaniget/edh-lab/actions/runs/47571615299). Machine: Windows 11, Node 22.23, Git Bash.

**Gate P4 (first run, superseded by the re-check above): FAILED (rows F10 and F11), one cause.** F9, calibration and unknown cards pass. F10 and F11 fail on the data as published: `forge/replays` and `forge/logs` hold 224 of 508 games (44%) that are leftovers of earlier runs on the same date. Pod ids restart at `a0001` on every run, so a leftover replay sits under an id this night's results reuse, and opening it shows a different game than the pod record (in 222 of 224 the four decks differ). The 284 replays of this night's run all open, play to the end and agree with the results. Blocking follow-up: T-088 below.

Reproduce (about 25 s, reads `origin/data`, re-runs the calibration report from the raw logs): `git fetch origin data --depth 1 && node scripts/gate/forge-gate.mjs [--out report.md] [--seed n] [--strict]`. The script prints every table below. By default it exits 0 and states the verdict; `--strict` exits 1 when a row fails.

| Feature | Check                                                          | Evidence                                                                                                                                                                                                                                                                                                                                                                                                    | Result |
| ------- | -------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| F9      | At least 2,000 games a night, free, with win rates + intervals | Run 47574133622: **2,350 games** (2,400 planned), 14 shards, longest shard 101.6 min (job limit 360), 16 jobs = 1,329 runner minutes, public repo so free, 14 concurrent jobs (limit 20), 0 failures, 0 unknown cards, seat bias p 0.33. Stats recomputed from the 2,350 pods with core `mergeResults`: identical to the published stats. 30 archetypes, 304 to 318 games each, Wilson 95% intervals below. | PASS   |
| F10     | Every claim in a sample report has resolvable evidence         | 3 real decks, 151 claims, 290 evidence items: every pod reference (944 in total) exists in the results, every count, interval and mean turn recomputes, `reportProblems` empty. But 80 of the 198 replays linked from those claims are leftovers and open a different game.                                                                                                                                 | FAIL   |
| F11     | Any 5 nightly games open and play to the end                   | All 508 replays open with the web loader and play to the last frame. 284 (this night's) also agree with the results on seats, winner, end reason and first seat. 224 are leftovers that show another game. Of the 5 seeded random picks, 3 agree and 2 are leftovers.                                                                                                                                       | FAIL   |
| Cal     | Table within tolerance, or a follow-up task per miss           | Run 47571615299, 3,480 Forge games over 29 decks: pooled verdict **ok**; all 3 toleranced metrics ok (commander cast turn +0.73 vs +-0.75, lands T5 -0.13 vs +-0.6, mulligans +6.9 pts vs +-10). Re-run from the 720 raw logs reproduces the published pooled verdict exactly. No pooled miss, so no follow-up needed; per-deck rows listed as information.                                                 | PASS   |
| Unknown | Unknown cards < 2% of archetype cards                          | `summary.unknownCards` is empty: **0 of 1,622** distinct archetype cards (0.00%; 3,000 slots, 0 unmatched), all present in `cards.json`.                                                                                                                                                                                                                                                                    | PASS   |

## (1) F9: games per night and win rates

- Run 47574133622 (`forge-nightly`, workflow_dispatch, 2026-12-05 21:57 to 23:40Z): 2,350 games played of 2,400 planned (1,175 Forge processes of 2 games). Wall time 102.7 min, 14 shards of 77 to 102 min each, 16 jobs (plan, shards, publish) adding up to 1,329 runner minutes. The repo is public (`gh repo view`: private = false), so standard-runner minutes are free; the job limit is 6 h and the free plan runs 20 jobs at once, we used 14 and at most 102 min. Forge 2.0.16.
- Ends: life 2,027, poison 105, commander 33, altwin 27, decked 26, draw 7, clock stop 125 (5.3%). 2,218 games (94.4%) had a winner. Skipped pods 25 of about 1,200 (about 2%), failures 0, retries 0, Forge time per game 62.2 s.
- Seat bias: wins by seat 571/554/519/574 (expected 554.5), chi-square 3.45 on 3 df, p 0.327, recomputed with core `seatBias` (the summary says the same).
- Parser: `parseSimOutput` over the kept logs agrees with the results on winner, end reason and turns for all 284 log games of this night, 0 parser warnings over all 508 (so T-085 and T-087 classifications hold).
- Intervals are Wilson 95% (core `winRate`). "vs 25%" is core `compareToBaseline` (exact binomial, uncorrected for 30 comparisons; the fair share is a little under 25% because 5.6% of games have no winner). The spread is wide by design: the archetypes differ in power (bracket 2 to 4), they are not 30 equal decks.

| Deck                          | Archetype                      | Games | Wins | Win rate | 95% interval   | vs 25%           | Mean win turn | No winner |
| ----------------------------- | ------------------------------ | ----: | ---: | -------: | -------------- | ---------------- | ------------: | --------: |
| Y'shtola, Night's Blessed     | control/control                |   310 |  148 |    47.7% | 42.2% to 53.3% | above (p <0.001) |          38.6 |        13 |
| Valgavoth, Harrower of Souls  | politics/group-slug            |   312 |  144 |    46.2% | 40.7% to 51.7% | above (p <0.001) |          36.6 |         6 |
| Edgar Markov                  | tribal/vampires                |   316 |  141 |    44.6% | 39.2% to 50.1% | above (p <0.001) |          37.1 |        16 |
| The Ur-Dragon                 | tribal/dragons                 |   314 |  134 |    42.7% | 37.3% to 48.2% | above (p <0.001) |          34.6 |        16 |
| Miirym, Sentinel Wyrm         | midrange/clones                |   310 |  123 |    39.7% | 34.4% to 45.2% | above (p <0.001) |          33.8 |        12 |
| Atraxa, Praetors' Voice       | aggro/infect                   |   314 |  117 |    37.3% | 32.1% to 42.7% | above (p <0.001) |          38.8 |         4 |
| Zhulodok, Void Gorger         | tribal/eldrazi                 |   310 |  109 |    35.2% | 30.1% to 40.6% | above (p <0.001) |          41.3 |        35 |
| Sythis, Harvest's Hand        | enchantments/auras             |   316 |  106 |    33.5% | 28.6% to 38.9% | above (p <0.001) |          42.6 |        21 |
| Pantlaza, Sun-Favored         | tribal/dinosaurs               |   318 |  100 |    31.4% | 26.6% to 36.7% | above (p 0.009)  |          40.9 |        15 |
| Bello, Bard of the Brambles   | enchantments/enchantress       |   314 |   86 |    27.4% | 22.8% to 32.6% | above (p 0.329)  |          35.8 |        14 |
| Teysa Karlov                  | graveyard/sacrifice            |   314 |   85 |    27.1% | 22.5% to 32.2% | above (p 0.397)  |          41.4 |        18 |
| Lathril, Blade of the Elves   | tribal/elves                   |   304 |   76 |    25.0% | 20.5% to 30.2% | even             |          38.6 |        15 |
| Teval, the Balanced Scale     | graveyard/reanimator           |   310 |   75 |    24.2% | 19.8% to 29.3% | below (p 0.793)  |          39.9 |        17 |
| Krenko, Mob Boss              | tribal/goblins                 |   316 |   75 |    23.7% | 19.4% to 28.7% | below (p 0.649)  |          33.2 |        18 |
| Anti-Venom, Horrifying Healer | aggro/voltron                  |   312 |   67 |    21.5% | 17.3% to 26.4% | below (p 0.170)  |          44.8 |        20 |
| Arabella, Abandoned Doll      | aggro/aggro                    |   318 |   64 |    20.1% | 16.1% to 24.9% | below (p 0.045)  |          36.5 |        17 |
| Hakbal of the Surging Soul    | go-wide/plus-1-plus-1-counters |   314 |   57 |    18.2% | 14.3% to 22.8% | below (p 0.005)  |          38.2 |        16 |
| Tifa Lockhart                 | ramp/lands-matter              |   316 |   57 |    18.0% | 14.2% to 22.7% | below (p 0.004)  |          33.8 |        15 |
| Aragorn, the Uniter           | midrange/legends               |   314 |   54 |    17.2% | 13.4% to 21.8% | below (p 0.001)  |          40.2 |        21 |
| Shirei, Shizo's Caretaker     | graveyard/aristocrats          |   316 |   50 |    15.8% | 12.2% to 20.3% | below (p <0.001) |          42.1 |        23 |
| Hearthhull, the Worldseed     | ramp/landfall                  |   312 |   47 |    15.1% | 11.5% to 19.5% | below (p <0.001) |          41.4 |        22 |
| Yuriko, the Tiger's Shadow    | aggro/ninjutsu                 |   312 |   43 |    13.8% | 10.4% to 18.0% | below (p <0.001) |          41.2 |        19 |
| The Necrobloom                | graveyard/dredge               |   312 |   41 |    13.1% | 9.8% to 17.3%  | below (p <0.001) |          41.0 |        26 |
| Sauron, the Dark Lord         | midrange/amass                 |   314 |   40 |    12.7% | 9.5% to 16.9%  | below (p <0.001) |          39.5 |         9 |
| Vivi Ornitier                 | spells/spellslinger            |   314 |   36 |    11.5% | 8.4% to 15.5%  | below (p <0.001) |          38.8 |        17 |
| Ms. Bumbleflower              | politics/group-hug             |   312 |   35 |    11.2% | 8.2% to 15.2%  | below (p <0.001) |          39.7 |        22 |
| Breya, Etherium Shaper        | go-wide/tokens                 |   314 |   34 |    10.8% | 7.9% to 14.8%  | below (p <0.001) |          38.8 |        23 |
| Shorikai, Genesis Engine      | artifacts/vehicles             |   314 |   31 |     9.9% | 7.0% to 13.7%  | below (p <0.001) |          44.4 |        18 |
| Kilo, Apogee Mind             | combo/proliferate              |   312 |   24 |     7.7% | 5.2% to 11.2%  | below (p <0.001) |          39.9 |        15 |
| Urza, Lord High Artificer     | artifacts/artifacts            |   316 |   19 |     6.0% | 3.9% to 9.2%   | below (p <0.001) |          48.6 |        25 |

Mean win turn is Forge's global turn counter (every player's turn counts), about 2.5 rounds per 10 turns. Nothing here suggests a harness bias: seat bias p 0.33, no decks missing, no failures.

## (2) F10: sample matchup reports

Reports are built with core `buildMatchupReport` (model features from `archetypes.json`, `roles.json`, `cards.json`; default weights) from the 2,350 real pods, for the best, median and worst win rate of the night. The script audits every evidence item against the results file without using the report code: pod ids exist and contain the subject (and the named opponent), the listed won pods are exactly the pods that deck won, counts equal list lengths, win counts and Wilson intervals equal the recomputed head-to-head, mean winning turns equal the mean of the listed pods, model terms are known. Core `reportProblems` returns nothing for all three. Replays that exist are opened with the web loader and must agree with their pod.

| Subject                   | Games | Win rate               | Claims beats/loses/pros/cons/threats | strong/weak/model-only | Evidence items | Pod refs | In results | With this night's log | Linked replays                              |
| ------------------------- | ----: | ---------------------- | ------------------------------------ | ---------------------- | -------------: | -------: | ---------: | --------------------: | ------------------------------------------- |
| Y'shtola, Night's Blessed |   310 | 47.7% (42.2% to 53.3%) | 24/0/4/1/28                          | 24/1/4                 |            110 |      310 |        310 |                    28 | 42: 28 open and agree, 14 show another game |
| Arabella, Abandoned Doll  |   318 | 20.1% (16.1% to 24.9%) | 1/3/3/2/29                           | 1/4/4                  |             72 |      318 |        318 |                    40 | 64: 40 open and agree, 24 show another game |
| Urza, Lord High Artificer |   316 | 6.0% (3.9% to 9.2%)    | 0/21/3/3/29                          | 21/2/4                 |            108 |      316 |        316 |                    50 | 92: 50 open and agree, 42 show another game |

(The "pod refs" are all the subject's own pods, since the overall and win-speed claims link every pod. Opponents appear in the report text as deck ids; the page maps them to names.)

Sample claim with its evidence (Y'shtola, beats, strong): "Wins 67% of 30 games (49-81%) against <Hakbal>. Fair share is 25%." Evidence: Forge totals, 20 wins of 30, interval 48.8% to 80.8% (equals the Wilson interval of 20/30); 30 pods (`2026-12-05-a0071-g1`, `-g2`, ...), 20 won by Y'shtola. Both recompute from `results-2026-12-05.json.gz`.

What fails: the claim evidence links pod ids to `/lab/replay/?id=<pod id>`. For 80 of the 198 linked pods that have a replay file (40%), the file is a leftover of an earlier run on the same date and plays a different game (other decks, other winner). The pod record and the stats are right; the link is wrong. Measured claims whose pods have a current replay are 39 of 53, 33 of 34 and 48 of 52 (the rest only say "No replay was saved", by design: replays are a sample).

## (3) F11: replays open and play to the end

- `forge/replays` holds 508 files (489,693 frames) from 254 Forge processes. All 508 open with the web viewer's loader (`decodeReplayBytes`: gunzip, JSON, schema validation) and play to the last frame with the viewer's playback state machine (`step`, then `play` and `tick`); the last frame carries the winner and end reason and matches the replay header.
- Five picked with a seeded shuffle (seed 20261205; `--seed` changes it):

| Game id             | Seats (winner bold)                                    | Frames | End reason (replay) | Results file says   | From this night | Opens, plays to end, agrees |
| ------------------- | ------------------------------------------------------ | -----: | ------------------- | ------------------- | --------------- | --------------------------- |
| 2026-12-05-a0375-g1 | Teysa Karlov / The Ur-Dragon / Hearthhull / **Atraxa** |    630 | poison              | life, The Ur-Dragon | no, leftover    | opens and plays; disagrees  |
| 2026-12-05-a0034-g2 | Edgar Markov / Sythis / Teval / Lathril                |   1691 | timeout             | timeout, no winner  | yes             | yes                         |
| 2026-12-05-a0446-g2 | Tifa Lockhart / Sythis / **Teysa Karlov** / Arabella   |   1019 | life                | life, Teysa Karlov  | yes             | yes                         |
| 2026-12-05-a0323-g2 | Yuriko / Pantlaza / Miirym / Tifa Lockhart             |    559 | timeout             | timeout, no winner  | yes             | yes                         |
| 2026-12-05-a0013-g2 | Yuriko / Miirym / **Y'shtola** / Tifa Lockhart         |    519 | life                | life, Tifa Lockhart | no, leftover    | opens and plays; disagrees  |

- All 508: **284 belong to this night's run and all 284 pass** (seat names, winner seat, end reason and first seat equal the results file; end reasons life, timeout, poison, commander, decked, altwin, draw all occur). **224 are leftovers**: a kept replay of an earlier run on 2026-12-05 (runs 47547536411 and 47564014084 kept 56 and 270 replays) under an id this night's results reuse. They are found because the log's game time (`ended in X ms`) differs from the results' `ms`; in 222 the four decks differ, in 2 (`a0004`) the decks are the same but the games differ.
- Cause: the nightly's merge starts from everything on `data`, copies the new logs and replays in, and prunes only by date (`pruneList`, 14 days). Pod ids restart at `a0001` each run, so a second run on the same date overwrites only the ids it also kept. With one run a day this does not happen (the next night has a new date prefix), but manual re-runs on one date do.
- Browser side: the Playwright spec `apps/web/e2e/replay.spec.ts` (T-081) plays a fixture to the last frame; CI results are on `ci-status`. Not re-run here.

## (4) Calibration: goldfish vs Forge

Run 47571615299 (`forge-calibrate`, workflow_dispatch): 3,600 games of 3,600, 6 shards, longest shard 99.5 min, 524 runner minutes (8 jobs), clock 60 s, 153 clock stops (4.3%), 0 skipped pods, 0 failures. The script re-runs `scripts/gate/calibrate.mjs` over the 720 raw logs on `data` (10,000 goldfish games per deck, seed 1, 7 turns): the pooled verdict section is byte-identical to the published `forge/calibration-latest.md`.

Pooled verdict: status **ok**, 29 decks and 3,480 Forge games (Anti-Venom excluded). Per metric: the mean of the decks' Forge minus goldfish deltas with a 95% interval over decks.

| Metric                               | Decks | Forge                       | Goldfish                      | Mean delta F-G (95% CI over decks) | Tolerance | Result |
| ------------------------------------ | ----: | --------------------------- | ----------------------------- | ---------------------------------- | --------- | ------ |
| Commander cast turn (cast by turn 7) |    29 | 4.79 (4.50 to 5.07), n=2751 | 4.05 (3.67 to 4.44), n=255186 | +0.73 (+0.52 to +0.94)             | +-0.75    | ok     |
| Commander not cast by turn 7         |    29 | 20.8% (14.4% to 27.3%)      | 12.0% (5.9% to 18.2%)         | +8.8 pts (+3.0 to +14.7)           | -         | info   |
| Lands in play, turn 3                |    29 | 2.93 (2.91 to 2.94)         | 3.06 (2.99 to 3.13)           | -0.13 (-0.20 to -0.07)             | -         | info   |
| Lands in play, turn 5                |    29 | 4.53 (4.48 to 4.59)         | 4.66 (4.55 to 4.76)           | -0.13 (-0.22 to -0.03)             | +-0.6     | ok     |
| Lands in play, turn 7                |    29 | 5.98 (5.82 to 6.15)         | 5.86 (5.73 to 6.00)           | +0.12 (-0.04 to +0.28)             | -         | info   |
| Games with a mulligan                |    29 | 26.0% (23.2% to 28.7%)      | 19.1% (18.6% to 19.5%)        | +6.9 pts (+4.2 to +9.6)            | +-10.0    | ok     |
| Win turn (won by turn 7)             |     5 | 6.96 (6.85 to 7.07), n=17   | 6.35 (5.87 to 6.84), n=1095   | +0.61 (+0.13 to +1.09)             | -         | info   |

The commander-cast delta (+0.73) sits 0.02 inside the tolerance edge (+0.75; its interval +0.52 to +0.94 straddles the edge). It is "ok" under the pooled rule (a miss needs the whole interval outside), and Forge slower than goldfish is the expected direction. Treat it as the metric to watch, not a pass with room.

Per deck (about 120 Forge games each, informational): 12 ok, 6 inconclusive, 11 miss, 1 harness-excluded. Every miss is tagged "(harness)" by the report, meaning the Forge AI's play, not a goldfish model bug, explains it; none enters the pooled verdict as a failure.

| Deck                          | Status                                                                             | Misses                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Anti-Venom, Horrifying Healer | harness-excluded: the Forge AI casts it only with a creature card in its graveyard | not pooled (T-086: its enter trigger needs a target; games against idle decks seldom give one) |
| Sythis, Harvest's Hand        | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Arabella, Abandoned Doll      | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Hearthhull, the Worldseed     | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Y'shtola, Night's Blessed     | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Tifa Lockhart                 | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Lathril, Blade of the Elves   | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Yuriko, the Tiger's Shadow    | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Shorikai, Genesis Engine      | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Aragorn, the Uniter           | miss                                                                               | Commander cast turn (cast by turn 7) (harness)                                                 |
| Sauron, the Dark Lord         | miss                                                                               | Games with a mulligan (harness)                                                                |
| The Necrobloom                | miss                                                                               | Games with a mulligan (harness)                                                                |

Misses are informational per the pooled rule (a deck's own ~120 games are noisy; the pooled table is the verdict). A per-deck follow-up is optional: the commander-turn misses are the same direction as the pooled +0.73 (commanders that need an activated or targeted effect, or cost reducers, that the Forge AI plays late). If a later calibration run turns the pooled commander-turn row into a miss, open one follow-up then.

## (5) Unknown cards

Forge prints unknown cards on stderr while loading decks (`unknownToForge`); the nightly collects them in `forge/summary.json` (`unknownCards`, `unknownCardDecks`) and `latest.json`. Night 2026-12-05: **0 unknown card names**, 0 decks affected. The 30 archetype decks hold 3,000 card slots and 1,622 distinct cards (commanders included): distinct cards Forge did not know 0 (0.00%, gate < 2%), cards missing from `cards.json` 0, slots unmatched when the archetypes were built 0.

## Gaps and follow-up tasks

1. **Blocking: T-088 (below).** Same-date leftovers make 44% of kept replays and logs show another game. The next single-run night (new date prefix) has none, so a re-run of the gate after one clean nightly would pass F10 and F11 even without the fix; the fix is what keeps a manual same-day re-run from breaking it again, and it is cheap.
2. Non-blocking: the matchups page links every pod to a replay but only 12% of games have one this night (284 of 2,350, the sampled share), so most links say "No replay saved". Consider showing the link only for pods that have a replay (read the file list once). Not part of F10's check.
3. Non-blocking: archetype power spread is large (6% to 48% win rate). That is the real archetype meta, but a "fair pod" baseline is not 25% for most decks; the page already words claims against the draw-adjusted fair share.
4. Non-blocking: nightly planner/skips: 25 pods skipped (about 2%) with 14 shards; T-087's target was under 2%. Re-check after the next nightly.

### Follow-up card text (blocking)

### T-088 Nightly merge: remove same-night leftovers of logs and replays

phase: P4 · priority: 1 · deps: T-082 · model: sonnet/medium · status: todo
paths: packages/forge-runner/src/run/cli-merge.ts, packages/forge-runner/src/run/merge.ts, packages/forge-runner/test/run/\*\*, docs/forge-notes.md
goal: Kept logs and replays under `forge/` always belong to the results file of the same night. Pod ids restart at `a0001` each run, and the merge copies new files over whatever is on `data`, so a second run on one date leaves the first run's files under ids the new results reuse (gate P4: 224 of 508 replays and logs, runs 47547536411 and 47564014084 versus 47574133622).
acceptance:

- Before copying a run's `logs/`, `replays/` (and `calibration-logs/` for a calibration run), delete the existing files of the same night prefix (`<night>-*`) in `--out`; files of other nights are untouched (still pruned by `--keep-days`). Unit test: an `--out` with stale `<night>-a0001` and `<night>-a0999` files plus an older night: after merge only this run's files and the older night remain.
- Optional hardening: the replay viewer, when opened with `?id=<pod>` from a matchups link, compares the replay's seats with the pod record (when results are loaded) and shows a short "This replay is from another run" banner instead of the game.
- After merge and one `forge-nightly` run: `node scripts/gate/forge-gate.mjs --strict` exits 0 (F10 and F11 pass; every replay agrees with the results).
  commands: pnpm --filter @edh-lab/forge-runner test && pnpm check && pnpm build
  notes: Evidence and the leftover detector are in scripts/gate/forge-gate.mjs (a log game is this night's when Forge's printed `ended in X ms` equals the results' `ms`).

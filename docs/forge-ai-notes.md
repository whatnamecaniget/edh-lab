# Forge AI notes (T-110)

Question: does any AI profile shipped with the pinned Forge (2.0.16), or Forge's Monte Carlo refinement (`-mc on`),
change a deck's win rate? If something does, Phase 7 tunes AI settings per deck (T-111, T-112, T-114, T-115). If
nothing does, the Forge side of Phase 7 stops and only the goldfish play-policy search (T-113) goes on.

**Status: run done, decision STOP** (see Result and Decision below). The sections marked _pending run_ in the templates below were superseded by the Result section.

## Result (forge-ai-experiment run 47608250989, 2026-12-06)

Deck Edgar Markov (key `46082da933037180`), Forge 2.0.16, 8 arms, 216 games per arm (1,728 in all), all 108 opponent groups played, 0 unread results. Source: `forge/ai-experiment/report-latest.md` on `data`.
The report prints "the plan gave 864 games per arm, the experiment expected 216": that warning is the T-119 double count of rotations (fixed after this run), not a real mismatch; 216 games per arm were judged.

### Arms

| Arm               | Setting      | Games | Wins | Win rate (95% CI)   | Win rate, decided games | Clock stops | Unread | Mean turns | Forge s/game | Forge s/turn | Time x base |
| ----------------- | ------------ | ----: | ---: | ------------------- | ----------------------: | ----------: | -----: | ---------: | -----------: | -----------: | ----------: |
| **ai-base**       | none         |   216 |   90 | 41.7% (35.3%-48.3%) |                   43.7% |   10 (4.6%) |      0 |       37.9 |         60.7 |         1.60 |       1.00x |
| ai-p-cautious     | Cautious     |   216 |   82 | 38.0% (31.8%-44.6%) |                   39.4% |    8 (3.7%) |      0 |       37.5 |         55.9 |         1.49 |       0.92x |
| ai-p-default      | Default      |   216 |   91 | 42.1% (35.7%-48.8%) |                   44.6% |   12 (5.6%) |      0 |       37.9 |         64.5 |         1.70 |       1.06x |
| ai-p-experimental | Experimental |   216 |  103 | 47.7% (41.1%-54.3%) |                   50.2% |   11 (5.1%) |      0 |       37.9 |         64.6 |         1.70 |       1.06x |
| ai-p-hard         | Hard         |   216 |   92 | 42.6% (36.2%-49.3%) |                   44.2% |    8 (3.7%) |      0 |       37.7 |         59.0 |         1.57 |       0.97x |
| ai-p-hardest      | Hardest      |   216 |   93 | 43.1% (36.6%-49.7%) |                   44.5% |    7 (3.2%) |      0 |       37.6 |         55.2 |         1.47 |       0.91x |
| ai-p-reckless     | Reckless     |   216 |   84 | 38.9% (32.6%-45.5%) |                   41.4% |   13 (6.0%) |      0 |       37.9 |         64.5 |         1.70 |       1.06x |
| ai-mc-on          | mc on        |   216 |   90 | 41.7% (35.3%-48.3%) |                   46.4% |  22 (10.2%) |      0 |       36.8 |         99.4 |         2.70 |       1.64x |
### Verdicts (core judge)

| Arm          | Compared with | Counted          | Diff, points (CI)  | Adj. p better | Adj. p worse | Verdict      |
| ------------ | ------------- | ---------------- | ------------------ | ------------: | -----------: | ------------ |
| Default      | none          | yes              | +0.5 (-8.8..+9.7)  |         0.922 |        1.000 | inconclusive |
| mc on        | none          | yes              | +0.0 (-9.2..+9.2)  |         0.922 |        1.000 | inconclusive |
| Cautious     | Default       | yes              | -4.2 (-13.3..+5.0) |         1.000 |        0.942 | inconclusive |
| Experimental | Default       | yes              | +5.6 (-3.8..+14.8) |         0.614 |        1.000 | inconclusive |
| Hard         | Default       | yes              | +0.5 (-8.8..+9.7)  |         1.000 |        1.000 | inconclusive |
| Hardest      | Default       | yes              | +0.9 (-8.3..+10.2) |         1.000 |        1.000 | inconclusive |
| Reckless     | Default       | yes              | -3.2 (-12.4..+6.0) |         1.000 |        0.985 | inconclusive |
| Cautious     | none          | no (information) | -3.7 (-11.4..+4.0) |         1.000 |        1.000 | inconclusive |
| Experimental | none          | no (information) | +6.0 (-1.8..+13.8) |         0.521 |        1.000 | inconclusive |
| Hard         | none          | no (information) | +0.9 (-6.9..+8.7)  |         1.000 |        1.000 | inconclusive |
| Hardest      | none          | no (information) | +1.4 (-6.4..+9.2)  |         1.000 |        1.000 | inconclusive |
| Reckless     | none          | no (information) | -2.8 (-10.5..+5.0) |         1.000 |        1.000 | inconclusive |

Profile arms are compared with the Default arm (under -a every opponent runs Default, so only the deck's profile differs); the Default arm and the -mc arms with the baseline (no -a). Profile arms against the baseline are shown for information. Diff: arm minus reference, judge's one-sided bounds. Adj. p: Holm within a family; counted families split alpha 0.05 between them. A worse verdict is marked (clock) only when the arm is not worse over its decided games and its Forge time per turn is higher.

### Speed of -mc

- mc on: 99.4 s a game vs 60.7 s (1.64x); clock stops 22 of 216 vs 10 of 216.

Probe answers (full text in the report): `res/ai` ships Cautious, Default, Experimental, Hard, Hardest and Reckless; `-a` takes one profile per player in deck order; `-mc` is per run (`on`, `max`, `off`; default off in simulations) and prints timing statistics when on. 146 properties are set by some profile; 100 differ between profiles.

## What was built

- **Request field.** A request deck may carry `ai: { profile?: string, mc?: "on" | "max" | "off" }`
  (`packages/forge-runner/src/run/ai.ts`, checked by `parseRequest`). `profile` is a file name in Forge's
  `res/ai` without `.ai`; `ai: {}` and unknown fields are refused. A deck without `ai` is exactly as before.
- **Arm key.** `armKey(deck)` = core `deckKey` + `+ai:profile=<name>,mc=<mode>` when the deck has `ai`; a deck
  without `ai` keeps its plain `deckKey`. So one list under two settings is two optimiser arms (refused only when
  list and setting are both the same), and a key sent with the request must include the tag.
- **Forge command line.** `simArgs` takes `aiProfiles` (`-a`, one name per deck in seat order) and `mc` (`-mc`).
  Per pod (`podAi`): when any seat has a profile, every seat gets one, `Default` for the seats without; `-mc` is
  one flag per Forge process, passed when a seat asks for it, and two different modes in one pod are refused
  (`parseRequest` already refuses request decks that can share a pod with different modes). Pods with no setting
  start Forge exactly as before (no `-a`, no `-mc`).
- **Parser.** With `-a` Forge appends ` [<profile>]` to each entry of the sim header line (Parser facts in
  docs/forge-notes.md; the log's player names do not have it). The header gives the seat names every winner line is
  matched against, so the shard passes the pod's profiles to `parseSimOutput` and exactly that suffix is taken off
  each seat, once; a deck name that itself ends in brackets (`B [x]`) keeps them. Without this every game of an
  `-a` pod would read as no winner (`endReason: "unknown"`). The fake Forge in the tests adds the suffix too.
- **Results.** Game records of pods with a setting carry `ai`: the per-seat settings (null for Forge's default).
  Optimise night files carry each arm's `ai`, and, when an arm has one, `pace`: mean turns, Forge ms per counted
  game and the number of games whose result could not be read (`unread`) per arm. Plain optimiser files are
  unchanged.
- **Experiment.** `buildAiExperiment` (`src/run/ai-experiment.ts`) turns one archetype deck into an optimise
  request: the baseline (no setting: what the nightly plays), one arm per profile found in `res/ai/*.ai`, one arm per
  Monte Carlo mode (default `on`). The deck under test is taken out of the opponents. Games are sized with core
  `designExperiment` at `seats: 8` (4 seats x 2 games a pod), capped at the nightly's 2,192 games and at what the
  workflow's shards hold (the plan CLI's capacity options, 1,776 games), so the plan plays exactly the games per arm
  the experiment expects. `planOptimise`
  (T-094) then gives every arm the same opponent triples, seats and seeds. The `Default` arm checks that passing
  `-a` at all (with `Default` for the opponents) changes nothing against the baseline.
- **Report.** `aiVerdicts` judges the night file with core `judge`, once, at the planned sample (`minGames` = the
  design's games per arm), and `aiReport` writes the markdown: an arm table (win rate, win rate over decided games,
  clock stops, unread results, mean turns, Forge seconds a game and a turn), the verdict table, the cost of `-mc`,
  the detectable effect for the games actually played, the profiles' differing properties, the probe and the
  decision.
  - **References.** Under `-a` every opponent of a profile arm runs `Default`, while the baseline's opponents run
    whatever Forge gives a player without `-a`. So the profile arms are compared with the **Default arm** (only the
    deck's profile differs), and the **Default arm** and the **`-mc` arms** with the **baseline** (`-mc` arms play
    without `-a`, like the baseline; the Default comparison says whether `-a` itself changes anything). The profile
    arms against the baseline are shown for information and not counted. Without a Default profile, profile arms
    are compared with the baseline.
  - **Multiplicity.** Holm within each family (one reference), and alpha 0.05 split evenly over the counted families
    (0.025 each with a Default arm). judge's "better" and "worse" are separate Holm families, so the chance of a
    false "better" stays under 5% but the chance of **any** false verdict, and so of a false CONTINUE, is up to
    about **10%**.
  - **Clock.** A stopped game is a game nobody wins, so a slow setting can lose games to Forge's clock rather than to
    worse play. A "worse" verdict is shown as "worse (clock)", and not counted, only when the arm is not worse over
    the games that ended with a winner (wins / (games - clock stops), judged the same way) **and** its Forge time
    per turn is higher than its reference's. Otherwise it stays "worse" and counts.
- **CLI.** `pnpm --filter @edh-lab/forge-runner exec tsx src/run/cli-ai.ts prepare|report` (help: `--help`).
- **Workflow.** `.github/workflows/forge-ai-experiment.yml` (manual dispatch; inputs `deck`, default "Edgar
  Markov", `games`, default 1,728, `mc`, default `on`). Plan job: refuses to start while forge-nightly is queued
  or running, installs Forge, copies `res/ai/*.ai`, saves
  `sim --help` and the `javap -c -constants` output of `SimulateMatch`, `AiProfileUtil` and `AiProps` (the probe),
  prepares and plans. Shard jobs: as the nightly. Publish: merges into `forge/ai-experiment/` on `data` (its own
  folder, never copied into the app; never pruned: `pruneList` skips `ai-experiment/` when the nightly merges
  `forge/` with its 14-day rule, and this merge keeps 3,650 days; logs left in the 14-day shard artifacts), writes
  `report-<date>.md` and `report-latest.md` there and copies the probe and the profile files to
  `forge/ai-experiment/forge-2.0.16/`. The report is also the run's step summary.

## Budget

One dispatch plays at most the nightly's 2,192 games; the default 1,728 games is 6 arms x 288 games if Forge ships
four profiles (36 opponent triples x 4 seat rotations x 2 games). On 16 shards of 2 processes at `MIN_PER_GAME`
1.8 (nightly: 1.45) a shard holds 111 games. An `-mc` game cannot outlast Forge's 240 s clock, so even if every
`-mc` game ran into it the slowest shard needs about 100 minutes. Dispatch outside the nightly's window
(forge-nightly starts 04:23 UTC and runs about 2.5 h); the plan job refuses to start while it is queued or running.

Power: at 288 games per arm with 5 counted comparisons, the experiment detects a change of about **12 points** of
win rate (base rate 25%, power 0.8; the report prints the figure for the games actually played). A STOP therefore
means "no setting moves this deck by 12 points or more", not "no effect at all". Smaller effects would need more
games than Phase 7's budget allows per decision (5 points needs 1,600 games per arm). The verdict is one look at
one dispatch: adding a second dispatch to a borderline result and judging again would inflate false positives, so
a new question gets a new, fully planned run (merge still writes `optimise-totals.json.gz` there; the report does
not use it). An arm short of the planned games (skipped or failed pods drop whole opponent groups) makes the
report PENDING: run it again rather than judge a smaller sample.

## What to verify in the probe (pending run)

Not taken from memory: each point is answered from `forge/ai-experiment/forge-2.0.16/` after the run.

| Question                                                             | Where to look                             | Answer                                                    |
| -------------------------------------------------------------------- | ----------------------------------------- | --------------------------------------------------------- |
| Which profiles ship in `res/ai`?                                     | `res-ai.txt`, `profiles/`                 | pending run                                               |
| Does `-a` take one profile name per player, in deck order?           | `sim-help.txt`, `SimulateMatch.javap.txt` | pending run                                               |
| What does a player without `-a` get (preference, `Default`, random)? | `SimulateMatch.javap.txt`                 | pending run (the Default arm vs the baseline measures it) |
| Is `-mc` per process (every AI player) or per player?                | `sim-help.txt`, `SimulateMatch.javap.txt` | pending run (the runner treats it as per process)         |
| Which property names exist, and their defaults?                      | `AiProps.javap.txt` (constants)           | pending run                                               |

If `-mc` turns out to apply to every AI player, the `mc on` arm measures "this deck when all four AIs simulate"
against "nobody simulates": still a fair test of whether `-mc` changes results, but not of giving one deck an edge.

## Profiles found (pending run)

| Profile     | File          | Properties set | What it tunes (keys that differ from Default) |
| ----------- | ------------- | -------------- | --------------------------------------------- |
| pending run | `res/ai/*.ai` |                |                                               |

## Speed cost of `-mc` (pending run)

| Arm             | Forge s a game | x baseline  | Clock stops | Mean turns  |
| --------------- | -------------- | ----------- | ----------- | ----------- |
| none (baseline) | pending run    | 1.00x       | pending run | pending run |
| mc on           | pending run    | pending run | pending run | pending run |

## Arms (pending run)

Win rate = wins / games (clock stops count as games nobody won), Wilson 95% interval; decided = wins / (games -
clock stops).

| Arm            | Setting                  | Games       | Win rate (95% CI) | Win rate, decided | Clock stops | Unread      |
| -------------- | ------------------------ | ----------- | ----------------- | ----------------- | ----------- | ----------- |
| ai-base        | none (baseline)          | pending run | pending run       | pending run       | pending run | pending run |
| ai-p-default   | Default                  | pending run | pending run       | pending run       | pending run | pending run |
| ai-p-<profile> | each other profile found | pending run | pending run       | pending run       | pending run | pending run |
| ai-mc-on       | mc on                    | pending run | pending run       | pending run       | pending run | pending run |

## Verdict table (core `judge`, pending run)

Diff = arm minus reference in points with judge's one-sided bounds at the family's alpha. Adjusted p = Holm within
the family, one-sided (better / worse); counted families split alpha 0.05.

| Arm                      | Compared with   | Counted          | Diff, points (CI) | Adj. p better | Adj. p worse | Verdict     |
| ------------------------ | --------------- | ---------------- | ----------------- | ------------- | ------------ | ----------- |
| Default                  | none (baseline) | yes              | pending run       | pending run   | pending run  | pending run |
| mc on                    | none (baseline) | yes              | pending run       | pending run   | pending run  | pending run |
| each other profile found | Default         | yes              | pending run       | pending run   | pending run  | pending run |
| each other profile found | none (baseline) | no (information) | pending run       | pending run   | pending run  | pending run |

## Decision

**STOP** (recorded 2026-12-06, session 13). Every counted comparison is inconclusive: no profile and no `-mc` changes the win rate of this deck by 14.8 points or more (the effect this budget can detect at power 0.8, alpha 0.025 per family). The best point estimate was Experimental, +5.6 points against Default (CI -3.8..+14.8, adjusted p 0.61), which is not distinguishable from noise. `-mc on` costs 1.64x the time per game and doubles the clock stops (22 of 216 against 10), with no win-rate gain (+0.0).

Limit of this negative result: one deck, 216 games per arm. Smaller effects (for example 5 points, which needs 1,728 games per arm, 13,824 in all) are not excluded. If a later session wants a tighter answer, dispatch `forge-ai-experiment` again with a larger budget on a deck chosen by the owner; until then Phase 7 continues with the goldfish play-policy search only (T-113, T-117).

Consequences: T-111, T-112 and T-114 are `dropped`; T-115 reduces to the AI2 row and the documented STOP; T-110 is closed.

### Rule that was applied

Applied by `aiVerdicts` and printed at the end of the report:

- **PENDING** while there is no night file, an arm is short of the planned games, or more than 1% of an arm's
  results are unread (fix the parser first: an unread game counts as a game nobody won).
- **CONTINUE** if any counted comparison is `better` or `worse` (core `judge`: Holm-adjusted p below the family's
  alpha, interval agreeing), excluding "worse (clock)": a profile against the Default arm, the Default arm or an
  `-mc` arm against the baseline. Up to about 10% of CONTINUE decisions can be false (see Multiplicity). Then
  T-111..T-115 go ahead; T-111's `aiSpace` takes its properties and ranges from the profiles and `AiProps` listed
  above. If only the Default arm differs from the baseline, the finding is that passing `-a` changes the opponents
  (Forge's default for a player without `-a` is not the Default profile), not that a profile helps the deck: check
  the probe before T-111.
- **STOP** if every counted comparison is inconclusive (or "worse (clock)"). Then mark T-111, T-112, T-114 and T-115 `dropped` in `ops/TASKS.md` (T-115's
  gate is closed by this documented negative result), keep T-113 (goldfish play-policy search), and record here the
  detectable effect the run had.

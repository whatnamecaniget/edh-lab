# Forge AI notes (T-110)

Question: does any AI profile shipped with the pinned Forge (2.0.16), or Forge's Monte Carlo refinement (`-mc on`),
change a deck's win rate? If something does, Phase 7 tunes AI settings per deck (T-111, T-112, T-114, T-115). If
nothing does, the Forge side of Phase 7 stops and only the goldfish play-policy search (T-113) goes on.

**Status: pending run.** The code, tests and workflow are in place; no Forge game has been played with `-a` or
`-mc` yet (Forge needs Actions: cloud and local agent sessions cannot download it). Every section below marked
_pending run_ is filled from one dispatch of `forge-ai-experiment.yml`.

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
- **Results.** Game records of pods with a setting carry `ai`: the per-seat settings (null for Forge's default).
  Optimise night files carry each arm's `ai`, and, when an arm has one, `pace`: mean turns and Forge ms per counted
  game per arm. Plain optimiser files are unchanged.
- **Experiment.** `buildAiExperiment` (`src/run/ai-experiment.ts`) turns one archetype deck into an optimise
  request: the baseline (no setting: what the nightly plays), one arm per profile found in `res/ai/*.ai`, one arm per
  Monte Carlo mode (default `on`). The deck under test is taken out of the opponents. Games are sized with core
  `designExperiment` at `seats: 8` (4 seats x 2 games a pod), capped at the nightly's 2,192 games. `planOptimise`
  (T-094) then gives every arm the same opponent triples, seats and seeds. The `Default` arm checks that passing
  `-a` at all (with `Default` for the opponents) changes nothing against the baseline.
- **Report.** `aiVerdicts` judges the night file with core `judge` (one look, Holm over every non-baseline arm) and
  `aiReport` writes the markdown: verdict table, cost of `-mc`, the profiles' differing properties, the probe and
  the decision. A "worse" verdict on an arm whose clock-stop share is more than 5 points above the baseline's is
  shown as "worse (clock)" and does not count as a changed result: a stopped game is a game nobody wins, so a slow
  setting can lose games to Forge's clock rather than to worse play.
- **CLI.** `pnpm --filter @edh-lab/forge-runner exec tsx src/run/cli-ai.ts prepare|report` (help: `--help`).
- **Workflow.** `.github/workflows/forge-ai-experiment.yml` (manual dispatch; inputs `deck`, default "Edgar
  Markov", `games`, default 1,728, `mc`, default `on`). Plan job: installs Forge, copies `res/ai/*.ai`, saves
  `sim --help` and the `javap -c -constants` output of `SimulateMatch`, `AiProfileUtil` and `AiProps` (the probe),
  prepares and plans. Shard jobs: as the nightly. Publish: merges into `forge/ai-experiment/` on `data` (its own
  folder, never copied into the app, nothing pruned, logs left in the 14-day shard artifacts), writes
  `report-<date>.md` and `report-latest.md` there and copies the probe and the profile files to
  `forge/ai-experiment/forge-2.0.16/`. The report is also the run's step summary.

## Budget

One dispatch plays at most the nightly's 2,192 games; the default 1,728 games is 6 arms x 288 games if Forge ships
four profiles (36 opponent triples x 4 seat rotations x 2 games). On 16 shards of 2 processes at `MIN_PER_GAME`
1.8 (nightly: 1.45) a shard holds 111 games. An `-mc` game cannot outlast Forge's 240 s clock, so even if every
`-mc` game ran into it the slowest shard needs about 100 minutes. Dispatch outside the nightly's window
(forge-nightly starts 04:23 UTC and runs about 2.5 h).

Power: at 288 games per arm with 5 variants (Holm), the experiment detects a change of about **12 points** of win
rate (base rate 25%, power 0.8). A STOP therefore means "no setting moves this deck by 12 points or more", not "no
effect at all". Smaller effects would need more games than Phase 7's budget allows per decision (5 points needs
1,600 games per arm); `optimise-totals.json.gz` in `forge/ai-experiment/` adds dispatches up by arm key if a
borderline result needs a second night.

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

## Verdict table (core `judge`, pending run)

Win rate = wins / games (clock stops count as games nobody won), Wilson 95% interval. Diff = arm minus baseline in
points with judge's one-sided 95% bounds. Adjusted p = Holm over every non-baseline arm, one-sided (better / worse).

| Arm            | Setting                  | Games       | Win rate (95% CI) | Diff, points (CI) | Adj. p better | Adj. p worse | Verdict     |
| -------------- | ------------------------ | ----------- | ----------------- | ----------------- | ------------- | ------------ | ----------- |
| ai-base        | none (baseline)          | pending run | pending run       | baseline          |               |              |             |
| ai-p-default   | Default                  | pending run | pending run       | pending run       | pending run   | pending run  | pending run |
| ai-p-<profile> | each other profile found | pending run | pending run       | pending run       | pending run   | pending run  | pending run |
| ai-mc-on       | mc on                    | pending run | pending run       | pending run       | pending run   | pending run  | pending run |

## Decision

**PENDING RUN.** Rule, applied by `aiVerdicts` and printed at the end of the report:

- **CONTINUE** if any arm is `better` or `worse` than the baseline at Holm-adjusted p < 0.05 with the interval
  agreeing (core `judge`), excluding "worse (clock)". Then T-111..T-115 go ahead; T-111's `aiSpace` takes its
  properties and ranges from the profiles and `AiProps` listed above.
- **STOP** if every arm is inconclusive. Then mark T-111, T-112, T-114 and T-115 `dropped` in `ops/TASKS.md` (T-115's
  gate is closed by this documented negative result), keep T-113 (goldfish play-policy search), and record here the
  detectable effect the run had.

Next step: dispatch `forge-ai-experiment` once (Actions > forge-ai-experiment > Run workflow, defaults), then copy
the report's tables into this file and replace PENDING RUN with its decision.

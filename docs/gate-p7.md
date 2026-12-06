# Gate P7 (tuning)

**Status: PASSED** (2026-12-06). AI1 closed by the documented STOP; AI2 passes on 5 of 6 tuned policies.

Produced by `node scripts/gate/tune-gate.mjs` (`--ref origin/data`, policy files from run 47610748552). Re-run it after a new tune run: `git fetch origin data --depth 1`, then the command. `--strict` exits 1 only on FAIL; exit 2 means the data could not be read.

Rules

- AI1: PASS only if the Decision section of `docs/forge-ai-notes.md` says STOP (T-110: no Forge AI profile or `-mc` change moved the win rate detectably, one deck, 216 games per arm). Otherwise PENDING.
- AI2: at least one `policy/<deckKey>.json` with `improved: true`, `after` beating `before` on the objective, the 95% interval of the objective difference below zero, the gain (-mean) at least the file's `objective.minEffect`, the key turn not later on average, and at least 1000 held-out games. The test mirrors `claimImprovement` in `packages/core/src/sim/tune.ts`; a disagreement with the file's `improved` flag is named in either direction.
- Shorikai (66fdaa5e084f5290) has `improved: false` (the effect, -0.013, is below the minimum effect of 0.02), so it does not count.

## Output

| Row | Status | Detail                                                                                                                  |
| --- | ------ | ----------------------------------------------------------------------------------------------------------------------- |
| AI1 | PASS   | closed by documented STOP, docs/forge-ai-notes.md                                                                       |
| AI2 | PASS   | 5 of 6 tuned policies beat the default on held-out games (interval below zero, key turn not later, at least 1000 games) |

**AI2**

- Hakbal of the Surging Soul (6436455beaf9bce7): improved true; objective -0.210 (-0.248..-0.172); key turn -0.260 (-0.295..-0.226); mana -1.01 (-1.13..-0.89); held-out games 10000; COUNTS; Plan online earlier: -0.260 (95% CI -0.295 to -0.226) turns per game; less mana spent: -1.01 (95% CI -1.13 to -0.89) per game.
- Shorikai, Genesis Engine (66fdaa5e084f5290): improved false; objective -0.013 (-0.017..-0.010); key turn -0.014 (-0.017..-0.011); mana -0.01 (-0.05..+0.02); held-out games 10000; does not count: gain under minEffect (0.0135 < 0.02), improved is not true; Plan online earlier: -0.014 (95% CI -0.017 to -0.011) turns per game; about the same mana spent: -0.01 (95% CI -0.05 to +0.02) per game.
- Kilo, Apogee Mind (6984a37937ce9fff): improved true; objective -0.253 (-0.293..-0.213); key turn -0.291 (-0.329..-0.254); mana -0.77 (-0.89..-0.64); held-out games 10000; COUNTS; Plan online earlier: -0.291 (95% CI -0.329 to -0.254) turns per game; less mana spent: -0.77 (95% CI -0.89 to -0.64) per game.
- Anti-Venom, Horrifying Healer (826eddfb018f6aa4): improved true; objective -0.225 (-0.262..-0.188); key turn -0.286 (-0.321..-0.252); mana -1.23 (-1.35..-1.10); held-out games 10000; COUNTS; Plan online earlier: -0.286 (95% CI -0.321 to -0.252) turns per game; less mana spent: -1.23 (95% CI -1.35 to -1.10) per game.
- The Necrobloom (97eece68c310bf79): improved true; objective -0.199 (-0.236..-0.163); key turn -0.266 (-0.301..-0.232); mana -1.34 (-1.46..-1.23); held-out games 10000; COUNTS; Plan online earlier: -0.266 (95% CI -0.301 to -0.232) turns per game; less mana spent: -1.34 (95% CI -1.46 to -1.23) per game.
- Zhulodok, Void Gorger (99b467782f091b29): improved true; objective -0.508 (-0.560..-0.456); key turn -0.535 (-0.577..-0.492); mana -0.54 (-0.79..-0.28); held-out games 10000; COUNTS; Plan online earlier: -0.535 (95% CI -0.577 to -0.492) turns per game; less mana spent: -0.54 (95% CI -0.79 to -0.28) per game.

Gate: PASSED

Data: git ref origin/data

PASS AI1 (closed by documented STOP, docs/forge-ai-notes.md)
PASS AI2: 5 of 6 tuned policies beat the default on held-out games (interval below zero, key turn not later, at least 1000 games)

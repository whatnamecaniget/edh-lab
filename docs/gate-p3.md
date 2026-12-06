# Gate P3: F7 (goldfish) verification

Run on 2026-12-05 on local `main` 198f101 (T-056 validation, T-058 runner and bench), page row on b3e8e49 (T-059) against the `data` branch snapshot fetched that day. Machine: AMD Ryzen 5 9600X, 6 cores / 12 threads, Windows 11, Node 22.23, system Chrome.

**Gate P3: PASS (local).** Rows 1, 3 and 4 pass; row 2 passes locally and its CI number is now read (1,583,281 games/min, run 47544772977). Follow-up: after the next push, read the `goldfish bench:` line from the CI job log and add it to row 2.

| Feature | Check                                         | Evidence                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   | Result              |
| ------- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| F7 (1)  | Maths within 1% of exact                      | `GOLDFISH_VALIDATE_GAMES=1000000 node scripts/gate/goldfish-validate.mjs`: 62 checks over three scenarios (A mulligans, opening lands, on-curve land drops and commander cast by turn; B lands seen by turn; C all colours by turn), 1,000,000 games each, 25.7 s. **0 outside the gate, max abs delta 0.001109 (0.11 percentage points, gate 0.01), max delta 2.63 SE (gate 4.5 SE).** Full table below. `pnpm --filter @edh-lab/core exec vitest run test/sim/validation.test.ts` (100,000 games): 6 of 6 tests pass.                                                                                                                                                    | PASS                |
| F7 (2)  | At least 100,000 games/min in the browser     | Local: `PW_CHANNEL=chrome PW_PORT=4391 pnpm --filter web exec playwright test goldfish-bench` against `vite build` + `vite preview` of the base path: 100,000 games of the bench deck in 0.8 s, **7,587,253 games/min** (76 times the target). Pool size 8 (`defaultPoolSize`: cores minus 1, at most 8; 12 logical cores on this machine), test passes. CI run 47544772977 (ubuntu, 4 cores): **1,583,281 games/min** in 3.8 s (16 times the target); single thread 20,097 games/s.                                                                                                                                                                                       | PASS (local and CI) |
| F7 (3)  | One real deck: coverage, speed, headlines     | `node --experimental-transform-types --no-warnings scripts/gate/goldfish-bench.mjs`. Deck auto-built by `buildDeck` for Y'shtola, Night's Blessed (EDHREC rank 1, WUB), empty collection, EUR 100 buy budget: 99 cards + commander, 0 validation errors, buys 95 cards for EUR 97.20. Single thread, 100,000 games: 2.46 s, **40,580 games/s**. Coverage of the 97 distinct cards: **modelled 2, text-only 50, unmodelled 34**. Headlines below.                                                                                                                                                                                                                           | PASS                |
| F7 (4)  | Goldfish page renders and runs in the browser | T-059 merged (b3e8e49). `PW_CHANNEL=chrome pnpm exec playwright test goldfish.spec app.spec` (run by the builder and again by an independent reviewer): 32 of 32 pass: paste a list then 5,000 games renders charts and headlines, combos shown only with feeds, interval on focus/hover, cancel, `?deck=<id>` restore, DataGate empty state, `/lab` hub, no horizontal scroll at 390 px, axe no serious/critical in both themes. Visual review of 12 screenshots (empty/results x 390/768/1440 x dark/light): average about 8.4, none below 7. Initial JS of `/lab/goldfish/` about 85 KB gz (limit 250); Plot, runner and worker lazy. Lighthouse runs in CI after push. | PASS                |

## (1) Maths table

Goldfish engine vs exact maths: 1,000,000 games per scenario, gate |delta| <= 0.01 and <= 4.5 SE (run took 25.7 s).

| scenario | check                     |    exact |      sim |     delta |       SE | delta / SE |
| -------- | ------------------------- | -------: | -------: | --------: | -------: | ---------: |
| A        | mulligans = 0             | 0.803803 | 0.803824 | +0.000021 | 0.000397 |       0.05 |
| A        | mulligans = 1             | 0.157704 | 0.157780 | +0.000076 | 0.000364 |       0.21 |
| A        | mulligans = 2             | 0.030941 | 0.030833 | -0.000108 | 0.000173 |       0.62 |
| A        | mulligans = 3             | 0.007552 | 0.007563 | +0.000011 | 0.000087 |       0.12 |
| A        | opening lands = 0         | 0.000249 | 0.000269 | +0.000020 | 0.000016 |       1.24 |
| A        | opening lands = 1         | 0.001154 | 0.001226 | +0.000072 | 0.000034 |       2.12 |
| A        | opening lands = 2         | 0.359620 | 0.359894 | +0.000274 | 0.000480 |       0.57 |
| A        | opening lands = 3         | 0.369831 | 0.369014 | -0.000817 | 0.000483 |       1.69 |
| A        | opening lands = 4         | 0.202908 | 0.203479 | +0.000571 | 0.000402 |       1.42 |
| A        | opening lands = 5         | 0.066238 | 0.066118 | -0.000120 | 0.000249 |       0.48 |
| A        | opening lands = 6         | 0.000000 | 0.000000 | +0.000000 | 0.000000 |       0.00 |
| A        | opening lands = 7         | 0.000000 | 0.000000 | +0.000000 | 0.000000 |       0.00 |
| A        | on-curve land drops t = 1 | 0.999851 | 0.999827 | -0.000024 | 0.000012 |       1.95 |
| A        | on-curve land drops t = 2 | 0.999366 | 0.999351 | -0.000015 | 0.000025 |       0.58 |
| A        | on-curve land drops t = 3 | 0.915211 | 0.915516 | +0.000305 | 0.000279 |       1.10 |
| A        | on-curve land drops t = 4 | 0.759896 | 0.760203 | +0.000307 | 0.000427 |       0.72 |
| A        | on-curve land drops t = 5 | 0.575854 | 0.576790 | +0.000936 | 0.000494 |       1.89 |
| A        | on-curve land drops t = 6 | 0.401345 | 0.401970 | +0.000625 | 0.000490 |       1.27 |
| A        | on-curve land drops t = 7 | 0.259030 | 0.258756 | -0.000274 | 0.000438 |       0.62 |
| A        | on-curve land drops t = 8 | 0.155754 | 0.155492 | -0.000262 | 0.000363 |       0.72 |
| A        | commander cast by t = 4   | 0.759896 | 0.760203 | +0.000307 | 0.000427 |       0.72 |
| A        | commander cast by t = 5   | 0.832708 | 0.832783 | +0.000075 | 0.000373 |       0.20 |
| A        | commander cast by t = 6   | 0.885887 | 0.886186 | +0.000299 | 0.000318 |       0.94 |
| A        | commander cast by t = 7   | 0.923598 | 0.923908 | +0.000310 | 0.000266 |       1.17 |
| A        | commander cast by t = 8   | 0.949699 | 0.949882 | +0.000183 | 0.000219 |       0.84 |
| A        | commander cast by t = 9   | 0.967393 | 0.967792 | +0.000399 | 0.000178 |       2.25 |
| A        | commander cast by t = 10  | 0.979169 | 0.979481 | +0.000312 | 0.000143 |       2.18 |
| B        | lands seen >= 2 by t = 1  | 0.856019 | 0.856544 | +0.000525 | 0.000351 |       1.50 |
| B        | lands seen >= 3 by t = 1  | 0.593712 | 0.594278 | +0.000566 | 0.000491 |       1.15 |
| B        | lands seen >= 4 by t = 1  | 0.291660 | 0.291156 | -0.000504 | 0.000455 |       1.11 |
| B        | lands seen >= 5 by t = 1  | 0.092091 | 0.091927 | -0.000164 | 0.000289 |       0.57 |
| B        | lands seen >= 6 by t = 1  | 0.016465 | 0.016471 | +0.000006 | 0.000127 |       0.05 |
| B        | lands seen >= 2 by t = 2  | 0.907340 | 0.907788 | +0.000448 | 0.000290 |       1.54 |
| B        | lands seen >= 3 by t = 2  | 0.702056 | 0.702761 | +0.000705 | 0.000457 |       1.54 |
| B        | lands seen >= 4 by t = 2  | 0.413137 | 0.413916 | +0.000779 | 0.000492 |       1.58 |
| B        | lands seen >= 5 by t = 2  | 0.170183 | 0.170810 | +0.000627 | 0.000376 |       1.67 |
| B        | lands seen >= 6 by t = 2  | 0.045235 | 0.045502 | +0.000267 | 0.000208 |       1.28 |
| B        | lands seen >= 2 by t = 3  | 0.941500 | 0.941227 | -0.000273 | 0.000235 |       1.17 |
| B        | lands seen >= 3 by t = 3  | 0.787779 | 0.787366 | -0.000413 | 0.000409 |       1.01 |
| B        | lands seen >= 4 by t = 3  | 0.530610 | 0.530761 | +0.000151 | 0.000499 |       0.30 |
| B        | lands seen >= 5 by t = 3  | 0.266297 | 0.267406 | +0.001109 | 0.000442 |       2.51 |
| B        | lands seen >= 6 by t = 3  | 0.093292 | 0.093531 | +0.000239 | 0.000291 |       0.82 |
| B        | lands seen >= 2 by t = 4  | 0.963705 | 0.963670 | -0.000035 | 0.000187 |       0.19 |
| B        | lands seen >= 3 by t = 4  | 0.852684 | 0.851751 | -0.000933 | 0.000354 |       2.63 |
| B        | lands seen >= 4 by t = 4  | 0.636335 | 0.635668 | -0.000667 | 0.000481 |       1.39 |
| B        | lands seen >= 5 by t = 4  | 0.372022 | 0.371286 | -0.000736 | 0.000483 |       1.52 |
| B        | lands seen >= 6 by t = 4  | 0.160572 | 0.160125 | -0.000447 | 0.000367 |       1.22 |
| B        | lands seen >= 2 by t = 5  | 0.977842 | 0.977798 | -0.000044 | 0.000147 |       0.30 |
| B        | lands seen >= 3 by t = 5  | 0.900086 | 0.900221 | +0.000135 | 0.000300 |       0.45 |
| B        | lands seen >= 4 by t = 5  | 0.726278 | 0.726935 | +0.000657 | 0.000446 |       1.47 |
| B        | lands seen >= 5 by t = 5  | 0.478935 | 0.478854 | -0.000081 | 0.000500 |       0.16 |
| B        | lands seen >= 6 by t = 5  | 0.243726 | 0.243433 | -0.000293 | 0.000429 |       0.68 |
| B        | lands seen >= 2 by t = 6  | 0.986678 | 0.986684 | +0.000006 | 0.000115 |       0.05 |
| B        | lands seen >= 3 by t = 6  | 0.933662 | 0.933457 | -0.000205 | 0.000249 |       0.83 |
| B        | lands seen >= 4 by t = 6  | 0.799356 | 0.799430 | +0.000074 | 0.000400 |       0.18 |
| B        | lands seen >= 5 by t = 6  | 0.580121 | 0.580724 | +0.000603 | 0.000494 |       1.22 |
| B        | lands seen >= 6 by t = 6  | 0.337275 | 0.337981 | +0.000706 | 0.000473 |       1.49 |
| C        | all colours at t = 2      | 0.731314 | 0.731525 | +0.000211 | 0.000443 |       0.48 |
| C        | all colours at t = 3      | 0.780686 | 0.780506 | -0.000180 | 0.000414 |       0.44 |
| C        | all colours at t = 4      | 0.822099 | 0.821671 | -0.000428 | 0.000382 |       1.12 |
| C        | all colours at t = 5      | 0.856515 | 0.856307 | -0.000208 | 0.000351 |       0.59 |
| C        | all colours at t = 6      | 0.884886 | 0.884774 | -0.000112 | 0.000319 |       0.35 |

62 checks, 0 outside the gate; max |delta| 0.001109, max |delta| / SE 2.63.

Reproduce: `GOLDFISH_VALIDATE_GAMES=1000000 node scripts/gate/goldfish-validate.mjs [table.md]` (no network; exits non-zero if any check is outside the gate).

## (2) Browser throughput

- Spec: `apps/web/e2e/goldfish-bench.spec.ts` opens `/lab/bench/`, clicks "Run benchmark", reads `gpm`, `games`, `seconds`. Output: `goldfish bench: 7587253 games/min in 0.8 s (12 cores)`.
- Pool: 8 workers (cap), UI thread left alone. A 4-core CI runner gets 3 workers; at the measured rate that is still well above the 100,000 games/min target, but the CI number is the one to record.
- Follow-up (non-blocking): after the next push, read the `goldfish bench:` line from the e2e job log (or `ci-status`) and add the link and number to this row.
- Local run needs `MSYS_NO_PATHCONV=1` under Git Bash so `BASE_PATH=/edh-lab` is not rewritten to a Windows path.

## (3) Real deck: Y'shtola, Night's Blessed

Top 10 EDHREC single commanders in the snapshot: see the script's first line (it lists them). Deck: `buildDeck(cmd, [], cards, edhrec, roles, {}, { seed: 1, budgetEur: 100 })`; `compileDeck(deck, { roles, combos })`; `resolveOptions({ games: 100000, seed: 1 })`; `runGoldfish`.

| Headline (100,000 games, 10 turns)         | Value                                                                                                          |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| Keep a 7-card hand                         | 80.3% (mean 0.24 mulligans)                                                                                    |
| Land drop on curve by turn 4 / turn 8      | 79.0% / 27.2%                                                                                                  |
| Mean mana available, turn 4 / turn 8       | 4.47 / 7.85                                                                                                    |
| All three colours by turn 4                | 97.6%                                                                                                          |
| Curve out (spend all mana on 1 to 3 drops) | 55.1%                                                                                                          |
| Flood / decked                             | 3.8% / 0.0%                                                                                                    |
| Commander cast by turn 4 / 6 / 10          | 85.0% / 96.1% / 99.6% (never 0.4%, median turn 4)                                                              |
| Combo assembled                            | none: 0 combos reachable for this deck (so the kill figures rest on damage alone, without Y'shtola's triggers) |
| Kill by turn 10                            | 30.4%, all by damage; median never                                                                             |

Coverage detail: 2 modelled, 50 text-only (profiled from Oracle text and Tagger tags), 34 unmodelled. The unmodelled ones are mostly removal (Swords to Plowshares, Vindicate), draw (Dig Through Time, Frantic Search, Curiosity, Syphon Mind), counterspells, sweepers, recursion, two tutors and two protection cards; the script prints the full list. Since T-090: Dig Through Time and Cut a Deal are modelled (24 draw hand models in all).

## Gaps (what is not modelled and visibly skews this deck)

| Gap                                                                                                                                                         | Effect on this deck                                                                                                                                                                                                                                                                                                                                                                           | Follow-up                                                                                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Draw spells unmodelled or text-only (14 of the 34 unmodelled cards are tagged draw, the commander included; Frantic Search and Dig Through Time among them) | Pessimistic: hands and land counts come from the natural draw only, so on-curve land drops and mana are slightly low.                                                                                                                                                                                                                                                                         | partly fixed (T-090): 24 hand models for plain, net and symmetric per-turn draws; board- and opponent-dependent engines, sacrifice draws and net-zero loots stay unmodelled |
| Y'shtola's own triggers not modelled (end-step draw; 2 damage and 2 life when a noncreature spell with MV 3 or more is cast)                                | Draw and kill figures are pessimistic: "kill 30.4%" and "median never" count creature damage only, and the extra cards never arrive.                                                                                                                                                                                                                                                          | T-074: commander trigger models for the top 10 commanders                                                                                                                   |
| Draw spells can deck the player (known)                                                                                                                     | `decked` is 0.0% here; a draw-heavy deck could overstate it.                                                                                                                                                                                                                                                                                                                                  | fixed (T-089): a draw spell is cast only while the library has more than its draw + 1 cards                                                                                 |
| Treasure-making spells treated as rituals (known)                                                                                                           | The engine keeps unused mana of single-use permanents across turns (exact for Treasure tokens already on the battlefield), but a spell that makes Treasure is modelled as a ritual whose mana lasts this phase only. Unspent Treasure mana is lost at the end of the phase, so carry-over into the next turn is missed: pessimistic for decks with Treasure makers. Not visible in this deck. | fixed (T-089): engine makes Treasure tokens for `mana.treasure`; profiles do not set it yet                                                                                 |
| Skipped cards are not reconsidered within a main phase (known)                                                                                              | After a ramp spell resolves, a 4-drop skipped earlier in the phase waits a turn: curve-out and commander-cast turn are pessimistic.                                                                                                                                                                                                                                                           | fixed (T-089): skips reset after each cast; ramp-first second look in the plan                                                                                              |
| Tutor type mask missing (known)                                                                                                                             | Tutors (Alisaie, Alphinaud here) find any card; not typed.                                                                                                                                                                                                                                                                                                                                    | fixed (T-089): engine honours `tutor.mask`; profiles do not set it or `cardTypes` yet                                                                                       |
| "Any colour" mana not narrowed to deck identity (known)                                                                                                     | Applies to hand models only; text profiles already narrow via anyColour. No visible effect on this deck (few hand-modelled cards).                                                                                                                                                                                                                                                            | fixed (T-090): hand-model any-colour mana narrows to the identity                                                                                                           |
| Note-only models drop text flags (known)                                                                                                                    | Cards with a note-only model lose their text-derived flags; none matter in the top lines here.                                                                                                                                                                                                                                                                                                | fixed (T-090): a note-only model keeps the text flags                                                                                                                       |
| No interaction, removal, counters, recursion                                                                                                                | Expected for a goldfish; most of the 34 unmodelled cards are interaction. Kill turn is damage only, so "median never" is correct for a control-leaning deck.                                                                                                                                                                                                                                  | none (out of scope, `OUT_OF_SCOPE`)                                                                                                                                         |
| No combos reachable                                                                                                                                         | The row "combo by turn" is empty for this commander. Needs a combo-based deck to exercise it.                                                                                                                                                                                                                                                                                                 | T-073: add a second bench commander with combos to the gate                                                                                                                 |

Task ids are suggestions (the last card is T-065); the orchestrator may renumber.

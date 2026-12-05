# Forge fixtures

synthetic: false

Everything in `real/` is real output of Forge **2.0.16** (`forge-version.json`), captured on 2026-12-05 on
Windows 11 / Java 17 with `scripts/forge/run-game.mjs` (`--forge <install dir>`, default `-Xmx2g`). Line
endings are normalised to LF (Forge on Windows prints mostly CRLF); nothing else was edited. Each
`*.stdout.txt` is the process stdout, `*.stderr.txt` its stderr. See `docs/forge-notes.md` for the format.

| File                          | Run                                                                                | What it shows                                                                                                     |
| ----------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `real/verbose.*`              | decks 1-4, `--seed 1` (`-n 1 -c 300`, full log)                                    | 1 game, 45 log turns, seat 1 wins; seats 2-3 lose to life 0, seat 4 to 21 commander damage. Outcome `Turn 23`.    |
| `real/quiet.*`                | decks 1-4, `--games 3 --seed 2 --quiet`                                            | 3 results-only games, seat 1 wins all three; `Match Result` is cumulative.                                        |
| `real/timeout.*`              | decks 1-4, `--clock 5 --seed 3` (full log)                                         | Clock draw: `Stopping slow match as draw` before the log, then all 4 seats "has won" and a bogus `Game Result`.   |
| `real/quiet-clock.*`          | decks 1-4, `--games 4 --clock 12 --seed 6 --quiet`                                 | 4 games: 1, 2 and 4 stopped by the clock (game 2 with one real loss), game 3 a real win; `Correcting zone` lines. |
| `real/unknown-cards.*`        | decks 1, probe, 3, 4, `--seed 4 --quiet`                                           | stderr: `An unsupported card was requested` for 3 names; the game still runs (seat 1 wins).                       |
| `real/verbose-seat3.*`        | decks 1-4, `--seed 9` (full log; T-071)                                            | 1 game, 32 log turns, seat 3 (Tifa Lockhart) wins, all others to life 0. Outcome `Turn 16`.                       |
| `real/verbose-two-clock.*`    | decks 1-4, `--games 2 --clock 12 --seed 6` (full log; T-071, 4 runs in parallel)   | 2 logged games, both clock draws (13 and 20 log turns): how blocks follow each other in one run.                  |
| `real/decks/1-4-*.dck`        | `scripts/forge/make-fixture-decks.mjs` (origin/data, `buildDeck`, seed 1, 100 EUR) | The 4 decks, exactly as written by `writeDck` and played.                                                         |
| `real/decks/probe-krenko.dck` | deck 2 with 11 Mountains replaced by name probes                                   | Which names Forge accepts (split, DFC, adventure, flip, accents, bad set code, bogus name).                       |
| `decks/deck-100.json`         | the `DckDeck` behind deck 1                                                        | Input of the writer's golden test (`test/golden/deck-100.dck`).                                                   |

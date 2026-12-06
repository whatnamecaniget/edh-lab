# Forge notes (T-070 spike)

What we learned by running real Forge headless. Everything below was observed on 2026-12-05 with the pinned
release on a Windows 11 desktop (AMD Ryzen 5 9600X, 6 cores / 12 threads, 31 GB RAM, Temurin Java 17.0.20.1).
Linux (GitHub Actions) has **not** been run yet; the items T-074/T-082 must check there are listed at the end.

## Version and install

- Pinned: Forge **2.0.16** (GitHub release `forge-2.0.16`, built 2026-11-11 01:23:23; it reports itself as
  `Forge v.2.0.16-SNAPSHOT-11.11`). Pin, URL and sha256: `packages/forge-runner/forge-version.json`.
- The official release asset `forge-installer-2.0.16.tar.bz2` (301 MB, sha256 `feb1338c…15d0`) is a plain
  archive, not an installer: extract it and the desktop jar runs `sim` headless. No Maven build is needed.
- `node scripts/forge/install.mjs <dir>` downloads it (about 60 s here), checks the sha256, extracts it into
  `<dir>` (about 15 s, 454 MB on disk), writes `forge.profile.properties` and `.forge-version`, and deletes
  the archive (`--keep-archive` keeps it). Re-running it is a no-op. On Windows it uses `System32\tar.exe`
  (bsdtar; Git Bash's GNU tar cannot read `D:/` paths or bz2 without an external bzip2); elsewhere `tar -xjf`.
- The jar is `forge-gui-desktop-2.0.16-jar-with-dependencies.jar` (32 MB). The card database is
  `res/cardsfolder` (34,495 card scripts, loaded in about 8 s at every start).
- `forge.profile.properties` (`userDir=./user/`, `cacheDir=./cache/`) keeps Forge's preferences and its
  `forge.log` files inside the install dir. Without it Forge writes to `%APPDATA%\Forge` /
  `~/.forge` and `~/.cache/forge`.

## Command line

`node scripts/forge/run-game.mjs --decks a.dck b.dck c.dck d.dck --out game.txt` runs, with the Forge install
dir as working directory:

```sh
java -Xmx2g -Djava.awt.headless=true -Dfile.encoding=UTF-8 -Dsun.stdout.encoding=UTF-8 \
  -Dsun.stderr.encoding=UTF-8 -Dio.netty.tryReflectionSetAccessible=true \
  -jar forge-gui-desktop-2.0.16-jar-with-dependencies.jar \
  sim -D <abs deck dir> -d 1-a.dck 2-b.dck 3-c.dck 4-d.dck -f Commander -n 1 -c 300 [-s <seed>] [-q]
```

- **Working directory must be the install dir.** Started elsewhere, Forge crashes at once with
  `MissingResourceException: Can't find bundle for base name en-US` (it loads `res/` relative to the cwd), and
  it also misses `forge.profile.properties`.
- **Headless works without a display** (on Windows, with `-Djava.awt.headless=true`); sim mode never opens a
  window. xvfb should not be needed on Linux, but that is unverified.
- `-D <dir>` must be an absolute directory; `-d` then takes file names in it (a name ending in `.xxx` is a file,
  otherwise a deck name). The script copies the decks into a temp dir as `<seat>-<file>` so names never clash.
- `sim --help` of 2.0.16 (verbatim flags): `-d` decks, `-D` deck dir, `-n` games, `-m` best-of matches
  (overrides `-n`), `-t` tournament type, `-p` players per tournament match, `-f` format, `-s` RNG seed,
  `-a` AI profile per player, `-c` clock seconds (default 120), `-mc on|max|off` Monte Carlo AI refinement
  (default off in sim), `-q` quiet.
- **There is no "verbose" flag: the per-turn game log is printed unless `-q` is given.** With `-q` only the
  results are printed. Note the log is printed in one block **after** each game ends.
- `-s <seed>` makes a game reproducible: seed 1 replayed byte-for-byte (except the timing line) on a second
  run. Not checked under heavy parallel load (the AI has time-limited decisions, so load could change them).
- Forge does **not** validate Commander legality in sim: the mono-red probe deck with blue cards (Delver of
  Secrets, Fire // Ice) played, and after its 3 unknown cards were dropped it played with 97 cards. Our own
  validator must run before Forge.
- Exit code was 0 for every finished run, including clock draws and unknown cards.

## Output format (stdout)

Startup lines, then one header line:

```
Ai(1)-Fixture 1 Y'shtola, Night's Blessed vs Ai(2)-Fixture 2 Krenko, Mob Boss vs … - one game of Commander seed 1
```

- **Seats**: `Ai(N)-<deck Name=>` where N is the position in `-d` (1-based). The name after `Ai(N)-` is the
  `.dck` `Name=` metadata, not the file name, and may contain commas and apostrophes.
- **Turn order**: the starting player is random (seeded); play then follows seat order (verbose fixture:
  3, 4, 1, 2, 3, …). Eliminated players are skipped.

Per game, after the log (or alone with `-q`):

```
Game Outcome: Match Duration 0m : 10s
Game Outcome: Turn 23
Game Outcome: Ai(1)-Fixture 1 Y'shtola, Night's Blessed has won because all opponents have lost
Game Outcome: Ai(2)-Fixture 2 Krenko, Mob Boss has lost because life total reached 0
Game Outcome: Ai(3)-Fixture 3 Tifa Lockhart has lost because life total reached 0
Game Outcome: Ai(4)-Fixture 4 Edgar Markov has lost due to accumulation of 21 damage from generals
Match Result: Ai(1)-…: 1 Ai(2)-…: 0 Ai(3)-…: 0 Ai(4)-…: 0
Game Result: Game 1 ended in 11322 ms. Ai(1)-Fixture 1 Y'shtola, Night's Blessed has won!
```

- **Winner**: the `Game Result: Game N ended in X ms. <seat> has won!` line, but see draws below.
- **Turn count — careful**: `Game Outcome: Turn N` is **not** the number of turns taken. It is
  ceil(T / 2) where T is the last global turn number in the log (verbose: 45 log turns → `Turn 23`;
  clock fixture: 21 → `Turn 11`). Use the log's `Turn: Turn T (<seat>)` lines when verbose; in quiet mode
  T is 2N-1 or 2N.
- **Match Result** is cumulative over the `-n` games of the run, not per game.
- **Loss reasons** (strings from `res/languages/en-US.properties`; observed ones marked _):
  `has lost because life total reached 0`_, `has lost due to accumulation of 21 damage from generals`*
  (commander damage), `has lost because of obtaining 10 poison counters`,
  `has lost trying to draw cards from empty library`, `has conceded`,
  `has lost because an opponent has won by spell '<card>'`, `has lost due to effect of spell '<card>'`,
  `has lost for unknown reason (this is a bug)`. Win reasons: `has won because all opponents have lost`*,
  `has won due to effect of '<card>'`.
- **Clock draws (timeouts) are reported as a win.** When `-c` runs out Forge prints
  `Stopping slow match as draw` (immediately, so it comes **before** that game's log/outcome block), then
  every surviving player gets `has won because all opponents have lost`, `Match Result` credits one of them
  and `Game Result` says `<seat> has won!` (`timeout.stdout.txt`, games 1, 2 and 4 of
  `quiet-clock.stdout.txt`; in game 2 an eliminated player keeps its real loss line). A parser must treat
  "`Stopping slow match as draw` before the block" or "more than one `has won`" as a timeout, never as a
  win. The game's ms is then about the clock (12,000-12,057 ms for `-c 12`). Forge's own draw text
  (`It's a draw!`) was never printed.
- After a clock stop, Forge prints `Correcting zone for <card> (id)` lines and stderr gets an
  `InterruptedException` stack trace; harmless.
- Commander mulligan: the free first mulligan prints `has mulliganed down to 7 cards`, then `… down to 6`;
  keeps print `has kept a hand of 7 cards`.

Verbose log line kinds seen (prefix before the first `:`): `Phase`, `Mana`, `Resolve Stack`, `Add To Stack`
(`<seat> cast <card>[ targeting …]`), `Damage` (`<card> (id) deals N [combat|non-combat] damage to <seat or
card>`), `Life` (`Life: <seat> 40 > 37`, the prefix is doubled), `Turn`, `Land` (`<seat> played <card> (id)`),
`Combat`, `Zone Change` (`<card> (id) was put into Graveyard from Battlefield`), `Replacement Effect`,
`Mulligan`, `Discard`, `Player Control`. Some combat continuation lines have no prefix
(`Ai(3)-… didn't block …`). A commander cast shows as an ordinary `Add To Stack: <seat> cast <commander>`.

Line endings: on Windows Forge prints CRLF for most lines and bare LF for a few (Java `\n` inside strings).
The committed fixtures are normalised to LF (repo `.gitattributes`); parsers must split on `\r?\n`.

## Parser facts (T-071, verified)

Checked against the fixtures, 13 more real games (seeds 5, 8-12 and a 5-game seed-11 run, scratch only) and
the 2.0.16 jar itself (`javap -c` on `forge.game.GameLogFormatter`, `GameOutcome`, `Game`, `GameLogEntryType`,
`forge.view.SimulateMatch`; strings from `res/languages/en-US.properties`).

- **`Game Outcome: Turn N` is `(int) Math.ceil(T / 2.0)`**, T = `PhaseHandler.getTurn()`, the same counter the
  `Turn: Turn T` lines print (bytecode of `GameLogFormatter.visit(GameEventGameOutcome)`). Held in all 15 logged
  games, odd and even T (46 → 23, 45 → 23, 35 → 18, 32 → 16). Quiet output therefore only bounds T to 2N-1 or
  2N; the parser reports 2N-1 there and the exact T when the log is present.
- **Entry types** (`GameLogEntryType` captions, the complete list): `Game Outcome`, `Match Result`, `Sideboard`,
  `Turn`, `Mulligan`, `Ante`, `Draft`, `Zone Change`, `Player Control`, `Damage`, `Life`, `Land`, `Discard`,
  `Combat`, `Information`, `Resolve Stack`, `Add To Stack`, `Replacement Effect`, `Mana`, `Phase`. A line not
  starting with one of these continues the previous entry (multi-line `Resolve Stack` with blank lines and `•`
  bullets; `Combat` entries with one bare `Ai(N)-… assigned/didn't block …` line per blocker). There is **no draw
  entry type**: card draws appear only inside `Resolve Stack` text, so the parser never emits `draw` events.
- **`Game Result`** (SimulateMatch format strings): `\nGame Result: Game %d ended in %d ms. %s has won!\n` or
  `\nGame Result: Game %d ended in a Draw! Took %d ms.` (the draw form never observed).
- **Header**: `Ai(1)-<name> vs Ai(2)-<name> … - <n> game(s) of <format>[ seed <s>]`, `<n>` from
  `Lang.nounWithNumeral` (`one game`, `two games`, …). With `-a <profile>` each header entry gets ` [<profile>]`
  (not observed; the log's player names do not have it).
- **Possessives**: `Phase: Ai(2)-Fixture 2 Krenko, Mob Boss' Upkeep step` (name ending in `s`) vs `…'s Upkeep step`.
- **Life** lines are `Life: Life: <seat> a > b` (the template `Life: {0} {1} > {2}` under the `Life` type).
- **Damage** (`{0} deals {1} {2} damage to {3}{4}.`): `combat`/`non-combat` appears only when the target is a
  player; combat damage to creatures prints plain `deals N damage to <card>`. `{4}` can be ` (as poison counters)`
  (infect; not observed). The source's controller is never printed.
- **Zone Change**: `<card> (id) was put into Graveyard from Battlefield.` (deaths, any permanent type: tokens,
  artifacts, enchantments too), `… into Exile from Battlefield.`, and `Send countered spell to Graveyard`. A
  commander going back to the command zone prints nothing; recasts are ordinary `cast` lines.
- **Mulligan**: `has mulliganed down to N cards.` (with a full stop; the free first mulligan says 7) and
  `has kept a hand of N cards` (no full stop).
- **`Correcting zone for …`** is printed live, not only after a clock stop (seen at the start of a normal
  300 s-clock game); like `Stopping slow match as draw` it lands before that game's log block.
- **Who lost last** (`endReason`): Forge prints `Game Outcome` lines in seat order, not elimination order, and
  prints no "player lost" log line. With the log, the parser ranks losers by their **last hit**: the last `Life`
  line naming the seat or `Damage` line dealing damage to it (an eliminated player is never named again). The
  last-own-turn rule is wrong when knock-outs come close together (seat 2 dies to commander damage on its turn
  11, then on turn 12 seat 3 kills seat 0, whose last turn was 9: the game ended by `life`), so it is only the
  fallback when a loser was never hit; without a log (quiet) the majority loss reason is used, `unknown` on a
  tie. Verbose fixture: Tifa's combat damage to Edgar Markov (3 + 5 + 14 on turns 17, 21, 25) reaches 21 on
  turn 25; Krenko goes to −10 on turn 41; Tifa Lockhart is hit to 0 on turn 45, so the game ended by `life`.
- **`turns` counts every player's turn** (Forge's global counter): 45 in a 4-player game is about 11 rounds.
  T-074's mean win turn and T-075's `endTurn` must convert (per seat, via `activeSeatByTurn`, or divide by the
  players still in) before comparing with goldfish's per-player turns.
- **First player**: Forge picks who takes turn 1 at random (seeded), not seat 0 (verbose: Ai(3); timeout: Ai(2);
  two-clock: Ai(4)). `GameResult.firstSeat` gives it when the log is present (absent with `-q`). Core's
  `PodPlan` seat rotation assumes seat 0 goes first, so seat balance there is about deck order only, not who
  plays first.
- **What `GameEvent.seat` means**: the player the line names first, for `land`, `cast`/`commanderCast`, stack
  triggers/activations, `mulligan`, `attack` and block lines, `lifeChange`, `Discard`, `Player Control`, and
  resolves that start with a player or carry `Activator: Ai(N)-…`. For `damage`, `death`, `Mana`,
  `Replacement Effect`, `Zone Change` and resolves without `Activator:` it is the **active player**, not the
  controller or owner (Forge never prints those): Krenko dying to Edgar Markov's Mortify on turn 18 is tagged
  with Edgar's seat. `target` is the player dealt damage or attacked.
- **`card` drops the object id** (`Goblin Token (434)` → `Goblin Token`), so two Goblin Tokens look the same
  there; `GameEvent.id` keeps the id where the line prints one (lands, deaths, damage sources, single
  attackers, discards, mana sources, `Card (id) - …` resolves; casts print none). Ids are unique within a game,
  so T-080 can track permanents by id. About half of the resolves (triggered abilities, e.g. `Landfall — …`)
  have no `card` at all.
- Seen in the first real nightly (2026-12-05) and classified: poison, decking, and spell alternate wins. The
  winner prints `has won due to effect of '<card>'` (not `because all opponents have lost`) and every other seat
  `has lost because an opponent has won by spell '<card>'`; both give `endReason: "altwin"` (CR 104.2b), and the
  winner is still the seat that `has won`. Cards seen: Simic Ascendancy, Mechanized Production, Triskaidekaphile.
  The "has won due to effect of" line is the winner's text, never a life win: it only looked mislabelled because
  the loss texts of the others are not life texts.
- Not observed, parsed leniently: concession and draws. The concede text is classified from the language file
  with a warning; bug texts (`has lost for unknown reason`) and `has lost due to effect of spell` give
  `endReason: "unknown"` and a warning.

## Card names (`forgeName`)

- Forge keys transform / modal DFC / adventure / flip / meld cards by the **front face**; split cards
  (incl. aftermath and fuse) by **both halves joined with `//`**, as Scryfall does.
- Verified with the probe deck (`fixtures/real/decks/probe-krenko.dck`): accepted `Fire // Ice`,
  `Commit // Memory`, `Delver of Secrets`, `Bonecrusher Giant`, `Akki Lavarunner`, `Lim-Dûl's Vault`,
  `Sol Ring|C21`; rejected `Delver of Secrets // Insectile Aberration` and `Brazen Borrower // Petty Theft`
  (full DFC / adventure names) and `Not A Real Card`.
- An unknown **set code** (`Arcane Signet|ZZZ`) is accepted silently (Forge picks a printing). The fixture
  decks are written without set codes.
- **Unknown card names**: Forge prints to **stderr**, twice per entry while loading the decks,
  `An unsupported card was requested: "<name>" from "<set or null>".` followed by
  `Forge could not find this card in the Database. …`, then plays on **without** the card (the deck is
  silently smaller; exit code 0). `unknownToForge(stderr)` returns these names once each; that regex is the
  check used, and run-game prints its result as `unknownCards`.
- Forge also logs `The card <name> was not assigned to any set` for a few of its own cards at start-up; that
  is not about our decks.

## Time and memory (this machine)

- JVM start + card database load: about 9 s per java process (`sim --help` took 9.2 s), so run many games
  per process (`-n`) or keep processes busy.
- Single process, one game at a time, 8 distinct finished games (seeds 1, 2, 4, 5): 8.5 to 61.7 s per game,
  mean 22 s, median 15 s (`Game Outcome: Turn` 16-31, i.e. roughly 31-62 log turns). With start-up, a
  3-game process took 69.5 s and 104.6 s: **1.7-2.6 games/min** for one process.
- Peak working set 1.0 GB at `-Xmx2g` (3 games in one process); CPU 137 s over 69.5 s wall, i.e. a Forge
  process keeps about 2 cores busy (the AI evaluates options on a thread pool).
- 4 processes in parallel × 3 games: 12 games in 170 s wall = **4.2 games/min**; per game 5-112 s
  (mean 40 s, slower under contention). The longest games dominate wall time.
- Clock: the 300 s clock never fired in any game played with it; the slowest game took 112 s (under load).
- Rough Actions arithmetic for T-074, unmeasured (ubuntu-latest: 4 vCPU, 16 GB; guess 1-2 games/min per
  runner with 2 processes): 8 shards × 120 min ≈ 1,000-1,900 games, so 2,000/night is borderline with 8
  shards. T-074 should measure on the first real run and size shards (more matrix jobs) and the clock from it.
  Measured since: see "First real nightly on Actions" below (1.17 process-min per game, 12-14 shards).
  Public repo: Actions minutes are free; a private repo's 2,000 min/month cap would not allow this nightly.

## First real nightly on Actions (T-084 reading of run 47547536411, 2026-12-05)

ubuntu-latest (4 vCPU), Temurin 17, Forge 2.0.16, 1 shard, CONCURRENCY 2, 2 games per process, clock 240 s,
data from `forge/summary.json` and `forge/results-2026-12-05.json.gz` on `data`:

- 182 of 196 planned games in 106.4 min (budget 100 min; 7 pods skipped for time), 0 failures, 0 unknown cards,
  8 timeouts (4.4%, all at the 240 s clock), seat-bias chi-square p 0.54.
- Forge's own time per game: mean 63.3 s (timeouts included); finished games mean 55 s, median 41 s, p10 21 s,
  p90 111 s, max 235 s. Global turns per finished game: median 37 (p10 29, p90 47); ~1.1 s per global turn.
- Process wall not spent in games: 2 x 106.4 min - 192.1 game-min = 20.6 min over 91 pods = **~13.6 s per pod**
  (JVM start and card database load, plus the idle tail of the last pods).
- **1.17 process-minutes per game**; against the 100-minute start budget (pods started before it finish after
  it) the planner uses `MIN_PER_GAME` 1.15 (was a 0.666 guess, 1.75x too optimistic): 173 games per shard of
  2 x 100 min, so 2,000 games need 12 shards and the default 2,400 need 14 (`MAX_SHARDS` 16).
- Game 2 of a process is faster per turn than game 1 (median 0.87 s vs 1.27 s per global turn): JIT warm-up,
  one more reason to run several games per process.
- Verified on Linux by this run: `install.mjs` with GNU tar, Temurin 17 from `actions/setup-java`, `sim` headless
  without xvfb, 2 Forge processes sharing one install dir, and the output format (every game parsed; the only
  parser warnings were loss texts, T-085). `-s` reproducibility on the runner is still unchecked.

## First 2,000-game nightly (T-087 reading of run 47564014084, 2026-12-05)

12 shards, 998 planned pods (1,996 games), `data`: `forge/summary.json`, `forge/results-2026-12-05.json.gz`.

- Played 1,894 games (947 pods). 50 pods skipped, all in shards 0, 4, 8 and 11 (11, 13, 14 and 12 pods),
  all from pod a0837 on: the tail of their stripes. Shards 1-3, 5-7, 9, 10 skipped nothing (a0203, the OOM, sat on shard 10). Striping was not the
  cause: the pods per shard were equal (83 or 84) and the seats of the six slowest decks were spread 114-144 per
  shard. The same games ran 1.2-1.26x slower than the decks' means on shards 0, 4, 8 and 11 and 0.70-0.77x on 5,
  9 and 10, with the same turn counts (38-39 global turns). So it is **runner speed**, which no plan can predict:
  80 s a game on the slow runners (1.47 process-min per game with JVM starts, 190 game-min per process pair, the
  100-minute start budget used up after 68-73 pods) against 45-50 s on the fast ones (mean 64.5 s, 1.29).
- Planner fix: `MIN_PER_GAME` 1.45 (the slow runners), so a shard holds 2 x 100 / 1.45 = 137 games and the plan is
  capped at `MAX_SHARDS` x 137 = 2,192 games (the default 2,400 plans 2,192 and says so in `plan.warnings`).
  Slow runners then skip at most a pod or two each (under 2% of the pods); the fast ones finish early. Played
  games stay above the 2,000 F9 needs unless a majority of runners is slower than the slow ones were.
- Heap: pod a0203 (Krenko deck) died with `java.lang.OutOfMemoryError: Java heap space` at `-Xmx2g`, twice.
  The default is now `-Xmx3g` (2 processes x 3g leave 10 GB of the 16 GB runner), and the retry of a pod whose
  output has an `OutOfMemoryError` runs with `-Xmx4g` (`OOM_RETRY_XMX`; 2 x 4g still fits). Other crashes retry
  with the same heap. `--xmx` on `run-shard` stays a parameter. `scripts/forge/run-game.mjs` (a local probe
  tool) still defaults to 2g.
- Loss text `has lost due to effect of spell '<card>'` (Pact of Negation, pods a0482 game 2 and a0247 game 1) is a
  spell making a player lose (CR 104.3e): classified `altwin` like a spell's win for the opponents (CR 104.2b),
  because the replay file schema (core, web) has no other value for it. Both games ended `life` anyway: the
  Pact loser was not the last one out. The logs of those two pods were not kept (not in the sample), so the
  fixture `test/parse/real-outcomes/effect-loss.sim.txt` has the real loss text and pod seats but a
  reconstructed outcome block. Since T-087 a pod with any parser warning keeps its log. All 136 logs kept on
  `data` parse with no warning except a0203 (`expected 2 games (header), found 0`, the OOM).
- **Who starts game 2+ of a process:** the lowest-seated loser of the previous game, never its winner: in all 87
  game-2s with a game-1 winner, `firstSeat` was the first loser in seat order (Forge gives the start to a loser,
  as in a match). Game 1's first player is random (24/23/19/25 by seat). So a pod's `-n` games are independent
  shuffles but not independent in turn order; seat bias of game 2+ reflects game 1's result.

## Same-night reruns (T-088)

Pod ids restart at `a0001` (nightly) or `c0001` (calibration) every run, so the merge first deletes the `<night>-*` files
in `--out` before copying: `logs/` and `replays/` when the run has regular games, `calibration-logs/` when it has
calibration pods. A calibration run and a nightly run on one date never delete each other's files (different
directories, and the ids differ by `a`/`c`); a calibration-only run does not touch `logs/` or `replays/`. Other nights
are pruned by `--keep-days` only.

## Optimise requests (T-094)

A request with `"purpose": "optimise"` (schema stays 1) is an experiment: `gauntlet.decks[0]` is the baseline, the
other decks are variants (at least one), `opponents` must be `"archetypes"`. Each deck may carry `key`, core's
`deckKey` of the deck exactly as sent (`unmatched` included); `parseRequest` recomputes it and refuses a mismatch
(and fills in a missing key), so the app and the runner never name one list with two keys. Two decks with the same
list or id are refused. A plain request may carry keys too (checked the same way) and is otherwise unchanged.

Planning (`planOptimise`, seed stream 5): triples = games / (gamesPerPod x 4 x decks), at least 1 (with a warning
when that one block is more than the games asked); triples come from back-to-back seeded shuffles of the archetype
ids (every archetype used about equally), and each triple is played in 4 rotations: the deck under test sits in
seat 0..3 in the four rotations, the opponents keep the same order after it. One rotation
is a **group**: every deck plays it once, with the group's Forge seed. So every deck has the same opponents,
seats, seeds and games. The n-th group depends only on the night and the archetypes, not on the deck count or
budget (a bigger budget adds groups at the end). Within a group the decks come in a seeded random order, so the
shard stripes (pod j to shard j mod S) do not tie one deck to some runners: a slow runner hits Forge's clock
more, and a timeout is a game nobody wins. The plan carries `optimise: { arms: [{ id, key, role }], groups:
[[pod id per arm]], gamesPerArm }`; pod ids stay `<night>-r0001` ….

Merging: only groups that every deck played in full (each pod with all `gamesPerPod` games; timeouts count as
games) are counted, so a skipped or crashed pod drops its whole group, with a warning in `summary.json`. The
games also stay in `results-<date>.json.gz` as ordinary request games. Files (gzip JSON, schema 1):

An experiment is named by `experimentId(baseline key, variant keys)` (core `deckKey` over the baseline as
"commander" and the variant keys as cards: same id for the same baseline and variant set in any order). A **run**
is one experiment on one date, `<date>/<experiment>`.

- `optimise-<date>-<experiment>.json.gz`: `{ schema, date, experiment, baseline (key), arms: [{ key, id, name,
  role }], gamesPerPod, groups: { planned, complete }, counts: ArmCounts[], timeouts: number[], inTotals }`,
  counts and timeouts in `arms` order; counts with `nights: 1` and `opponents` (archetype id to `{ games, wins }`);
  timeouts = games stopped by a clock (counted in games, nobody won them).
- `optimise-totals.json.gz`: `{ schema, updated, nights: ["<date>/<experiment>"], counts: ArmCounts[], timeouts:
  { <key>: n } }`, core `accumulate` of every run by deck key (sorted by key; `nights` per deck = runs).

Neither is pruned (`pruneList` skips `optimise-*`): they are tiny and an experiment adds up across nights. Two
different experiments on one date are two runs: both night files stay and both count in the totals. The same run
merged again (a re-run of the publish job, or the same experiment dispatched twice that date) replaces itself:
its earlier night file's counts are subtracted from the totals before the new ones are added. That needs the
earlier file with the same decks and `inTotals` not false; otherwise (totals hold the run but the file is
missing or does not match) the totals stay as they were and the new night file is written with `inTotals: false`,
so a later re-run never subtracts what the totals never held. These warnings go to `summary.json` and stderr.
Unreadable totals stop the merge before anything is written (they hold every earlier run). A night without an
optimise request writes neither file. `scripts/ci/copy-data.sh` copies `forge/optimise-*.json.gz` into the app
build (`<base>/data/forge/`).

## Fixtures (`packages/forge-runner/fixtures/real/`)

Captured with `scripts/forge/run-game.mjs` against Forge 2.0.16 (real, not synthetic). See the fixtures
README for each file. Decks: `scripts/forge/make-fixture-decks.mjs` (4 `buildDeck` decks from `origin/data`).

## What T-074 / T-082 must verify on Linux (Actions)

1. `install.mjs` with GNU `tar -xjf` on ubuntu-latest; the jar runs with Temurin 17 from `actions/setup-java`.
2. `sim` runs headless without xvfb (if it fails with a `HeadlessException`, add `xvfb-run -a`).
3. Per-game time and memory on a 4 vCPU runner, and how many parallel processes per runner pay off.
4. Linux output uses LF only and otherwise matches these fixtures (same prefixes, same outcome lines).
5. Several Forge processes sharing one install dir (shared `user/` dir, `forge.log`) do not interfere;
   locally 4 parallel processes from one dir worked.
6. Whether `-s` reproducibility holds on the runner.

## Calibration pods (T-075 requirements; T-084 changes)

`scripts/gate/calibrate.mjs` compares Forge games with goldfish. For it to find the games:

- One pod = one gauntlet deck + three do-nothing decks. The gauntlet deck's `.dck` `Name=` equals its gauntlet name or id. The do-nothing decks' `Name=` starts with `Do nothing` (`DO_NOTHING_PREFIX`, exported from `packages/forge-runner/src/calibrate/collect.ts`: `Do nothing 1/2/3`), unique in the pod and never equal to a gauntlet id or name. Otherwise the pod is skipped with a warning. Pass `--decks` the archetype decks only (not a decks.json that also lists the do-nothing decks: every seat would then match a deck and every game would be skipped).
- Run `sim` WITHOUT `-q` (the full log is needed). Keep every calibration game's raw stdout (`keepLogs: "all"`) as `*.txt` or `*.log` (`.gz` allowed) in a results directory of its own (searched recursively). Never keep a crashed attempt next to its retry (complete games would count twice). Games without a `Game Result:` line are skipped.
- Since T-084: **5 games per Forge process** (`-n 5`, one `-s` seed per pod) and a **60 s clock**; the report compares up to own turn 7 (`--max-turns 7`). T-075 asked for one `-s` seed per game; that rule is relaxed: the games of one process are independent shuffles from the pod's seed (different card ids, hands and first land drops in every game of the probe), and the only carried-over state is who starts (the lowest-seated loser of the previous game, see the first-nightly notes). In a 4-player game nobody skips the first draw (CR 103.8c), so who starts does not change any own-turn metric. Clock stops are excluded from the win-turn row and, unless they reached the horizon, from the commander rows.
- Report step inputs: `archetypes.json` as `--decks`; `cards.json.gz`, `roles.json`, `combos.json.gz` from `data` (or `--cards/--roles/--combos`). Run: `node --experimental-transform-types --no-warnings scripts/gate/calibrate.mjs --results <dir> --decks archetypes.json --max-turns 7 [--out report.md]` (exit 0 even on misses).
- **Verdict (T-084): pooled over decks** (core `poolCalibration`): per metric the mean of the decks' deltas (Forge - goldfish, each deck the same weight) with a 95% t interval over decks, judged by the T-075 rule (a "miss" only when the whole interval lies outside the tolerance, otherwise "inconclusive" past it). A harness or goldfish-model bias moves every deck the same way, so 30 decks x ~40 games resolve +-0.75 turns and +-0.6 lands easily (since T-086 ~120 games a deck); each deck's own rows stay in the report as information only. The report also has a "Forge run" section: the share of games reaching own turn 7, games won before it, games the clock cut before it, clock stops, own turns (p10/median/p90) and Forge ms per game.
- Known bias: Forge's log shows land drops only (`Land:`), so ramp decks read low on lands versus goldfish. Only the first partner commander is compared.
- Do-nothing deck: 99 Wastes under Progenitus (never castable). In the probe they only played Wastes and passed; they mulligan all-Wastes hands down to five (Forge's AI keep rule sends back a hand of only lands).

## Calibration runs (`forge-calibrate.yml`, T-084)

Calibration left the nightly (the nightly spends 100% on the gauntlet; the plan's `--calibrate` path is kept,
off). The weekly/dispatch workflow plans with `plan --calibration-only` (`buildCalibrationPlan`): 120 games per
deck (T-086; 40 before) in pods of 5, round by round with the deck order shifted every round so a shard that runs out of time cuts
every deck about equally, the deck's seat rotating over its pods.

Local probe that chose the settings (this desktop, Forge 2.0.16, 2 processes, `-n 5 -c 60`, Krenko, Urza,
Atraxa and Tifa from `archetypes.json`, 5 games each, scratch only):

|                                  | 4-player (deck + 3 do-nothing)                  | 2-player (deck + 1 do-nothing) |
| -------------------------------- | ----------------------------------------------- | ------------------------------ |
| Shard wall for 20 games          | 194.8 s (19.5 s a game with JVM starts)         | 49.5 s                         |
| Forge ms per game                | median 6.1 s, mean 13.5 s, 1 clock stop, 1 draw | 0.6-11.4 s                     |
| Own turns taken                  | median 10 (p10 7, p90 17)                       | median ~7                      |
| Reached own turn 7               | 19 of 20 (1 won on turn 6)                      | 15 of 20 (won earlier)         |
| Won before casting the commander | 0                                               | 3                              |

- **60 s clock**: 4-player calibration games mostly end by a win long before it (Krenko wins on own turn 7-9
  in 4-25 s); only a slow AI board (Urza, 20 own turns) or a loop hits it. A runner is ~2.5x slower per game
  (regular games: 63 s vs ~25 s), so the first run must confirm the share reaching own turn 7 (the report's
  "Forge run" section). A Forge draw (`has accepted that the game is a draw`, game 4 of the Tifa pod at
  58.7 s) was also seen: the parser gives it `endReason: "draw"`.
- **2-player rejected**: 4x cheaper, but the metrics change: the deck kills its one 40-life opponent before
  own turn 7 in 5 of 20 games (vs 1 of 20 in 4-player; the lands-at-7 row loses them), wins before casting its
  commander in 3 (vs 0), and turn order starts to matter: in a 2-player game the starting player skips its
  first draw (CR 103.8a), and game 1's starter is random (later games: the idle loser), while in 4-player
  nobody skips it (CR 103.8c), as goldfish assumes (`firstDraw` true). So calibration stays 4-player.
- **What the first forge-calibrate run must report** (step summary and `forge/calibration-summary.json`):
  the share of games reaching own turn 7 (keep the clock if >= ~90%, else raise it), clock stops, Forge ms per
  game, and `shardMinutesPerGame` x CONCURRENCY = the real `MIN_PER_GAME` (planned 0.75; set it in the
  workflow env and `CALIBRATION_MIN_PER_GAME`), plus skipped pods (should be 0 at 5 shards). Done: see below.

### First calibration run and its follow-ups (T-086)

forge-calibrate run 47560912426 (2026-12-05, 30 decks x 40 games, 5 shards; logs on `data` under
`forge/calibration-logs/`): own turn 7 reached in 99.1% of games (the 60 s clock stays), 41 clock stops, 0
skipped pods. Verdict before T-086: inconclusive (mulligan row). After T-086 the same logs give **ok** (29 decks).

- **Cost.** Slowest shard 30.8 min for 240 games = 0.128 shard-min = 0.26 process-min a game (planned 0.75).
  `CALIBRATION_MIN_PER_GAME` and the workflow's `MIN_PER_GAME` are 0.3 (~15% margin); the default is now 120
  games a deck: 3,600 games / 666 a shard = 6 shards of ~77 min, ~1.5 h a run, ~510 runner minutes.
- **Mulligans: same definition, different keep rule (a real model difference, not a bug).** Both sides count
  the free first mulligan (CR 103.5c): Forge logs it as `has mulliganed down to 7 cards` and `extractMetrics`
  counts it; goldfish's `openingHand` counts it in `mulligans` and the report's `keep7` is "no mulligan at all".
  Forge 26.5% vs goldfish 19.0% of games with a mulligan; Forge has more at every depth (1: 19.9% vs 15.4%;
  2+: 6.6% vs 3.6%) and differs a lot by deck (Pantlaza 55%, The Necrobloom 50%, Teval 40%; Hakbal and Breya
  10%; binomial noise at 40 games is ~7 points). Why: Forge 2.0.16's AI keeps with
  `forge.ai.simulation.OpeningHand.keep` (bytecode read with `javap`; the old `ComputerUtil.scoreHand` path is
  not used, as it would keep the do-nothing decks' all-Wastes hands, which the logs show going to five). That
  rule needs a mana land, two lands for 6+ cards unless it has 2 cheap mana sources, and fewer than size-1
  lands; then it scores the hand 0-100 from the odds of drawing the lands its deck archetype wants by a turn
  (hypergeometric), cheap castable plays with colour credit and archetype/commander key cards, takes 15 off a
  5-lands-in-7 hand with 2 or fewer spells (not for ramp/lands decks), and keeps at >= 55 (7 cards), 45 (6),
  30 (5). Goldfish keeps any 2-5 lands. So Forge also sends back 2-landers without early plays and 5-landers
  with few spells, deck by deck. It matters little for what calibration judges: over the 30 archetypes a
  goldfish 2-4 lands rule (+5.7 points of mulligans) moves the commander turn by +0.01 and lands at turn 5 by
  -0.05; a 3-5 lands rule (+28 points) by -0.07 and +0.20. Hence: the mulligan row has the expected direction
  "Forge higher" (Forge's AI keeps by a hand score) and a tolerance of +-10 points (was 5): a gap that size
  moves the judged rows by under 0.1. The first run's +7.5 (CI +3.7..+11.3) is ok. Goldfish's rule is kept.
- **Anti-Venom, Horrifying Healer: harness-excluded.** Commander cast in 3 of 40 games, on own turns 10, 11
  and 19, each right after a creature card reached its graveyard (Sun Titan, Codsworth, Witch Enchanter), with
  5 or more lands (mostly Plains) by own turn 7 in 35 of 40 games. Its card script is fine ({W}{W}{W}{W}{W}, enter trigger
  "if he was cast, return target creature card from your graveyard"). Forge's `AiController.checkETBEffects`
  asks the trigger's AI `doTrigger(mandatory = false)` before casting a creature; with no legal target (the
  trigger would be removed, CR 603.3d) that says no, so the AI holds the commander. Against idle opponents
  nothing dies, so this is Forge's pilot, not our harness or goldfish. `HARNESS_EXCLUSIONS`
  (`packages/forge-runner/src/calibrate/exclude.ts`) lists it: the deck is still played and its own rows shown
  as "harness-excluded: <reason>", but `calibrate.mjs` leaves it out of the pooled verdict. Recheck after a
  Forge upgrade. (Sythis, Arabella, Hearthhull and Y'shtola had per-deck commander-turn misses at 40 games;
  not yet examined, the pooled commander row is ok.)

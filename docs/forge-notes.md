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
  Public repo: Actions minutes are free; a private repo's 2,000 min/month cap would not allow this nightly.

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

## Calibration pods (T-075 requirements for T-074 `calibrate: true`)

`scripts/gate/calibrate.mjs` compares Forge games with goldfish. For it to find the games:

- One pod = one gauntlet deck + three do-nothing decks. The gauntlet deck's `.dck` `Name=` equals its gauntlet name or id. The do-nothing decks' `Name=` starts with `Do nothing` (`DO_NOTHING_PREFIX`, exported from `packages/forge-runner/src/calibrate/collect.ts`: `Do nothing 1/2/3`), unique in the pod and never equal to a gauntlet id or name. Otherwise the pod is skipped with a warning.
- Run `sim` WITHOUT `-q` (the full log is needed). Keep every calibration game's raw stdout (`keepLogs: "all"`) as `*.txt` or `*.log` (`.gz` allowed) in a results directory of its own (searched recursively). Never keep a crashed attempt next to its retry (complete games would count twice). Games without a `Game Result:` line are skipped.
- Clock `-c 300`, a different `-s` seed per game. Clock stops are excluded from the win-turn row and from the commander rows.
- Report step inputs: `archetypes.json` as `--decks`; `cards.json.gz`, `roles.json`, `combos.json.gz` from `data` (or `--cards/--roles/--combos`). Run: `node --experimental-transform-types --no-warnings scripts/gate/calibrate.mjs --results <dir> --decks archetypes.json [--out report.md]` (exit 0 even on misses).
- Volume: ~40 games per deck resolves commander turn (+-0.75) and lands at turn 5 (+-0.6); the mulligan rate is judged on the pooled row (~250 games in total). A row is a "miss" only when its 95% delta interval lies wholly outside the tolerance, otherwise "inconclusive".
- Known bias: Forge's log shows land drops only (`Land:`), so ramp decks read low on lands versus goldfish. Only the first partner commander is compared.
- Do-nothing deck: basic lands plus a commander that never acts; confirm in the first real run that it never casts, attacks or blocks in a way that changes the calibration deck's damage.

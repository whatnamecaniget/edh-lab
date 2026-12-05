# @edh-lab/forge-runner

Deck → Forge `.dck`, run Forge headless, parse its output. Forge runs in GitHub Actions; locally the code is
tested against captured fixtures (`fixtures/`). Never commit Forge itself (jars, `res/`, card scripts).
Findings about Forge's command line and output: `docs/forge-notes.md`.

## Modules

- `src/dck.ts`: `writeDck(deck)` writes Forge's Commander `.dck` (`[metadata]`, `[Commander]`, `[Main]`,
  `[Sideboard]` for a companion; `qty Name` or `qty Name|SET`). `forgeName(card)` maps our card name to
  Forge's (front face for DFC/adventure/flip/meld, `A // B` for split cards).
- `src/forge.ts`: `simArgs(opts)` builds the `java … sim …` arguments, `findForgeJar(files)` finds the desktop
  jar, `PROFILE_PROPERTIES` keeps Forge's user data inside its install dir.
- `src/unknown.ts`: `unknownToForge(stderr)` lists card names Forge did not recognise.
- `src/parse/`: `parseSimOutput(stdout + stderr)` → `{ games: GameResult[], unknownCards, warnings }` (winner,
  turns, end reason, loss texts; timeouts never count as wins), `splitGames(text)` → one text per game,
  `parseGameLog(gameText, { commanders })` → `GameEvent[]` (land, cast, commanderCast, resolve, attack, damage,
  lifeChange, death, mulligan, other), `commandersFromDck(dck)`, `activeSeatByTurn(events)`. Seats are 0-based.
  Golden outputs: `test/parse/golden/` (`UPDATE_GOLDEN=1` regenerates them; review the diff against the raw logs).

## Scripts (repo root)

```sh
node scripts/forge/install.mjs <dir>                     # pinned Forge (forge-version.json) into <dir>
node scripts/forge/run-game.mjs --decks a.dck b.dck c.dck d.dck --out game.txt --forge <dir> [--quiet] [--seed n]
node --experimental-transform-types --no-warnings scripts/forge/make-fixture-decks.mjs   # fixture decks from origin/data
```

`run-game.mjs` uses `$FORGE_DIR` (else `.forge`, git-ignored) when `--forge` is not given.

## Commands

```sh
pnpm --filter @edh-lab/forge-runner test
pnpm --filter @edh-lab/forge-runner typecheck
pnpm --filter @edh-lab/forge-runner parse <stdout file> [stderr file]   # JSON summary; paths from your cwd
```

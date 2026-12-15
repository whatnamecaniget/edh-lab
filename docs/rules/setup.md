# Game setup and mulligans (T-164)

Module: `packages/core/src/rules/setup/`. Pure TypeScript, JSON-serialisable state, deterministic from a seed.

## Enforced

- CR 103.1: starting player chosen or picked at random from the seed; turn order is the seating order rotated to start there.
- CR 103.3, 103.5: libraries shuffled, seven cards drawn (CR 103.4 is the starting life total). Each shuffle is its own seeded stream (`deriveSeed(seed, 0x1000 + seat * 0x100 + n)`), so replays match exactly.
- CR 903.6: commanders (one or two) start in the command zone, not the library. Partner, Partner with, Friends forever, Choose a Background and Doctor's companion pairs are recorded as `pairing` and per-card `role`. A companion stays outside the game (CR 702.139a).
- CR 903.7: starting life 40.
- CR 903.3 / 903.5: a deck is validated with `validateCommanderDeck` before it joins (no duplicate logic). `skipDeckValidation` exists for tests.
- CR 103.5: London mulligan. Decisions in turn order from the starting player; when the round's decisions are in, all mulligans happen together (hand into library, shuffle, draw seven), then a new round opens for those players. A keeping player bottoms `mulligans - free` cards (listed order, last = very bottom). CR 103.5c: the first mulligan is free in multiplayer, not in two-player. A player can mulligan until seven paid mulligans leave nothing to keep: 7 mulligans in a two-player game, 8 in multiplayer (the free one first). The bottom count is capped at the cards in hand, so a tiny library cannot deadlock a keep.
- CR 103.6: pregame actions as data (`PregameHook`), detected from oracle text: begin on battlefield (Leylines, Gemstone Caverns with its not-starting-player condition, luck counter and one exiled card), reveal from opening hand (Chancellors). Taken in turn order after mulligans.
- CR 104.3a / 800.4a: `concede` and `leave` remove a player from every queue and clear their cards; the last player standing is `winner` and the phase becomes `ended`.
- CR 800.4a: a leaving player is also removed from `turnOrder`; if it was the starting player, the next active seat becomes `startingSeat` (pregame checks such as Gemstone Caverns use the new one).
- Guest payloads: `applySetupAction` validates shapes (`parseSetupAction`), never throws, and refuses garbage, duplicate or foreign card ids. `restartSetup` returns `{ok, state}` or `{ok:false, error}` and range-checks `startingSeat`.
- `restartSetup`: same pod and decks, new seed, game number + 1, everyone seated again.

## Deliberately manual

- Serum Powder style "any time you could mulligan" cards are detected (`mulliganAlternatives`) but resolved by the table.
- Other opening-hand text is kind `manual`: it is offered as an option and recorded, nothing moves.
- Chancellor reveals are recorded in `player.revealed`; the first-spell trigger belongs to the game engine.
- Companion cost (3 generic to put it in hand, CR 702.139a) belongs to the game engine.

## API

`createSetup(seats, {seed, startingSeat?, skipDeckValidation?})` returns `{ok, state}` or `{ok: false, errors, deckIssues}`.
`applySetupAction(state, action)` with actions `mulligan`, `keep` (with `bottom` ids), `pregame` (`play` list, empty passes), `concede`, `leave`; returns a new state or an error string, never mutates.
`setupActor`, `setupBottomCount`, `setupMaxMulligans`, `setupActiveSeats`, `pregameOptions`, `mulliganAlternatives`, `detectPregameHook`, `replaySetup(state, actions)`, `restartSetup`, `validateSetupDeck`, `setupShuffle`.
Phases: `mulligan` -> `pregame` -> `ready`; `ended` when one player remains. The `ready` state is the engine's opening position (zones, life, command zone, `turnOrder`, `startingPlayerSkipsFirstDraw`).

## Known gaps

- Sub-rule numbers 103.5c, 103.8a and 903.7 are cited from memory of the current CR; check them against the latest text.
- Hands and libraries are all in one shared state: hiding hidden information from other players is the relay layer's job.
- Cards drawn from a library smaller than seven (not possible with a legal deck) are not specially handled.
- Hook detection relies on oracle text patterns; a new wording will fall back to `manual` or be missed.
- Setup events do not include a timestamp; the engine owns the global log.

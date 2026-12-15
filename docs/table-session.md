# Table session with the rules engine and bots (T-175)

Code: `apps/web/src/lib/table/engine/` (adapter, deck check, tests) on top of the T-143 session in
`apps/web/src/lib/table/session/`. Non-visual: the table screen builds on `HostSession` / `GuestSession`.
Rules: `docs/rules/engine.md` (T-171), bots: `docs/rules/bots.md` (T-174), table: `docs/rules/table.md`.

## Pieces

| Piece                                 | Job                                                                                                 |
| ------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `engineGame` (`engine-game.ts`)       | the engine as a session `GameKind` (`engine/1`, version 1): apply, views, prompts, undo vote, bots  |
| `engineDeckChecker` (`deck.ts`)       | lobby deck check (pod page `evaluate`) whose payload is real card data (`EngineDeck`)               |
| `GameHost` optional parts (`game.ts`) | `waitingOn`, `vote`/`voteIntent`, `botDelay`/`botMove`; `GameKind.ruleModes`, `botLevels`           |
| host (`host.ts`)                      | rule mode in the lobby, bot seats, bot driving, away players and stand-in bots, the game's own vote |

The T-141 table (`tableGame`) has none of the optional parts and plays exactly as before.

## The adapter

- **apply** = `engine.submit(state, intent, seat)`. The seat is the one whose token the connection proved; an
  intent that names an actor, a seat or `allowed` is refused by the engine's parser (`bad-intent`). A refusal
  goes back as the engine's code; in assist mode a confirmable one is `code:confirm` (send it again with
  `confirm: true`). `consent` is always false: the engine has rule modes instead of the table's `allowed`.
- **host flag**: `apply(..., { host: true })` sets `SubmitOptions.host`, so `abstainUndo` goes through. The host
  session passes it only for its own abstentions, never for a guest's message (test: a guest's `abstainUndo` is
  `not-yours`, whatever the message says).
- **viewFor** = `engine.viewForSeat(state, seat)` with the log **paged**: the events since the start of the
  previous page of 30 (30 to 60 lines) instead of the last 60. A sliding window rewrites every line on every
  event; pages append, and cut the head once a page. Same 500-move game: 3.9 MB → 0.44 MB from the host.
  Diffs are the session's `jsonDiff`, which is `engineDiff` (both are T-141 `viewDiff`).
- **prompt** = `{ decisions }`: the engine's open decisions for that seat, sent to that seat only.
  **answer** takes `{ decision, answer }`, or the bare answer when the seat has one decision.
- **outcome**: eliminated = seats that left (loss or concession, CR 104.3 / 800.4a), over = engine phase `ended`,
  winners = the engine's winner (none for a draw).
- **serialise / restore**: the plain engine state (card data included, so it is self-contained).
- **describe**: the actor's own event text from the engine (public by the engine's guarantee).

## Rule mode

The host picks it in the lobby: `setRules({ ruleMode: "strict" | "assist" | "off" })` (default strict). Guests see
it in `room.ruleMode`. It is fixed at the start. Bots need the rules: a start with bots in `off` mode is
`bots-need-rules`.

## Bots

- **Lobby**: `addBot(level, deckOffer)` fills the next seat (up to 4) with a bot at `random`, `basic` or
  `threat-aware`, playing that deck (checked like a player's). Bot seats are always ready, show
  `seat.bot = level` (`null` for people, always present) and presence `connected`, and can be removed with `kick` before the start. Their seat
  tokens seat nobody (`bad-token`), and a person's name that looks like a bot's ("Bot 3 (basic)") becomes
  "Player N".
- **Driving**: after every change (any commit, the start, a rejoin, a host restore, a rules change) the host
  looks at `waitingOn()` for the first seat a bot plays, asks `botDelay` (the engine's `botThinkDelayHint`
  for the move it would make) and schedules one move after that delay. A move is `botMove`: one intent from the
  bot's ranked list, falling down the list on a refusal (then pass, then concede), with `runBotTurn`'s guard
  (the same non-progressing intent at most three times in one stretch; past 200 moves only safe choices). It
  goes through the same commit as a person's move: views, prompts, log, outcome, save. A person's move in the
  meantime cancels the timer and the next bot thinks again from the new state.
- **Never for a person**: the host drives only seats with a bot level, or a stand-in (below). Seat 0 never.
- **Scheduler**: `HostOptions.schedule(fn, ms) → cancel` (default `setTimeout`); tests run timers by hand.
- **Log**: `Bot 3 (basic) casts Rampant Growth`. A bot's reasons often come from its hidden hand ("Keeps 2
  lands"), so only allow-listed notes reach the log (`publicNote`): manual windows a bot carries out and clicks
  done (`Resolving Brainstorm by hand (1/2)`, `… clicked done and left it`) and combat declarations. The leak
  test also fails on any bot reasoning text (land counts, "biggest spell it can", …) reaching a guest.
- **Timing**: a bot's pending timer stands while it is still the seat the game waits on; only a change of whom
  the game waits on restarts it (a guest toggling auto-pass can't hold bots up). Answering another player's spell
  takes a flat `REACT_MS` (900 ms) plus up to 300 ms jitter, so a quick pass doesn't reveal an empty hand.
  Views are not built for bot seats.
- **Stuck**: a bot that can't move is retried every 5 s, three times, then the host logs it and waits for a change.
- **Reload**: bot seats are saved with their level; `start` after a restore re-drives them (the RNG per seat is
  re-seeded from the game's seed, seat and position).

## Votes

- **Undo** is the engine's own vote. `requestUndo` (from `requestUndo()` or an intent) opens the engine's request;
  the host mirrors it as the session's request (`kind: "undo"`, votes = the engine's approvals; while it is open
  the engine holds every other move). `vote` sends `answerUndo`; the asker's `cancelRequest` sends `cancelUndo`;
  the host's `decide(approve)` answers yes for every voter left, `decide(refuse)`/host cancel abstains for one
  (`abstainUndo` with `host: true`), which declines it.
- **Bots** are voters in the engine's vote and agree by themselves (the bot's rule), so they never hold it up. A
  person who is disconnected when the vote opens, or who drops out during it, can't block it: the host abstains
  for them and the request lapses (as `docs/rules/engine.md` says). A stand-in never votes for an away person.
  After a host reload nobody is abstained for at once (guests reconnect); a guest who doesn't come back within
  `awayMs` turns away and the host abstains then.
- The session's own requests (the table's consent to touch someone's things) count only connected people;
  bots agree, so a request with only bots to ask goes through at once.

## Away players

A person disconnected during a game shows `disconnected`; after `limits.awayMs` (default 60 s) the host marks the
seat `away` (log: "… is away"); `markAway(seat)` does it at once. With the host's stand-in policy
`setRules({ standIn: level })` (off by default: `null`) a bot at that level plays an away seat so the game
doesn't stall. Rejoining with the seat token returns the seat: the timer is cancelled, the stand-in stops, one
full view is sent.

## Tests (FakeTransport, real 100-card decks from core's engine fixtures)

- `engine-game.test.ts`: actor only from the seat, host-only abstention, undo vote mirror, prompts only to the
  deciding seat (CR 117.2), assist confirm (CR 305.2), outcome, save/restore/rollback, log paging, bot delay.
- `session.test.ts`:
  - 1 person + 3 bots (basic, threat-aware, random) play a whole game to its end through the real host (turn
    cap 150; seeded: 67 turns); bots move only for their seats, after their thinking time; manual windows are
    clicked through with notes in the log.
  - 2 people + 2 bots: host reload mid-game (bots driven again, guest rejoins by itself), guest reload with its
    token (one full view), views equal the host's at the end; every message the guest receives is checked for
    names of cards in other seats' hands and libraries it had no public way to know (CR 400.2). The check fails
    on a deliberately leaky view or log line.
  - hostile guest: forged actor/seat/`allowed`/`host`, abstention, another's life by hand, passing for a bot,
    300 garbage intents and answers (state unchanged), a bot's token.
  - undo: bots agree, the guest's yes undoes; a voter who disconnects → abstention; withdraw; host override.
  - away: timeout, stall without stand-in, stand-in plays, rejoin returns the seat.
  - lobby: rule mode, bot levels, `bots-need-rules`.
  - relay budget: 500 moves, 4 seats incl. 2 bots: **0.44 MB** from the host (cap 5 MB), one full view, nothing
    to bots, no message over 32 kB.

## Known gaps

- Bots in `off` mode: not allowed (the engine waits on nobody there).
- The table's `trusted` / `allowed` mean nothing to the engine (assist mode is its override).
- A bot that can't move at all (every intent refused, concede included) stops with a log line until the next
  change; never seen in tests.

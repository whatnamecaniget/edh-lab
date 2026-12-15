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

## Effect runtime and decision screens (T-184)

- **The table plays with the effect runtime** (`RUNTIME = engine.effectsRuntime`, `engine-game.ts`): `submit`,
  `viewForSeat` and the bots' `botRank` all take it. Before T-184 the adapter passed none, so every spell and
  ability resolved in a manual window and no `effect` decision ever reached a screen. What the interpreter can't
  read still opens a manual window; the rest asks the seat for its choices.
- **Screens** (`apps/web/src/lib/table/ui/`): `DecisionDialog` keeps the small dialog for the older kinds (legend,
  commander zone, discard, trigger order and targets, combat damage) and hands every `effect` decision to
  `EffectScreen`, which picks by `prompt.type`. Each screen is a modal sheet (`DecisionFrame`: the asking card's art,
  its name, the rule number, a scrolling body, a footer in thumb reach) and quotes the card's own words (`~` becomes
  its name, symbols are drawn by `RulesText`):

  | Prompt type                                                                                  | Screen       | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
  | -------------------------------------------------------------------------------------------- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | `scry`, `surveil` (701.22a, 701.25a)                                                         | `LookTop`    | the real cards, in draw order; earlier / later / to the bottom (graveyard) buttons, so touch and keyboard work; announces moves; focus follows the card                                                                                                                                                                                                                                                                                                                                                                                                   |
  | `search` (701.23), `dig`, `choose`                                                           | `CardPick`   | list with art, mana cost, type and text; identical cards grouped (×12); count of matches; filter by words and card type; up to `max`; **Find nothing** only when the prompt's `min` is 0: a search for a stated quality (CR 701.23b), not for "a card" or a number of cards, which must find that many (701.23d; core sets `min` from the parsed filter and the text, "up to" always leaves it open); a dig lists the cards in library order and says where the rest go (`prompt.rest`); a preview of the card under the pointer or focus on wide screens |
  | `optional` (608.2d), `unless` (118.12a), `pay` (118.12), `confirm`, `commanderZone` (903.9b) | `MayChoice`  | the quoted text with the "may" sentence marked, the cost, big Yes / No (Pay is disabled when `payable` is false)                                                                                                                                                                                                                                                                                                                                                                                                                                          |
  | `modes` (700.2a)                                                                             | `ModeChoice` | every mode's text; one mode replaces, several tick up to the maximum                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
  | `mana` (106.1)                                                                               | `ManaChoice` | one tap per mana symbol                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |

  The library cards of a search or scry come from the engine's own look (`library.seen`), which only the deciding
  seat gets (CR 401.2); the screen says so. Closing a screen ("See the table") leaves the decision open; the
  action bar's **Decide** button brings it back. A screen is keyed by the decision id and answers with that id, so the
  next question (Solemn Simulacrum's "you may" then its search) opens by itself.
- **Pure parts** (`decisions.ts`, tested in `decisions.test.ts`): piles and reordering, grouping, filtering and counting,
  pick limits, mode toggling, the answer shapes (`{ effect: { top | chosen | modes | mana | yes } }`).
  `engine/rig.ts` sets up a real game at a decision (cards in hand and on the battlefield, the top of the library, a
  spell cast and resolved to its first question) for unit tests (`rig.test.ts`) and for e2e.
- **e2e** (`e2e/table-decisions.spec.ts`): a real lobby game with one bot, then the host's IndexedDB save is replaced
  by the same game rigged to the decision (`rig.ts`), the tab reloads and the host restores it; every answer goes through
  the screen and the engine and is read back from the save. Screens: scry (reorder by keyboard, bottom), surveil,
  you-may then search and find nothing (701.23b), the whole-library search that must find a card (701.23d: filter, count, type chip, take), look at the top three and take one (dig), unless-you-pay (starts on the safe answer; Escape returns the focus to Decide; the unpayable case), choose mana, modes. The dig, unless and mana scenes use Opt with other words (\`setText\`), because the fixtures have no such card; no fixture card gives a "pay" or "confirm" prompt, which share the unless screen's code. Each is
  checked with axe in both themes and photographed at 390, 768 and 1440 px.

## Refusals with their rule number (T-184)

A refusal carries the engine's own **rule number and sentence** all the way to the screen: `EngineError.cr` and
`.message` go through `GameResult` (`engine-game.ts` `refused`), `Outcome`, the guest's `Ack` (`cr` is checked
against `ddd.ddd[a-z]`, `message` is cut at 200 characters; both go to the sender only) and the client's `Outcome`. `BoardCtx.send`
puts them in `ctx.refusal` (and in `ctx.confirm` for assist mode's "The rules say no"), and `Refusal.svelte` draws
them in the action bar, the decision screens and that dialog. The engine uses one code for several rules (attack:
506.2, 508.1a, 508.1c, 508.1d, 701.15b goad, 702.3b; block: 509.1a-c, 702.111b menace; cost: 118.9, 601.2h, 602.5a,
903.3d; timing: 117.1a, 602.5d, 606.3, 702.61a), so the number must be the engine's, not a guess from the code.

`ui/refusals.ts` is only the **fallback** for a refusal that arrives without a number: the codes that stand for one
rule (`mode` 700.2a, `damage` 510.1c, with a one-sentence explanation). A code that stands for many carries no number
of its own, and `decision` shows the open decision's `cr` (the hand-size discard is CR 514.1 / 402.2; scry 701.22a;
search 701.23a; modes 700.2a; "you may" 608.2d). Session codes (`timeout`, `not-sent`, `full`, …) have no rule.

A refusal belongs to the state it was refused in: `ctx.refusal` clears when the log moves on and when a new
decision opens.

Core refusals that still carry **no** `cr` (rarer ones; the common ones — priority 117.x, timing, land drops, targets,
mana and costs, attackers, blockers — all do, tested in `packages/core/test/engine/refusals-cr.test.ts`):

| Where                  | Code                           | Message                                                                                                                  |
| ---------------------- | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `core.ts`, `submit.ts` | `no-card`                      | There is no such card (CR 400.7: ids change on every zone change).                                                       |
| `submit.ts`            | `not-seated`, `bad-intent`     | You are not seated / malformed intent / that intent isn't available now.                                                 |
| `submit.ts`            | `not-now`, `undo`, `not-yours` | the undo vote's refusals (nobody asked, only the asker can cancel, no vote to cast, already agreed).                     |
| `submit.ts`            | `manual-only`, `table`         | Rules are off at this table / table actions are for manual windows.                                                      |
| `submit.ts`            | `decision`, `not-yours`        | No such decision / not yours / finish the manual window / answer with { effect } / can't be made now.                    |
| `prompts.ts`           | `decision`                     | Choose only from the offered cards / choose N / answer yes or no (could cite 701.23a, 608.2d, 701.22a, 701.25a, 118.12). |

## Known gaps (decision screens)

- The engine takes no order for the cards a scry puts on the bottom (CR 701.22a says "in any order"); they go in the
  order they were looked at, and the screen says so. Same for a "look at the top N" (`dig`): the rest return as the
  card says, in the order seen.
- `Black Market Connections`-style modes ("Sell Contraband — …") are chosen on the screen, but the chosen mode then
  resolves in a manual window (the interpreter doesn't read the ability-word prefix).
- The refusal e2e is not driven through a browser (the UI offers only legal moves); `board.test.ts` covers the display.

## Known gaps

- Bots in `off` mode: not allowed (the engine waits on nobody there).
- The table's `trusted` / `allowed` mean nothing to the engine (assist mode is its override).
- A bot that can't move at all (every intent refused, concede included) stops with a log line until the next
  change; never seen in tests.

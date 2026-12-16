# Rules engine (T-171)

Code: `packages/core/src/engine/` · tests: `packages/core/test/engine/` · exported as `engine` from `@edh-lab/core`.

The authoritative game behind the shared pod table: deterministic, plain JSON, enforcing the rules modules
(T-160 combat, T-161 turn, T-162 mana, T-163 SBA, T-164 setup, T-165 targeting) over the T-141 table, and
opening a **manual-resolution window** wherever card text isn't automated. Pure TypeScript: no DOM, network,
`Date` or `Math.random`.

## Architecture

| File         | Job                                                                                                |
| ------------ | -------------------------------------------------------------------------------------------------- |
| `types.ts`   | `GameState`, `Intent`, `Decision`, `GameEvent`, views, error codes                                 |
| `game.ts`    | `createGame`, setup phase (rules.setup), table rebuilt from setup, start of turn 1                 |
| `submit.ts`  | `submit`: shape check → actor check → rule mode → action → `settle` → undo record; decisions; undo |
| `flow.ts`    | the loop: turn events (untap, draw, combat damage, cleanup), SBAs, triggers, resolution, auto-pass |
| `actions.ts` | lands, casting, activated/mana/loyalty abilities, payment, castability hints                       |
| `combat.ts`  | attackers, blockers, damage division, damage written to the table                                  |
| `sba.ts`     | SBA view from the table, performing results, legend/commander choices, losses                      |
| `targets.ts` | targeting view, legal choices, announce-time and resolution-time checks                            |
| `runtime.ts` | `AbilityRuntime` interface, default runtime, default ability reading                               |
| `core.ts`    | context, log, table actions as the engine, records, leaving the game                               |
| `view.ts`    | `viewForSeat`, `legalIntents`, `pendingActors`, `engineDiff`                                       |

**GameState** (plain JSON, host only): `table` (T-141 `TableState`: every card and zone, seed, T-141 undo
entries), `turn` (T-161 `TurnState`: steps, priority, passes, stack objects, waiting triggers), `setup`
(T-164 state until turn 1), `stack` (per stack object: card, controller, targets per spec, modes, X, kicks,
payment record, from-zone, commander cast, how it resolves), `decisions` (queue: who must decide what),
`combat` (attacks, blocks, first-strike dealers, pending division), `permanents` (engine facts the table
can't hold: controller-since tick for summoning sickness, face up, marked damage, deathtouch, and T-193
`animations`: effects that made it a creature, see engine-effects.md), `pools`
(floating mana, rules.mana pools), `autoPass`, `left` (who left and why, with CR), `result`, `log`
(`GameEvent`: public text + CR number, last 300), `history`/`undoRequest`, `cards` (card data by oracle id,
so the state is self-contained), `ruleMode`. Per-turn counters (lands played, spells cast, activations) live
in `turn.turn`.

The engine changes cards only through T-141 `apply` (as the engine, `allowed`), so ids follow CR 400.7, hidden
libraries keep their seeded id blocks, and every step is undoable through T-141 undo. Every random choice is a
seeded stream: setup shuffles (rules.setup), table shuffles and library ids (T-141, seed stream `0x7ab1e`).

## API

```ts
createGame(seats: { name, commanders: {card, printingId?}[], cards: {card, printingId?, qty?}[] }[],
           { seed, ruleMode?: "strict" | "assist" | "off", startingSeat?, skipDeckValidation? })
  → { ok: true, state } | { ok: false, errors }
submit(state, intent, actor, { runtime? }) → { ok: true, state, events } | { ok: false, error: { code, message, cr?, confirmable? } }
viewForSeat(state, seat) → GameView            // hidden-info safe; includes legalIntents for that seat
legalIntents(state, seat) → LegalIntents       // what the UI can offer now, with reasons
pendingActors(state) → seats the game waits on
engineDiff(prevView, nextView) / applyEngineDiff(view, patch)   // T-141 viewDiff over the engine view
parseIntent(raw) → Intent | reason
```

`submit` never throws (an internal failure is `code: "internal"`; the fuzz suites fail on it) and never
mutates its input. The actor is the authenticated seat from the connection, never a field of the intent.
`card` is a real `CompactCard` (oracle id = identity); `printingId` (Scryfall id) is carried on the table
face for images.

## Intents

A closed JSON union; unknown types and unknown fields are refused (`bad-intent`), numbers are bounded, lists
capped. Every intent may carry `confirm: true` (assist mode).

| Intent                                                                                                                 | When / what                                                                                                                                                                                                                               |
| ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `keepHand {bottom?}`, `mulligan`, `pregameAction {play}`                                                               | setup (CR 103.5 London mulligan, first free in multiplayer; 103.6 Leylines, Chancellors)                                                                                                                                                  |
| `playLand {card, face?}`                                                                                               | CR 305.1/305.2/505.6b via turn; ETB tapped from text; MDFC land faces                                                                                                                                                                     |
| `castSpell {card, from?, face?, targets?, modes?, x?, kicked?, payment?, alternativeCost?, exile?, delve?, faceDown?}` | hand or command zone; timing, targets, modes, cost; `alternativeCost` pays the card's alternative cost (T-182b, `CastHint.alternatives`; `exile`: the hand cards it exiles), `delve`: the graveyard cards delve exiles                    |
| `activateAbility {card, ability, targets?, x?, payment?, mana?}`                                                       | mana (no stack, CR 605.3b), loyalty (606), activated (602), unreadable → manual window                                                                                                                                                    |
| `passPriority`                                                                                                         | CR 117.3d                                                                                                                                                                                                                                 |
| `declareAttackers {attackers: {card, target: {player}                                                                  | {planeswalker}}[]}`                                                                                                                                                                                                                       | CR 508.1 via rules.combat `validateAttackers` |
| `declareBlockers {blockers: {card, attackers}[]}`                                                                      | CR 509.1, each defending player in APNAP order                                                                                                                                                                                            |
| `assignCombatDamage {assignments}`                                                                                     | only when a division is needed (CR 510.1c), checked by `validateDamageAssignment`                                                                                                                                                         |
| `answerDecision {decision, answer}`                                                                                    | see Decisions                                                                                                                                                                                                                             |
| `manual {action: TableAction}`                                                                                         | raw T-141 action, only by the owner of an open manual window (or anyone in `off` mode)                                                                                                                                                    |
| `requestManual {reason?}`                                                                                              | the "resolve manually" button: a manual window for the priority holder, logged override; it reaches only the requester's own cards, life, counters, tokens and library (strict; assist: others need `confirm`)                            |
| `animate {card, power, toughness, haste?, counters?, until?, returns?}`                                                | T-193: "make it a creature" in a manual window (or `off` mode, own permanents): base P/T, haste, +1/+1 counters, until it leaves or end of turn, Earthbend's return; logged override (request windows: own permanents, assist: `confirm`) |
| `concede`                                                                                                              | any time (CR 104.3a)                                                                                                                                                                                                                      |
| `requestUndo`, `answerUndo {accept}`, `cancelUndo`, `abstainUndo {seat}`                                               | all players still in the game must agree; the requester can cancel; the host records an abstention for a seat that can't answer (declines it)                                                                                             |
| `setAutoPass {on, stops?}`                                                                                             | per player; default on, with stop points (see Auto-pass)                                                                                                                                                                                  |
| `holdPriority`                                                                                                         | stop at this seat's next priority whatever the settings (to reach flashback, cycling, `requestManual`)                                                                                                                                    |

Targets are `{player: seat} | {card: id} | {stack: "s12"}`, grouped by the targeting parser's spec id
(`t0`, `t1`, `t0@p2` for "for each opponent"). `payment.sources` restricts auto-pay to those permanents.

## Decisions

First come, first decided; while any is open nobody gets priority (they are part of an action or a
turn-based action, CR 117.2). Only the deciding seat sees the full decision (manual windows, legend and
commander choices are public).

| Kind             | Answer                               | Rule                                                                                                                                                  |
| ---------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `manual`         | `{done: true}`                       | resolve / pay a cost / an entering choice / a requested action by hand                                                                                |
| `legend`         | `{keep: id}`                         | CR 704.5j                                                                                                                                             |
| `commanderZone`  | `{move: boolean}`                    | CR 903.9a / 704.6d (commander in graveyard or exile since the last check)                                                                             |
| `discard`        | `{cards: ids}`                       | CR 514.1                                                                                                                                              |
| `orderTriggers`  | `{order: triggerIds}` (bottom first) | CR 603.3b                                                                                                                                             |
| `triggerTargets` | `{targets}`                          | CR 603.3d (no legal target: the trigger is removed); with `copy`: new targets for a copy of a spell, 707.10c (`current` may be kept, even if illegal) |
| `combatDamage`   | `{auto: true}` or `{assignments}`    | CR 510.1c: blocked by two or more, or trample and blocked; suggestion included                                                                        |

A manual window shows the card text, the chosen targets and the log; inside it the owner sends T-141
actions with `allowed` (move, tap, counters, tokens, life, draw, look, shuffle, …; never `passTurn`, `undo`,
`mulligan`). Damage to a creature by hand: add `damage` counters (`deathtouch` for deathtouch damage); the
engine turns them into marked damage. When the owner is done, a spell still on the stack goes to the
graveyard (CR 608.2n) and priority goes on.

## Rule modes

- **strict** (default): an illegal intent is refused with a message and the CR number.
- **assist**: rules failures (timing, land drop, cost, targets, modes, attack/block validity, alternative
  costs) come back with `confirmable: true`; sent again with `confirm: true` they go through (the engine pushes
  without the timing check, skips the land count, opens a manual cost window, keeps illegal targets) and the log
  marks an `override`. Structural problems (not your seat, a hidden card, no priority, malformed) are always
  refused.
- **off**: the plain T-141 table: only `manual` (with T-141's own ownership checks), concede, undo, auto-pass.

## Auto-pass

On by default. A seat holding priority is passed for automatically unless the game is at one of its stop
points **and** it has something to do there (a land, a castable spell, an activatable ability; with
`manualOptions`, also an ability the engine can't read). Stop points (`AutoPassStops`, `DEFAULT_STOPS`):
`ownMain` (on), `stack` (something on the stack, on), `opponentEndStep` (on), `attackers` (declare attackers
step of a combat with attackers, on), `manualOptions` (on), `always` (every priority, off). A Bolt in hand
stops its holder at a handful of points per round instead of every step (`review.test.ts` counts them).
`setAutoPass { on, stops }` changes them per seat; `holdPriority` stops once at the seat's next priority;
`on: false` stops at every priority. Declaring no attackers or blockers is also automatic when the seat
has no creature that could.

## Undo

`requestUndo` takes back the latest engine step once every player still in the game agrees (T-141 undo for
the table, a snapshot for the rest). While a request is open every other intent except `answerUndo`,
`cancelUndo` (the requester only), `abstainUndo`, `concede`, `setAutoPass` and `holdPriority` is refused with
a message saying so: the table waits for the vote. A seat that disconnects or is skipped can't block it: the
host's session submits `abstainUndo { seat }` with `SubmitOptions.host = true` (never set for a relayed
message; the session layer decides who the host is), which declines and closes the request. A step where a
player left the game (concession or loss) can't be undone.

## Enforced vs manual

Enforced (default runtime):

- Setup: deck check (903.5), seeded shuffles, London mulligans, opening-hand actions, first draw (103.8a/c).
- Turn structure: every step, priority rounds, auto-pass of players with nothing to do, LIFO stack, two-step
  resolution, untap (incl. "doesn't untap" on the card itself), draw, cleanup discard to seven, damage
  removal, mana emptying per step (500.5), extra cleanup after SBAs (514.3a).
- Alternative costs (T-182b, CR 118.9): evoke (702.74a, with its sacrifice trigger), overload (702.96a/b), "rather
  than pay this spell's mana cost" with mana, life and cards exiled from the hand (Force of Will), free with a
  commander (903.3d) or a basic land type; convoke (702.51a), improvise (702.126a) and delve (702.66a) in auto-pay,
  which prefers lands to mana creatures. Copies of instants and sorceries (707.10: Twincast, Fork, Dualcaster Mage,
  storm 702.40a) with new targets (707.10c); additional combat and main phases (500.8; `GameState.combats`).
- Casting from hand and command zone: timing (sorcery/instant/flash, split second), modes (700.2), X, kicker,
  targets incl. hexproof, shroud, protection, ward (702.21a: ward triggers a manual counter-unless window),
  commander tax (903.8), auto-pay with commander identity (903.4), Phyrexian/hybrid, additional costs (manual
  window for sacrifice/discard choices), restricted mana.
- Lands: one per turn, main phase, empty stack; ETB tapped from text; "maybe tapped" lands open a manual window.
- Mana abilities: tap/untap/life/sacrifice/counters costs, summoning sickness, colour choice, commander
  identity (Arcane Signet, Command Tower), "could produce" (Exotic Orchard).
- Activated and loyalty abilities: timing, once-per-turn, one loyalty activation per permanent per turn,
  loyalty cost, mana and tap costs; Equip/Fortify attach on resolution.
- Permanents entering: Auras attached to their target, planeswalker loyalty, Saga lore (714.3a/b + chapter
  window), "enters with/As … enters" choices → manual window.
- Combat: attack and block legality, taps (vigilance), first-strike step, damage with deathtouch, trample,
  lifelink, infect/wither, commander damage (903.10a), planeswalker loyalty, division decisions.
- SBAs after every action and resolution (704.5a–z, 704.6c–d): life, poison, empty library, 21 commander
  damage, toughness, lethal damage, deathtouch, planeswalkers, legend rule, Auras/Equipment, +1/-1 counters,
  Sagas; losers leave the game (800.4a: their cards leave, borrowed permanents return, stack objects leave);
  players who lose at the same time leave together: the last player standing wins (104.2a), nobody left is a
  draw (104.4a).
- Commander damage counts any combat damage a commander deals, infect included (903.10a: poison and the
  commander tally, no life loss).
- Face-down casting (assist) keeps the card secret: name, text and cost never reach other seats (708.5).
- Undo: one engine step at a time, all living players agree (see Undo).

Manual (a window opens, the engine shows the text): every spell and ability effect that isn't a permanent
entering, Equip or a mana ability; triggered abilities only through a runtime (the default runtime has none);
copies the engine can't make (permanent spells, "copy it for each …"), cascade; alternative costs the engine can't
pay and face-down casting (assist/manual); casting from other zones
(`requestManual`); abilities of cards outside the battlefield; mana amounts the text counts.

## Effect and trigger runtimes

```ts
interface AbilityRuntime {
  abilitiesOf(card, face): Ability[] | "manual"; // index = what activateAbility names
  resolve(state, object: StackDetail, kit: RuntimeKit): { state; decisions; events };
  triggersFor(state, event: TriggerEvent): TriggerInstance[];
}
```

- `resolve` is called once per resolving object. Returning a `manual` decision with `reason: "resolve"` keeps
  the object resolving until the window is done; otherwise the engine finishes resolution. `kit` offers the
  engine's own steps, all pure: `defaultResolve`, `enterBattlefield`, `equip`, `manualWindow`,
  `table(state, action, actor)` (T-141 as the engine) and `targetLegal` (608.2b). A runtime that throws falls
  back to a manual window.
- `triggersFor` is called on: a permanent entering (land too: landfall), leaving/dying, attacks, blocks, combat
  damage, upkeep/draw/beginning of combat/end step, casting, drawing, life gained or lost, and (T-182a) discards
  (CR 701.9a: cleanup, effects, a hand-to-graveyard move in a manual window), library searches (CR 701.23a: an
  effect's search, or looking at a whole library in a manual window), permanents becoming tapped or untapped
  (CR 701.26; not when entering tapped, CR 603.2e), a permanent tapped for mana (CR 605.1b), counters put on a
  permanent (CR 122.6) and a Class gaining a level (CR 717.2a). Instances are queued (T-161 `queueTriggers`),
  ordered per 603.3b through decisions, stacked APNAP, targets chosen per 603.3d, and checked on resolution.
- A `TriggerInstance` with `manaAbility: true` (a triggered mana ability, CR 605.1b) doesn't go on the stack: it
  resolves through the runtime at once (CR 605.4a); one that needs a choice (a colour) goes on the stack, where its
  prompt adds the mana, and one that would add nothing (a colour chosen by hand isn't recorded) goes on the stack
  to be resolved by hand. Triggers set off while paying for a spell wait until it is cast (CR 601.2i).
- Optional `activationProblem(state, card, ability)`: a restriction only the runtime knows, checked with the
  engine's own (the effects runtime: a Class's "Level N" needs level N-1, CR 717.2a).
- The T-166 interpreter plugs in as `submit(state, intent, seat, { runtime })` (usually wrapping
  `defaultRuntime` and calling `kit.defaultResolve` for what it can't read). `legalIntents` and
  `viewForSeat` take the same runtime. No engine change is needed.

## Host, session and UI

1. Host: `createGame` once; keep the state (IndexedDB).
2. A guest sends an intent; the host calls `submit(state, intent, seatOfSender)`. Only intents from the host's
   own session may carry `{ host: true }` (for `abstainUndo` when a seat drops out of an undo vote).
3. On `ok`: for every seat, `patch = engineDiff(lastView[seat], viewForSeat(next, seat))`, send it; guests
   `applyEngineDiff`. On a refusal: send the error to the sender only (codes never reveal hidden cards).
4. The UI renders `view.legal`: pass, lands, castable cards (with reasons, cost, payment preview, legal
   targets per spec, modes), abilities, attack/block candidates, decisions, manual window, undo.
5. `pendingActors` drives "waiting for …" and turn timers.

## Verification

Tests: scripted scenarios with real cards copied from the data branch (`fixtures/decks.json`: four real
99-card decks — Sigarda, Niv-Mizzet Parun, Meren, Edgar Markov — plus scenario cards), hostile input
(2000 garbage intents, hidden-vs-missing refusals), triggers through a test runtime, a perf test, and the
random-legal-play fuzz harness: a bot picks uniformly among concrete intents built from `legalIntents` for a
seat the game waits on; after every step it checks card conservation per player, no card in two places, JSON
round trip (every step for two seeds, every tenth otherwise), SBA fixpoint, turn/priority consistency,
stack details, no decision for a player who left, hidden hands/libraries absent from every view, no engine
error, and that someone can always act (no deadlock).

**Fuzz run** (`ENGINE_FUZZ=100 ENGINE_FUZZ_TURNS=120`, 100 seeded 4-player games, strict mode, after the
review fixes): every invariant held after every one of ~168 000 steps (JSON check over the whole state, card
data included); no deadlock, no engine error, and no refused intent: the harness fails on any refusal of a
hinted intent (that is how a discard-cost hint bug was found and fixed). All 100 games ended with a winner,
on average after 81 turns (about 20 rounds) and 1 675 steps, with 413 manual windows per game (most spells
resolve by hand until T-166). Eliminations: 250 by life (CR 704.5a), 40 concessions (the bot concedes 1 time in
4 000), 10 by 21 commander damage (CR 704.6c). The bot also asks for manual windows, undo and holdPriority
now and then. The default `pnpm test` run plays 6 games with a 40-turn cap.

**Speed** (`engine.perf.test.ts`, 3 random games of real decks up to turn 40, 2 396 steps, shared dev
machine): `submit` median 0.35 ms, p95 1.7 ms, max 10.8 ms (a pass that auto-passes through several steps);
`legalIntents` median 0.14 ms, p95 0.7 ms, max 6.5 ms (0.30 ms median when the seat has priority and gets
full cast hints with payment previews and target lists); `viewForSeat` median 0.02 ms. Budgets: ~5 ms
submit, ~30 ms legalIntents.

## Known gaps

- Effects: everything beyond the list above is manual until T-166; triggers need a runtime (default: none).
- Continuous effects (anthems, granted keywords, "can't attack" from other cards, cost reducers, flash
  granted by other cards) aren't applied: rules modules see each card's own text only.
- Casting from graveyard/exile/library (flashback, foretell, escape), cycling and other hand abilities,
  morph/disguise, alternative costs other than mana, life and cards exiled from the hand (T-182b): manual or assist
  overrides.
- Commander to hand or library (903.9b replacement) is done by hand in the window; 903.9a is enforced.
- Countering an ability (Stifle) without the effects runtime, extra turns, extra phases worded other than "after this [main] phase, there is an additional combat phase …",
  control-changing durations,
  phasing, day/night, initiative, battles, dungeons: no engine support (table actions only). The monarch lives in
  the effects runtime (CR 726.2: the end-step draw and the steal by combat damage), except 726.4 (the monarch
  leaving the game).
- Combat: attack taxes, "must attack" from other cards, banding, damage redirection; blockers blocking
  several attackers use the automatic division.
- Back faces of transforming permanents use the front face's combat stats; tokens made by hand are read
  from their name ("Goblin 1/1"; Treasure and other predefined mana tokens work).
- Auto-pass stops are per seat and coarse (no "stop when a specific player casts"); unreadable abilities of
  cards outside the battlefield need `holdPriority` + `requestManual`.
- Parsed card facts are memoised per card object (WeakMaps), so they are dropped with the card data.

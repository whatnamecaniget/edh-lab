# Bot players (T-174)

Code: `packages/core/src/engine/bots/` · tests: `packages/core/test/engine/bots/` · exported as `engine.bots` from
`@edh-lab/core`.

Bots fill empty seats of the shared pod table so one to three humans can playtest a four-player game. They play
through the rules engine (T-171) like any seat: pure, deterministic for a seed, and unable to cheat.

## Guarantees

- **Legal only.** A bot picks from the seat's `legalIntents` (lands, cast hints with their legal targets and
  modes, ability hints, attack/block candidates, decisions) and sends them through `submit` like a player.
  If the engine refuses one, the runner falls back to the next intent in the bot's ranked list; the last one is
  always safe (pass, done, no attack, no block).
- **No hidden information.** A bot's input is `sightFor(state, seat)`: `viewForSeat(state, seat)` plus a
  lookup of public oracle data for oracle ids that view shows. It never reads `GameState` itself, so other
  hands, library order and face-down cards are unknown to it (test: another hand's contents change nothing,
  CR 400.2). It searches its own library only inside a manual window that says "search", via the T-141 `look`.
- **Deterministic.** Same state, seat, level and `Rng` (`createRng(seed)`, sfc32) → same intent.
- **Bounded.** `runBotTurn` has a hard step cap and an anti-loop guard (the same non-progressing intent at most
  three times per run); the 'random' level skips abilities whose cost the engine can't charge (sacrifice,
  discard: a free manual cost window would let it loop forever).

## API

```ts
botChoose(state, seat, level, rng, runtime?) → Intent | null    // null: the game isn't waiting on this seat
botRank(state, seat, level, rng, runtime?) → { intents, note }  // best first, plus a plain-English reason
runBotTurn(state, seat, runtime | undefined, level, rng, maxSteps = 200)
  → { state, sent, events, notes, refusals, stop: "done" | "ended" | "cap" | "stuck" }
botThinkDelayHint(intent, level) → ms   // pass 150, land 450, spell 800, attack/block 900; random × 0.5
sightFor(state, seat, runtime?) → BotSight
```

Host loop: whenever `pendingActors(state)` includes a bot seat, wait `botThinkDelayHint(botChoose(...))` ms,
then `runBotTurn(state, seat, runtime, level, rng)` and broadcast diffs as for a human move. `notes` (one per
accepted intent) can go to the table log as the bot's explanation. Keep one `Rng` per bot seat.

## Levels

- **random**: uniform among concrete legal intents (random targets, modes, attack subsets); clicks done in
  manual windows. For fuzzing and as the baseline.
- **basic**: the heuristics below.
- **threat-aware**: basic, plus politics: attacks prefer the archenemy (the opponent with the biggest board) and
  avoid the player who is weakest to the table unless it is lethal.

## Basic heuristics

| Situation                             | Choice                                                                                                                                                                                                                                                                                              |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mulligan (CR 103.5)                   | keep 2–5 lands in seven; after two mulligans keep anything; bottom excess lands or the most expensive spells (keeps ~3 lands in 7)                                                                                                                                                                  |
| Opening-hand actions (103.6)          | uses every free one (Leylines)                                                                                                                                                                                                                                                                      |
| Land (305.1)                          | the land that adds a colour its hand or commander needs; untapped over tapped; MDFC backs last                                                                                                                                                                                                      |
| Main phase                            | highest score castable: mana value × 10, ramp +30 while under six lands, commander +15 (903.8), removal + target score; then planeswalker + abilities, Equip onto its best creature                                                                                                                 |
| Removal                               | only at a real threat (target score ≥ 7: a 3-power creature, a commander, a planeswalker); sweepers only when the opponents' creatures outweigh its own by half again                                                                                                                               |
| Targets                               | harmful text → the biggest opposing threat (a creature the damage kills, else the archenemy player); helpful → its own best permanent or itself; never a harmful effect on its own stuff                                                                                                            |
| X spells                              | X = untapped mana sources − mana value (skipped below 1)                                                                                                                                                                                                                                            |
| Instant speed                         | counterspell an opposing spell of mana value 4+, a sweeper, or one aimed at it; at an opponent's end step: instant removal on a threat, flash creatures                                                                                                                                             |
| Attack (508.1)                        | per opponent: lethal through blockers → everything; otherwise creatures nobody can block or kill, even-or-better trades, and more when the defender is at 10 or less; the commander attacks only if no blocker can kill it; keeps the toughest creature home when the table could swing back lethal |
| Block (509.1)                         | blocks it survives (best: kills the attacker), then even-or-better trades; chumps only to stay alive (life or 21 commander damage, 704.5a/704.6c); commander last                                                                                                                                   |
| Legend rule (704.5j)                  | keeps the one with more counters / threat, untapped                                                                                                                                                                                                                                                 |
| Discard (514.1)                       | lands when it has six or more, else its most expensive spells                                                                                                                                                                                                                                       |
| Commander to graveyard/exile (903.9a) | moves it to the command zone                                                                                                                                                                                                                                                                        |
| Trigger order / targets               | given order; targets as above                                                                                                                                                                                                                                                                       |
| Combat damage division (510.1c)       | the engine's suggestion (`auto`)                                                                                                                                                                                                                                                                    |
| Undo request                          | agrees                                                                                                                                                                                                                                                                                              |

## Manual-resolution windows

With the default runtime most spells resolve by hand. Inside its own "resolve" window the bot carries out, as
T-141 table actions one per call, the effects it can read from the text: draw N (121.1), discard N, put N cards
from hand on top, lose/gain N life, destroy/exile/bounce the chosen targets (701.8), N damage to the chosen
creature (damage counters) or player, +1/+1 counters on a target, counter the targeted spell (701.6a), search
for a basic land/land type/creature/any card to the battlefield (tapped) or hand, then shuffle (701.23,
Cultivate's split included), create N X/Y creature tokens or Treasures. Additional costs in the text are
skipped (paid on casting). Progress is read from the public log (its own "(by hand)" lines since the window
opened), so it needs no memory between calls. Anything else, and every "cost", "enter" and "request" window, is
closed with done; the note says the bot couldn't carry it out. A "check whether this triggers" or "check this
trigger" reminder is never carried out (T-195: the trigger may not have triggered at all; an opponent's Suki made
an Ally from the owner's fetch land that way): done, with a note that the bot can't tell. A trigger doubled by a
static (Katara, the Fearless) resolves automatically; only its "may trigger an additional time" reminder is skipped
(a trigger that only adds mana gets its certain extra copies automated, Lotus Cobra under Traveling Chocobo).

## Evaluation

`ENGINE_BOTS=1 pnpm --filter @edh-lab/core exec vitest run test/engine/bots` (skipped otherwise): 100 seeded
four-player games of the real fixture decks, one basic bot against three random bots; the basic seat rotates
0–3 and the decks rotate every four games; turn cap 200, invariants checked by the default suite.

| Run (2026-12-15)                                    | Result                                                                                                 |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| basic vs 3 × random, 100 games                      | **basic wins 81 / 100 (81 %, baseline 25 %)**; 100 decided, 0 capped; average 72.6 turns (18.2 rounds) |
| threat-aware vs basic, 2 seats each, 40 games       | threat-aware wins 25, basic 15 (62.5 % for the political pair); all 40 decided; average 52.8 turns     |
| Decision time (`botChoose`, view rebuilt each time) | median 0.53 ms, p95 1.39 ms                                                                            |

The default suite plays two short games (basic, threat-aware and random bots, 60-turn cap) with the engine
invariants every few moves, plus scripted scenarios for each heuristic above.

## Known gaps

- The bot sizes creatures from printed power/toughness and counters: anthems, auras, equipment bonuses and
  marked damage aren't in the view, so combat maths can be off.
- No mana planning beyond auto-pay: it may tap a colour it needs later in the turn; X is a rough estimate.
- No combat tricks, no activated abilities other than planeswalkers and Equip, no politics beyond targeting.
- Manual effects beyond the list above (scry, modal text, "each opponent", tokens with abilities, copy) are
  left undone; humans at the table can still use the manual tools.

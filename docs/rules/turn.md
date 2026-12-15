# Rules module: turn structure, priority and the stack (T-161)

`packages/core/src/rules/turn/` is a pure state machine for CR 500–514 (turn structure), 117 (priority),
405 (stack), 608.2b (resolution with illegal targets), 603.3b (simultaneous triggers), 101.4 (APNAP) and
800.4 (leaving a multiplayer game). It holds no card logic: it says **who may act, when, and what happens
next**; an engine layer applies the effects (draws, untaps, damage, a resolving spell's text) from the events
each transition returns.

Rule numbers were checked against the Comprehensive Rules text of 6 November 2026. In that text mana emptying
is **500.5** (older CRs: 500.4), land play in a main phase is **505.6b**, and the active player leaving during
their own turn is **800.4j**.

## State and transitions

- `TurnState` is plain JSON (seats, turn info, priority, passes, stack, waiting triggers, awaited choice,
  extra turns, skips, mana pools). Every transition is `(state, …) => { state, events }` and never mutates.
- Illegal transitions throw `TurnRuleError` (message ends in `(CR x.y)`, `rule` field). The matching
  `can…` queries return a `Verdict` (`{ ok: true }` or `{ ok: false, reason, rule }`) for the UI.
- Randomness: only the starting player when none is given (`createRng(seed)`, CR 103.1).

## What is enforced

| Area         | Behaviour                                                                                                                                                   | CR                                         |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| Phases/steps | beginning (untap, upkeep, draw), main, combat (begin, attackers, blockers, first-strike damage, damage, end), main, ending (end, cleanup)                   | 500.1, 505.1a                              |
| Untap        | no priority; runs straight into upkeep                                                                                                                      | 502.4                                      |
| First draw   | two-player: starting player skips; multiplayer: nobody skips. `firstDraw: "startingPlayerSkips"` is a house-rule switch                                     | 103.8a, 103.8c                             |
| Priority     | AP first each step and after each resolution; passes go clockwise; all pass in succession → resolve top or end step; any action resets the succession       | 117.3a–d, 117.4, 500.2                     |
| Stack        | LIFO; two-step resolution; caster keeps priority; `fizzle` when every target is illegal, partial illegality reported                                        | 405.2, 405.5, 117.3c, 608.2b               |
| Counter      | `counterObject` removes from the stack                                                                                                                      | 701.6a                                     |
| Triggers     | wait until a player would get priority; nobody can act while they wait; APNAP order, each player orders their own                                           | 117.5, 603.3b, 405.3                       |
| Timing       | sorcery speed = own turn + main phase + empty stack + priority; instants/flash with priority; split second; mana abilities                                  | 117.1a, 307.1, 702.8a, 702.61a–b, 605.3a–b |
| Lands        | own main phase, empty stack, priority, count vs. allowance (`landsPerTurn`, `grantExtraLandDrop`)                                                           | 305.1, 305.2, 505.6b, 116.3                |
| Activations  | "as a sorcery", once-per-turn limits, one loyalty activation per permanent per turn                                                                         | 602.5b, 602.5d, 606.3                      |
| Combat       | attack several opponents; blockers declared by each defender in APNAP order; no attackers → skip blockers and damage; first strike step                     | 506.2, 508.1, 508.8, 509.1, 510.4, 511.3   |
| Cleanup      | discard count to max hand size (7, or none); damage removal event; SBA/triggers → priority then another cleanup                                             | 402.2, 514.1–514.3a                        |
| Mana         | pools empty as each step/phase ends; retention per player (Upwelling, Omnath, Kruphix)                                                                      | 500.5, 106.4                               |
| Extra/skip   | extra turns (most recent first, several players added in APNAP order); extra phases after the current one; skip step/phase/turn, once or always             | 500.7, 500.8, 500.11                       |
| Leaving      | spells/abilities of the player leave the stack, their triggers and extra turns vanish, priority moves on, AP's turn finishes without them, last player wins | 800.4a, 800.4d, 800.4j, 800.4k, 104.2a     |

## Deliberately left to the engine (or manual)

- Applying effects: untap, draw, damage, discards, the resolving object's text. The module only emits events.
- Target legality is asked through `ctx.isTargetLegal`; the module never inspects permanents.
- State-based actions and trigger detection: the engine queues triggers (`queueTriggers`) and reports
  SBAs in cleanup (`finishCleanup(state, { stateBasedActions })`).
- Which creatures attack/block and whether they have first strike: the declarations carry only the facts the
  turn structure needs (defenders, first strike). Creatures entering attacking: `markAttacking`.
- Continuous effects that change timing ("as though it had flash", Exploration's land count, "no maximum
  hand size"): passed in as data (`speed: "instant"`, `landsPerTurn`, `setMaxHandSize`).
- Mana _payment_ (which mana pays which cost) belongs to the mana module; this one only stores pools.

## Public API (`rules/turn/index.ts`)

Every exported function throws only `TurnRuleError` (`rule` = CR number, or `""` for malformed input),
whatever it is given. The one exception is `EngineCallbackError`, raised when an engine callback
(`isTargetLegal`) itself throws, so engine bugs are never disguised as rule errors. Each call first runs a
deep check of the state (seats distinct, every id seated, every count a whole non-negative number, pools with
exactly W U B R G C, enums, phase/step consistent), then validates its arguments; records are read with
`Object.hasOwn` and ids like `__proto__` are refused. A fuzz test drives the explicit list of exports with
garbage, rich states (stack, resolving, waiting triggers, players gone, game over) and malformed states.

**Player actions** act for one player and check that this player may act now. The engine calls them for a
relayed message only after authenticating its sender, passing the sender as `player`. Their arguments are
split: `Player…Action` is what the player sent (which card or permanent, targets, modes/X, defenders);
`Engine…Facts` is what the engine supplies from its own card data and must never come from the message.

| Function                                 | Player sends                           | Engine supplies                                                                                            |
| ---------------------------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `passPriority(s, p)`                     | —                                      | —                                                                                                          |
| `castCard(s, p, action, facts)`          | `{ source, face, targets?, payload? }` | `{ card, owner?, asThoughFlash? }` (speed from `castSpeedsOf`)                                             |
| `castSpell(s, p, action, facts)`         | `{ source, targets?, payload? }`       | `{ speed, name, owner?, oracleId?, splitSecond? }`                                                         |
| `activateAbility(s, p, action, facts)`   | `{ source, targets?, payload? }`       | `{ kind: "mana" }` / `{ kind: "loyalty", name }` / `{ kind: "activated", speed, name, key?, maxPerTurn? }` |
| `playLand(s, p, facts?)`                 | —                                      | `{ landsPerTurn? }` (0–20)                                                                                 |
| `declareAttackers(s, p, action, facts?)` | `{ defenders }`                        | `{ firstStrike? }`                                                                                         |
| `declareBlockers(s, p, facts?)`          | (blocks go to the combat module)       | `{ firstStrike? }`                                                                                         |
| `submitTriggerOrder(s, p, ids)`          | trigger ids, bottom first              | —                                                                                                          |

Mana abilities can never be loyalty abilities, and abilities without a per-turn limit leave no record, so one
player's activations can't use up another's planeswalker.

**Engine functions** are the engine's own steps and are never a player path: `createTurnState`,
`startGame`, `advanceStep`, `resolveTop`, `finishResolution`, `pushToStack` (raw push for the priority
holder, no timing or split-second checks), `putOnStack` (copies, storm, cascade, cast-without-paying during a
resolution, for any player still in the game; the owner must be in the game too), `counterObject`,
`queueTriggers`, `stackPendingTriggers`, `finishCleanup`, `eliminatePlayer`, and the effect hooks
`addExtraTurn`, `addExtraPhases`, `addSkip`/`removeSkip`, `grantExtraLandDrop`, `setMaxHandSize`,
`markAttacking`, `setCombatFirstStrike`, `addMana`, `spendMana`, `setManaRetention`.

**Queries:** `canCastNow`, `canPlayLand`, `canActivate(s, p, source, facts)` (verdicts with CR numbers),
`whoActs`, `triggerOrderNeeded`, `currentStep`, `currentPhase`, `isMainPhase`, `isPrecombatMain`,
`apnapOrder`, `livingPlayers`, `isInGame`, `nextPlayerAfter`, `topOfStack`, `defendingPlayers`, `manaPool`,
`manaTotal`, `castSpeedsOf`, `faceHasFlash`.

## Engine loop

1. Apply the events each call returns.
2. **Resolution is two steps.** When all players pass (or `resolveTop`), the top object leaves the stack and
   `awaiting` becomes `{ kind: "resolving", object, fizzled }`; nobody has priority (CR 117.2e). The engine
   applies the effect, may `putOnStack` copies or cast spells for any player (CR 707.10), may `counterObject`,
   queues triggers, then calls `finishResolution`: only then does the active player get priority (CR 117.3b).
3. **Triggers.** `queueTriggers` as they trigger. Each player with two or more orders their own with
   `submitTriggerOrder` (stored in `triggerOrders`; a new trigger for that player asks again). `whoActs`
   reports `orderTriggers` with those players, then `stackTriggers`; the engine calls
   `stackPendingTriggers` (APNAP, CR 603.3b). Targets and modes for each trigger are chosen as it goes on
   the stack (CR 603.3c, 603.3d): the engine asks the controller before calling, and passes them in.
4. **Cleanup.** Perform the discard and damage removal, queue triggers, then `finishCleanup`.
5. **Leaving.** `eliminatePlayer` reports each removed stack object with its CR 800.4a fate: `leftGame`
   (a card the leaver owns), `ceasedToExist` (their abilities and copies), `exiled` (spells they controlled
   but didn't own). If the event names the object that is resolving, the engine skips the rest of its effect
   and calls `finishResolution`. Passes: if the leaver held priority, the next player in the game gets it and
   the passes start over; if the stack changed, the passes start over; otherwise the passes so far are kept
   (minus the leaver), so the remaining players don't have to pass again.

## Known gaps

- Additional _steps_ (CR 500.9, 500.10) are not modelled; additional phases and turns are.
- Two-Headed Giant / shared team turns (103.8b, 117.6) and limited range of influence are not supported.
- Mana abilities activated mid-payment or mid-resolution (605.3a) are the engine's business; here they need
  priority.
- "You get an additional step/phase" on another player's turn (500.10a) must be filtered by the caller.
- `castSpeedsOf` reads only the card's own flash; flash granted by other permanents comes in as data.
  Over the whole card pool (35,129 cards, `EDH_DATA_DIR` test) every instant and land face is classified
  correctly and fewer than 1 % of single-faced Flash cards are missed.

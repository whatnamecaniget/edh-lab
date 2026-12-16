# Effect runtime (T-172)

Code: `packages/core/src/engine/runtime-effects.ts` + `packages/core/src/engine/effects/` · tests:
`packages/core/test/engine/effects/` · exported as `engine.effectsRuntime`.

The T-166 oracle-text parser and interpreter (`rules/effects`, see effects.md) plugged into the T-171 engine as
an `AbilityRuntime`: `submit(state, intent, seat, { runtime: effectsRuntime })` (and the same runtime for
`legalIntents` / `viewForSeat`). Everything the parser reads is automated; a Manual clause opens the engine's
manual window with the card text, and what parsed before and after it still runs.

## How a resolution runs

| Step   | File               | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ------ | ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| plan   | runtime-effects.ts | Spell: the face's `Spell` ability. Activated / loyalty: the engine's ability (index) matched to the parsed `Activated` by text. Trigger: the parsed ability carried in `StackDetail.data`. Nothing parsed, or wholly Manual: `kit.defaultResolve` (manual window). Permanent spells: `kit.enterBattlefield` + "enters with N counters" (CR 614.1c).                                                                                                                                                                                                                                                                                                                                                 |
| world  | effects/world.ts   | Engine state → `EffectWorld`: every card in every zone, ids = table ids, players `p0`…, spells on the stack, marked damage, combat, durations, monarch; continuous P/T and keywords folded into base values.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| run    | rules/effects      | `resolveAbility` (intervening "if" re-checked, CR 603.4) / `resolveDecision`. Context: targets per slot (`t0` → slot 0, `t1@p2` → slot 1), X, kicker, modes, trigger object/player, event amount, source LKI (CR 603.10a), seeded shuffles.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| commit | effects/commit.ts  | Zone changes → T-141 moves (new id per CR 400.7; the interpreter's `base#n` ids are mapped to table ids), tokens → table tokens with card data (Treasure etc. stay predefined), Doubling Season-style doublers (CR 614.1a), taps, counters, damage (as damage counters the engine folds in), deathtouch, attachments, control, life, poison/energy, empty-library draws, mana into the pool, library order (scry, shuffles, put on top/bottom). The owner looks at a library the effect changes only within the step (T-141 moves only visible cards); looks renumber libraries, so cards are followed by position. Then `kit.fire`: enters, leaves (with the whole batch for look-back) and draws. |
| ask    | effects/prompts.ts | An interpreter decision → engine `effect` decision for the deciding seat (scry, surveil, search, dig, choose objects, mana, optional, unless-pays, pay, modes, CR 903.9b commander zone, confirm). A library the prompt shows is opened to that seat with a T-141 look and closed after the answer. A Manual decision → manual window; `{done: true}` continues the effect. Engine actions (copy, transform, extra turn/combat, delayed and reflexive triggers, emblems …) → a manual window naming them.                                                                                                                                                                                           |

The continuation of an effect waiting for an answer lives in `GameState.runtimeData.pending[stackId]` (plain
JSON, in undo snapshots, never in a view). If the deciding seat leaves the game, the resolution goes on with
the choice declined. "Unless … pays" and "may pay" are paid on "yes" through `kit.pay` (rules.mana auto-pay from
the payer's pool and untapped sources, CR 118.12); the prompt says whether the seat can pay (`payable`).

## Safety net (effects/replacements.ts)

Wrong automation is worse than manual. Before an interpreter result is written to the table, the runtime looks at
what it would do (zone changes to each zone, tokens, counters, life gained or lost, damage, draws, countering) and
at every permanent on the battlefield. Clear modifiers are applied: token doublers (scoped: "under your control"
or every player), counter doublers and "plus one" by each one's own filter (also on "enters with N counters",
CR 614.1c, 122.6), damage multipliers (Fiery Emancipation), "you gain twice that much life" (Boon Reflection) and
"can't gain life" (Erebos, CR 101.2). Any other replacement or static ability whose text could change those events
(Manual ones such as Rest in Peace, Primal Vigor, Xorn; parsed ones the runtime doesn't apply), a doubler plus a
"plus one" together (their order is chosen, CR 616.1e), or a damage multiplier with infect, wither or lifelink
turns the event into a manual window naming the card and its text. Triggers under Torpor Orb, Hushbringer or
Panharmonicon-style statics become reminders on the stack instead of automatic resolutions.

Spells run every spell ability of the face in order (Opt, Ponder, Electrolyze, Ice). Damage divided among two or
more targets (CR 601.2d) is resolved by hand until the engine takes a division; with one target it all goes there.

## Triggers (effects/triggers.ts)

Parsed triggered abilities of permanents (and of a spell itself for "when you cast"): enters (landfall
included), dies / leaves the battlefield (the leaving permanents look back, CR 603.10a), attacks and "whenever
you attack", combat damage (to a player, an opponent, any), upkeep / draw / beginning of combat / end step
(yours, each, opponents'), cast (caster, spell filter, "Nth spell"), draws (once per card). Intervening "if" is
checked when the event happens and again on resolution (CR 603.4). Targets come from the targeting parser
(chosen per CR 603.3d; no legal target removes the trigger); a trigger with targets the parser couldn't read
resolves by hand. "Only once each turn" (the ability's own text) is checked when it triggers (resolved, waiting or on the stack this
turn) and again on resolution. "Nth spell each turn" counts only spells matching the filter, read from this
turn's log (Esper Sentinel); "from anywhere other than your hand" covers every zone; "from exile" and triggers the
parser couldn't read (Manual) put a short "check whether this triggers" reminder on the stack when the event's
words match. Abilities that work from the command zone (their text says so: Eminence) count there. APNAP ordering and
`orderTriggers` are the engine's (rules.turn). `oneOrMore` batch damage triggers, "Nth card drawn", "first time
each turn" attacks, life-gained, counters-put, sacrificed and the other T-166 trigger shapes don't trigger yet.

**Whose trigger it is (T-195, CR 603.2).** "You", "your turn" and "you control" always mean the trigger's
controller, never the acting or active player. `Triggered.during` ("during your turn" / "during an opponent's
turn", Suki, Courageous Rescuer; Katara, Waterbending Master) is checked against the controller's turn;
"combat damage to one of your opponents" against the controller; "whenever an opponent plays a land" against the
land's controller. A Manual trigger condition becomes a reminder only when the event may satisfy it
(engine/effects/unparsed.ts). The condition is read clause by clause (CR 603.1: "Whenever an opponent casts a spell
during your turn and when ~ dies" has two trigger events), and the reminder is silenced only when every clause is
shown not to match: a clause about another event doesn't match; one the reader can't read keeps the reminder. In a
clause about this event only explicit patterns count: the player right before the event's verb ("you cast", "an
opponent draws", "you attack", "you sacrifice"; not "you or an opponent", not "you're dealt"); "you control" / "an
opponent controls" / "you don't control" only when it follows the subject's own nouns (not after "that", "by",
"with", "of": Killian, Decisive Mentor's "enchanted by an Aura you control", Artful Looter's "another permanent you
control", Revenge of Ravens' "attacks you or a planeswalker you control"); "enters under your control"; "~" is the
source, "~ or another …" the source or the rest, "another" not the source, "enchanted / equipped creature" the
permanent the source is attached to (on a leaves event, what was attached as it left: the leaves event records it,
CR 603.10a, since the table detaches an Aura or Equipment before the event fires; a leaves event without that
record keeps a detached Aura, Equipment or Fortification as a possible host: Kaya's Ghostform); "during your turn" / "during an opponent's turn" closing the clause;
"at the beginning of your upkeep" in the controller's turn; "enters tapped"; "tap a creature for mana" (a land with counters on it keeps the reminder: it may be
earthbent, Badgermole Cub). A second
subject for the same event ("you sacrifice a permanent or a creature dies") switches the subject checks off; the
card's own name left in the text ("General Kudro", "Éomer") reads as "~". The reminder says what happened ("Check
whether this triggers (Arid Mesa of Ann left the battlefield): …"). A static that changes triggering (Torpor Orb,
Panharmonicon, Katara, the Fearless, Traveling Chocobo) affects only the triggers it can change. One that only adds
"an additional time" (CR 603.2d) leaves the trigger automated and adds a reminder for the extra copy; a trigger
that only adds mana gets its extra copies automated instead when the static certainly applies (a parsed filter that
fits as printed, Traveling Chocobo's "land or Bird you control entering": Lotus Cobra asks for two colours); any
other static (Torpor Orb: it may not trigger at all) turns the trigger into a reminder. Which triggers a static
affects: parsed ones by their filter ("an Ally you control"; an unrecorded "chosen type" counts as any type,
Roaming Throne; a permanent that "is the chosen type" or "every creature type" may have any creature type, Titan
of Littjara, Arcane Adaptation), the others by their words (whose permanents, which event, which card types or
subtypes). Card types are the printed ones: the engine has no type-changing effects, so a land animated by hand
counts as a land for these checks as for parsed triggers. Tests: `test/engine/effects/trigger-owners.test.ts` (the
owner's game, acting player in seat 0 and seat 2), `trigger-lookback.test.ts` (Kaya's Ghostform and Badgermole Cub
through submit(), the trigger's controller in seat 0 and seat 2), `trigger-matrix.test.ts` (templates x trigger controller x
event player x active player, plus guard tests with Voice of Resurgence, Kratos, Killian, Artful Looter, Titan of
Littjara, Fecund Greenshell, Revenge of Ravens, Contested Game Ball, Roaming Throne), `unparsed.test.ts` (the
clause reader), `unparsed-oracle.test.ts` (every Manual condition of the data branch against the T-196a oracle:
no "can't happen" where the oracle says it fires; needs EDH_DATA_DIR and the oracle), corpus `triggers.test.ts`
(Toph's lands against Katara, the Fearless's Allies: no manual window). Left: T-197.

## Static abilities (effects/statics.ts)

A minimal continuous-effects pass, recomputed by the engine on every reconcile and once per submit
(`AbilityRuntime.continuous` → `GameState.mods`):

- Anthems without a condition (CR 613.4c, layer 7c, also "for each"), keyword grants (layer 6): read by combat,
  SBAs (toughness) and targeting. Pumps from resolved effects ("+3/+3 until end of turn") last to the end of the
  turn they were made in (an approximation of CR 514.2 cleanup).
- Cost increases / reductions whose spell filter is card types only (Thalia; CR 601.2f), applied by the engine
  with rules.mana `applyCostModifiers` in casting and in the cast hints; self cost reductions counted over the
  battlefield (Blasphemous Act).
- "You may cast … as though they had flash" (CR 702.8a).
- Doublers: see the safety net above.

Everything else stays Manual: conditional statics ("as long as"), layers 1-5 (copy, control, text, type changes),
"can't block / can't be blocked" from other permanents, CantCast, attack taxes, additional land plays.

## Engine hooks added (all additive)

- `types.ts`: decision kind `effect` (`EffectPrompt`), answer `{ effect: EffectAnswer }`, `StackDetail.data`,
  `GameState.runtimeData`, `GameState.mods` (`ContinuousMods`, `CostModData`).
- `runtime.ts`: optional `AbilityRuntime.answer` and `continuous`; `RuntimeKit.fire` and `pay`;
  `TriggerInstance.data`; `leaves` events carry `lki` and `batch`.
- `flow.ts`: trigger `data` carried to the stack; `applyResolution` (effect decisions keep the object resolving).
- `submit.ts`: `effect` answers and a manual window's "done" go to `runtime.answer`; continuous pass per submit.
- `core.ts`: `tbl` fires `leaves` triggers for permanents the engine moves (SBA deaths, sacrifice costs, legend
  rule …); `reconcile` runs the continuous pass.
- `actions.ts`: `payMana`; cost modifiers and flash grants in `castable`. `cards.ts` `modsOf`; `combat.ts`,
  `sba.ts`, `targets.ts` add `mods` P/T (and granted combat keywords).
- `intents.ts`: the `effect` answer; `bots/random.ts`, `bots/basic.ts`: answers to effect prompts.
- Fix in `rules/effects/interpret.ts`: `PutIntoLibrary` aliased `memo.previous` with the list it was moving and
  looped forever (Sensei's Divining Top); found by the fuzz harness.

Safety: `submit` still never throws (a runtime failure falls back to a manual window; table refusals such as
token caps skip the action), prompts never name hidden cards, and library cards reach only the seat looking.

## Verification

Prompts: "look at the top N … put one of them" takes exactly that many (Dark Confidant, Impulse); a revealed card
is named in the public log (CR 701.20a); unless-pays cites CR 118.12a. Parsed cards are cached per card data
object (WeakMap).

Tests (real cards from the data branch, `fixtures/cards.json`): Lightning Bolt (player and creature),
Counterspell on the stack, Swords to Plowshares (LKI power), Wrath of God, Abrade (modal), Rampant Growth and
Cultivate (search decisions, looks), Thalia (cost tax), Rhystic Study (cast trigger, unless-pay by the caster,
then "may draw"), Blood Artist (three simultaneous deaths with look-back, trigger targets), Gray Merchant (four
players, devotion), Smothering Tithe (draw trigger, optional pay, Manual clause confirmed), Solemn Simulacrum
(ETB "may" + search), Krenko (activated, X from a count), Doubling Season (token doubling), Sol Ring (mana
ability), Glorious Anthem (combat damage with the anthem).

**Fuzz with the runtime** (`EFFECTS_FUZZ=30`, 30 seeded 4-player games of the four real decks, 40-turn cap,
2026-12-15): every engine invariant held after each of 20 523 steps; no deadlock, no engine error, 0 refusals.
5 821 spells and abilities resolved: **2 161 automated (37.1%)**, 3 660 opened a manual window (62.9%; after the review's safety net, which sends more events to the players rather than risk a wrong result) —
mostly unparsed or partial cards and abilities the engine already left to players (Equip-like costs, mana
abilities with unusual costs on the stack). The default `pnpm test` run plays 4 games.

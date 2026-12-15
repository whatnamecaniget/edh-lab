/**
 * Priority, the stack and the choices inside a turn: passing (CR 117.3d, 117.4), casting and activating with
 * timing enforced, resolving in two steps (CR 405.5, 608.2b, 117.2e, 117.3b), countering (CR 701.6a), triggered
 * abilities in APNAP order (CR 603.3b), attack/block declarations (CR 508.1, 509.1), cleanup (CR 514) and players
 * leaving (CR 800.4).
 *
 * [player] functions act for one player and check that this player may act now; the engine calls them for a
 * relayed message only after authenticating its sender. [engine] functions are the engine's own steps and must
 * never be reachable from a relayed message.
 */
import type { CompactCard } from "../../card.ts";
import { castSpeedsOf } from "./cards.ts";
import { enforce, malformed, TurnRuleError } from "./errors.ts";
import { apnapOrder, firstToAct, inApnapOrder, isInGame, livingPlayers, nextPlayerAfter } from "./order.ts";
import { endStepAndAdvance, givePriority, newId, withTurn } from "./steps.ts";
import {
  type AbilityTiming,
  activationKey,
  canActivate,
  canCastNow,
  canPlayLand,
  checkAbilityTiming,
  checkLandOptions,
  checkSpellTiming,
  type LandOptions,
  type SpellTiming,
} from "./timing.ts";
import type {
  NewStackObject,
  NewTrigger,
  PendingTrigger,
  PlayerId,
  StackObject,
  TargetRef,
  TurnContext,
  TurnEvent,
  TurnResult,
  TurnState,
} from "./types.ts";
import {
  checkCtx,
  checkId,
  checkPlayer,
  checkStackInput,
  checkStringArray,
  checkTriggerInput,
  isRecord,
  own,
} from "./validate.ts";

function assertLive(state: TurnState): void {
  if (state.gameOver) throw new TurnRuleError("The game is over", "104.1");
  if (state.turn.number === 0) throw new TurnRuleError("The game hasn't started", "103.8");
}

function assertNoChoicePending(state: TurnState): void {
  if (state.awaiting) throw new TurnRuleError(`Waiting for ${state.awaiting.kind}`, "117.2c");
  if (state.pendingTriggers.length > 0)
    throw new TurnRuleError("Waiting triggered abilities must go on the stack first", "117.5");
}

// ---------------------------------------------------------------------------------------------------------
// Passing and resolving

/** CR 117.4: everybody passed in succession: resolve the top object, or end the step. */
function allPassed(state: TurnState, events: TurnEvent[], ctx: TurnContext): TurnState {
  if (state.stack.length > 0) return beginResolution(state, events, ctx);
  return endStepAndAdvance(state, events, ctx);
}

/** [player] CR 117.3d: `player` passes priority. */
export function passPriority(state: TurnState, player: PlayerId, context?: TurnContext): TurnResult {
  const ctx = checkCtx(context);
  assertLive(state);
  const p = checkPlayer(state, player);
  assertNoChoicePending(state);
  if (state.priority !== p) throw new TurnRuleError(`${p} doesn't have priority`, "117.3d");
  const events: TurnEvent[] = [];
  const passed = [...state.passed, p];
  let s: TurnState = { ...state, passed };
  if (livingPlayers(s).every((q) => passed.includes(q))) {
    s = allPassed(s, events, ctx);
  } else {
    const next = nextPlayerAfter(s, p) as PlayerId;
    events.push({ type: "priority", player: next });
    s = { ...s, priority: next };
  }
  return { state: s, events };
}

/**
 * CR 608.1, 608.2b, 117.2e: the top object leaves the stack and starts resolving. Nobody has priority until
 * the engine has applied it and calls finishResolution.
 */
function beginResolution(state: TurnState, events: TurnEvent[], ctx: TurnContext): TurnState {
  const top = state.stack[state.stack.length - 1] as StackObject;
  const rest = state.stack.slice(0, -1);
  const legal = ctx.isTargetLegal;
  const illegal: TargetRef[] = legal ? top.targets.filter((t) => !legal(t, top)) : [];
  const fizzled = top.targets.length > 0 && illegal.length === top.targets.length;
  if (fizzled) events.push({ type: "fizzle", object: top });
  else events.push({ type: "resolve", object: top, illegalTargets: illegal });
  return {
    ...state,
    stack: rest,
    priority: null,
    passed: [],
    awaiting: { kind: "resolving", object: top, fizzled },
  };
}

/**
 * [engine] CR 405.5, 608: starts resolving the top object now. passPriority does this when all players pass;
 * the engine may call it directly for an agreed "resolve now".
 */
export function resolveTop(state: TurnState, context?: TurnContext): TurnResult {
  const ctx = checkCtx(context);
  assertLive(state);
  assertNoChoicePending(state);
  if (state.stack.length === 0) throw new TurnRuleError("The stack is empty", "405.5");
  const events: TurnEvent[] = [];
  return { state: beginResolution(state, events, ctx), events };
}

/**
 * [engine] CR 117.3b: the resolving object's effect has been applied (including anything it put on the stack
 * with putOnStack). The active player (or the next player, CR 800.4j) receives priority.
 */
export function finishResolution(state: TurnState): TurnResult {
  assertLive(state);
  if (state.awaiting?.kind !== "resolving") throw new TurnRuleError("Nothing is resolving", "608.1");
  const events: TurnEvent[] = [];
  return { state: givePriority({ ...state, awaiting: null }, events), events };
}

/** [engine] CR 701.6a: counters a spell or ability, removing it from the stack (priority is unchanged). */
export function counterObject(state: TurnState, objectId: string): TurnResult {
  const id = checkId(objectId, "object id");
  const object = state.stack.find((o) => o.id === id);
  if (!object) throw new TurnRuleError(`${id} is not on the stack`, "701.6a");
  return {
    state: { ...state, stack: state.stack.filter((o) => o.id !== id), passed: [] },
    events: [{ type: "countered", object }],
  };
}

export function topOfStack(state: TurnState): StackObject | null {
  return state.stack[state.stack.length - 1] ?? null;
}

// ---------------------------------------------------------------------------------------------------------
// Putting things on the stack

function addToStack(state: TurnState, input: NewStackObject, owner: PlayerId): TurnResult {
  const [id, s] = newId(state, "s");
  const object: StackObject = { ...input, id, owner };
  return {
    state: { ...s, stack: [...s.stack, object], passed: [] },
    events: [{ type: "pushed", object }],
  };
}

/**
 * [player] CR 405.1, 117.3c: the priority holder puts a spell or activated ability on the stack and gets
 * priority again. No timing check beyond priority (use castSpell / activateAbility). Any owner in the input is
 * ignored: the object is owned by its controller.
 */
export function pushToStack(state: TurnState, input: NewStackObject): TurnResult {
  const clean = checkStackInput(input);
  assertLive(state);
  const controller = checkPlayer(state, clean.controller, "controller");
  assertNoChoicePending(state);
  if (state.priority !== controller) throw new TurnRuleError(`${controller} doesn't have priority`, "117.1");
  const { owner: _ignored, ...rest } = clean;
  return addToStack(state, rest, controller);
}

/**
 * [engine] Puts an object on the stack outside the priority system: copies (CR 707.10), storm and cascade,
 * "cast it without paying" during a resolution. Allowed while something resolves or nobody is mid-choice; the
 * controller may be any player still in the game (CR 800.4b), and the owner is trusted.
 */
export function putOnStack(state: TurnState, input: NewStackObject): TurnResult {
  const clean = checkStackInput(input);
  assertLive(state);
  const a = state.awaiting;
  if (a !== null && a.kind !== "resolving")
    throw new TurnRuleError(`Nothing can go on the stack while waiting for ${a.kind}`, "117.2c");
  if (!isInGame(state, clean.controller) || !state.seats.includes(clean.owner ?? clean.controller))
    throw new TurnRuleError(`${clean.controller} isn't in the game to control it`, "800.4b");
  const { owner, ...rest } = clean;
  return addToStack(state, rest, owner ?? clean.controller);
}

export interface CastOptions {
  /** [engine] The card's owner when it isn't the caster (a stolen card). Never from a relayed message. */
  readonly owner?: PlayerId;
}

function cast(
  state: TurnState,
  player: PlayerId,
  speed: SpellTiming,
  input: NewStackObject,
  owner: PlayerId,
) {
  enforce(canCastNow(state, player, speed));
  if (input.kind !== "spell" || input.controller !== player)
    throw new TurnRuleError("A spell is cast by, and controlled by, the player casting it", "405.4");
  const { owner: _ignored, ...rest } = input;
  const r = addToStack(state, rest, owner);
  const spellsCast = {
    ...r.state.turn.spellsCast,
    [player]: (own(r.state.turn.spellsCast, player) ?? 0) + 1,
  };
  return { state: withTurn(r.state, { spellsCast }), events: r.events };
}

function checkCastOptions(state: TurnState, x: unknown, player: PlayerId): PlayerId {
  if (x === undefined) return player;
  if (!isRecord(x)) malformed("cast options must be an object");
  if (x.owner === undefined) return player;
  const owner = checkId(x.owner, "owner");
  if (!state.seats.includes(owner)) malformed(`owner ${owner} is not seated`);
  return owner;
}

/**
 * [player] CR 601, 117.1a, 307.1: casts a spell after checking timing. `timing` must come from the engine
 * (castSpeedsOf plus any "as though it had flash" effect), never from a relayed message: prefer castCard.
 */
export function castSpell(
  state: TurnState,
  player: PlayerId,
  timing: SpellTiming,
  input: NewStackObject,
  opts?: CastOptions,
): TurnResult {
  const speed = checkSpellTiming(timing);
  const clean = checkStackInput(input);
  assertLive(state);
  const p = checkPlayer(state, player);
  return cast(state, p, speed, clean, checkCastOptions(state, opts, p));
}

export interface CastCardOptions extends CastOptions {
  /** [engine] An effect lets this card be cast as though it had flash (Leyline of Anticipation, Yeva). */
  readonly asThoughFlash?: boolean;
}

/**
 * [player] Casts face `face` (index or name) of a real card, with the timing read from its oracle text
 * (castSpeedsOf), so the speed never comes from the player's side. Lands can't be cast (CR 305.1).
 */
export function castCard(
  state: TurnState,
  player: PlayerId,
  card: CompactCard,
  face: number | string,
  input: NewStackObject,
  opts?: CastCardOptions,
): TurnResult {
  const faces = castSpeedsOf(card);
  const chosen =
    typeof face === "number" && Number.isInteger(face)
      ? faces[face]
      : typeof face === "string"
        ? faces.find((f) => f.face === face)
        : undefined;
  if (!chosen) throw new TurnRuleError("That face can't be cast", "709.3");
  if (chosen.speed === "land") throw new TurnRuleError("Lands are played, not cast", "305.1");
  if (opts !== undefined && !isRecord(opts)) malformed("cast options must be an object");
  const flash = opts?.asThoughFlash;
  if (flash !== undefined && typeof flash !== "boolean") malformed("asThoughFlash must be true or false");
  return castSpell(state, player, { speed: flash ? "instant" : chosen.speed }, input, opts);
}

/**
 * [player] CR 602, 605, 606: activates an ability after checking timing and per-turn limits. Mana abilities
 * (input null) don't use the stack (CR 605.3b) but are still an action (CR 117.4).
 */
export function activateAbility(
  state: TurnState,
  player: PlayerId,
  ability: AbilityTiming,
  input: NewStackObject | null,
): TurnResult {
  const timing = checkAbilityTiming(ability);
  const clean = input === null || timing.mana ? null : checkStackInput(input);
  assertLive(state);
  const p = checkPlayer(state, player);
  enforce(canActivate(state, p, timing));
  const key = activationKey(timing);
  const recorded: TurnState = {
    ...withTurn(state, {
      activations: { ...state.turn.activations, [key]: (own(state.turn.activations, key) ?? 0) + 1 },
    }),
    passed: [],
  };
  if (timing.mana) return { state: recorded, events: [] };
  if (clean?.kind !== "ability" || clean.controller !== p)
    throw new TurnRuleError("An activated ability is controlled by the player who activated it", "405.4");
  const { owner: _ignored, ...rest } = clean;
  return addToStack(recorded, { ...rest, abilityKind: "activated" }, p);
}

/** [player] CR 305.1, 116.3: plays a land as a special action; the player keeps priority. */
export function playLand(state: TurnState, player: PlayerId, opts?: LandOptions): TurnResult {
  const options = checkLandOptions(opts);
  assertLive(state);
  const p = checkPlayer(state, player);
  enforce(canPlayLand(state, p, options));
  const landsPlayed = { ...state.turn.landsPlayed, [p]: (own(state.turn.landsPlayed, p) ?? 0) + 1 };
  return {
    state: { ...withTurn(state, { landsPlayed }), passed: [] },
    events: [{ type: "landPlayed", player: p }],
  };
}

// ---------------------------------------------------------------------------------------------------------
// Triggered abilities

/**
 * [engine] CR 603.2: abilities triggered. They wait until a player would receive priority (CR 117.5). Triggers
 * controlled by a player who left the game are dropped (CR 800.4d). A player who gets new triggers must order
 * again. Targets and modes are chosen as each goes on the stack (CR 603.3c, 603.3d): the engine's job.
 */
export function queueTriggers(state: TurnState, triggers: readonly NewTrigger[]): TurnResult {
  if (!Array.isArray(triggers) || triggers.length > 500) malformed("triggers must be a list");
  const clean = triggers.map(checkTriggerInput);
  assertLive(state);
  let s = state;
  const added: PendingTrigger[] = [];
  for (const t of clean) {
    if (!state.seats.includes(t.controller)) malformed(`${t.controller} is not seated`);
    if (!isInGame(s, t.controller)) continue;
    const [id, next] = newId(s, "t");
    s = next;
    added.push({ ...t, id, targets: t.targets ?? [] });
  }
  const triggerOrders = { ...s.triggerOrders };
  for (const t of added) delete triggerOrders[t.controller];
  return { state: { ...s, pendingTriggers: [...s.pendingTriggers, ...added], triggerOrders }, events: [] };
}

function hasValidOrder(state: TurnState, player: PlayerId): boolean {
  const order = own(state.triggerOrders, player);
  const mine = state.pendingTriggers.filter((t) => t.controller === player);
  return order !== undefined && order.length === mine.length && mine.every((t) => order.includes(t.id));
}

/**
 * Players who control two or more waiting triggers and haven't submitted an order yet (CR 603.3b), in APNAP
 * order. A single trigger needs no choice.
 */
export function triggerOrderNeeded(state: TurnState): PlayerId[] {
  return apnapOrder(state).filter(
    (p) => state.pendingTriggers.filter((t) => t.controller === p).length > 1 && !hasValidOrder(state, p),
  );
}

/**
 * [player] CR 603.3b: `player` orders their own waiting triggers. `ids` lists each of them exactly once,
 * bottom first (the last one resolves first among theirs).
 */
export function submitTriggerOrder(state: TurnState, player: PlayerId, ids: readonly string[]): TurnResult {
  const list = checkStringArray(ids, "trigger ids");
  assertLive(state);
  const p = checkPlayer(state, player);
  const mine = state.pendingTriggers.filter((t) => t.controller === p);
  if (mine.length === 0) throw new TurnRuleError(`${p} has no waiting triggers to order`, "603.3b");
  const valid =
    list.length === mine.length &&
    new Set(list).size === list.length &&
    mine.every((t) => list.includes(t.id));
  if (!valid)
    throw new TurnRuleError(
      `Trigger order for ${p} must list each of their waiting triggers exactly once`,
      "603.3b",
    );
  return { state: { ...state, triggerOrders: { ...state.triggerOrders, [p]: list } }, events: [] };
}

export interface StackTriggersOptions {
  /** Use queue order for players who haven't ordered (an auto-order setting, or a timeout). */
  readonly defaultOrder?: boolean;
}

/**
 * [engine] CR 603.3b, 405.3: puts waiting triggers on the stack: the active player's first (lowest), then each
 * other player's in turn order, each in the order that player submitted. Refused while a player with two or
 * more triggers still has to order them, unless `defaultOrder`.
 */
export function stackPendingTriggers(state: TurnState, opts?: StackTriggersOptions): TurnResult {
  if (
    opts !== undefined &&
    (!isRecord(opts) || (opts.defaultOrder !== undefined && typeof opts.defaultOrder !== "boolean"))
  )
    malformed("options must be { defaultOrder?: boolean }");
  assertLive(state);
  if (state.awaiting) throw new TurnRuleError("Triggers wait until a player would receive priority", "117.5");
  if (state.pendingTriggers.length === 0) return { state, events: [] };
  const waiting = triggerOrderNeeded(state);
  if (waiting.length > 0 && opts?.defaultOrder !== true)
    throw new TurnRuleError(`Waiting for ${waiting.join(", ")} to order their triggers`, "603.3b");
  let s = state;
  const events: TurnEvent[] = [];
  const stack = [...s.stack];
  for (const p of apnapOrder(s)) {
    const mine = s.pendingTriggers.filter((t) => t.controller === p);
    const order = hasValidOrder(s, p) ? (own(s.triggerOrders, p) as readonly string[]) : null;
    const ordered = order ? order.map((id) => mine.find((t) => t.id === id) as PendingTrigger) : mine;
    for (const t of ordered) {
      const [id, next] = newId(s, "s");
      s = next;
      const object: StackObject = {
        id,
        kind: "ability",
        abilityKind: "triggered",
        controller: t.controller,
        owner: t.controller,
        source: t.source,
        name: t.name,
        targets: t.targets,
        ...(t.oracleId !== undefined ? { oracleId: t.oracleId } : {}),
        ...(t.payload !== undefined ? { payload: t.payload } : {}),
      };
      stack.push(object);
      events.push({ type: "pushed", object });
    }
  }
  s = { ...s, stack, pendingTriggers: [], triggerOrders: {}, passed: [] };
  if (s.priority === null) s = givePriority(s, events);
  return { state: s, events };
}

// ---------------------------------------------------------------------------------------------------------
// Combat declarations

export interface AttackDeclaration {
  /**
   * CR 506.2, 508.1b: the players attacked, directly or through their planeswalkers or battles. Empty = no
   * attack. In Commander every opponent may be attacked (attack multiple players option, CR 802).
   */
  readonly defenders: readonly PlayerId[];
  /** CR 510.4: some attacking creature has first strike or double strike. */
  readonly firstStrike?: boolean;
}

function optFlag(x: unknown, key: string): boolean {
  if (x === undefined) return false;
  if (!isRecord(x)) malformed("declaration must be an object");
  const v = x[key];
  if (v !== undefined && typeof v !== "boolean") malformed(`${key} must be true or false`);
  return v === true;
}

/** [player] CR 508.1: the active player declares attackers (a turn-based action), then gets priority (CR 117.3a). */
export function declareAttackers(state: TurnState, player: PlayerId, decl: AttackDeclaration): TurnResult {
  if (!isRecord(decl)) malformed("declaration must be an object");
  const asked = checkStringArray(decl.defenders, "defenders");
  const firstStrike = optFlag(decl, "firstStrike");
  assertLive(state);
  const p = checkPlayer(state, player);
  const a = state.awaiting;
  if (a?.kind !== "declareAttackers") throw new TurnRuleError("Attackers aren't being declared now", "508.1");
  if (a.player !== p) throw new TurnRuleError("Only the active player declares attackers", "508.1");
  for (const d of asked) {
    if (d === p || !isInGame(state, d))
      throw new TurnRuleError(`${p} can only attack an opponent still in the game`, "506.2");
  }
  const defenders = inApnapOrder(state, asked);
  const combat = {
    attackers: defenders.length > 0,
    defenders,
    firstStrike: defenders.length > 0 && firstStrike,
  };
  const events: TurnEvent[] = [{ type: "attackersDeclared", player: p, defenders }];
  const s = givePriority({ ...withTurn(state, { combat }), awaiting: null }, events);
  return { state: s, events };
}

export interface BlockDeclaration {
  /** CR 510.4: some blocking creature has first strike or double strike. */
  readonly firstStrike?: boolean;
}

/** [player] CR 509.1, 101.4: each defending player declares blockers, in APNAP order; then the active player acts. */
export function declareBlockers(state: TurnState, player: PlayerId, decl?: BlockDeclaration): TurnResult {
  const firstStrike = optFlag(decl, "firstStrike");
  assertLive(state);
  const p = checkPlayer(state, player);
  const a = state.awaiting;
  if (a?.kind !== "declareBlockers") throw new TurnRuleError("Blockers aren't being declared now", "509.1");
  const first = a.players[0];
  if (first !== p)
    throw new TurnRuleError(`${p} can't declare blockers yet: waiting for ${first ?? "nobody"}`, "101.4");
  const combat = state.turn.combat;
  let s = combat && firstStrike ? withTurn(state, { combat: { ...combat, firstStrike: true } }) : state;
  const events: TurnEvent[] = [{ type: "blockersDeclared", player: p }];
  const players = a.players.slice(1);
  if (players.length > 0) s = { ...s, awaiting: { kind: "declareBlockers", players } };
  else s = givePriority({ ...s, awaiting: null }, events);
  return { state: s, events };
}

// ---------------------------------------------------------------------------------------------------------
// Cleanup

export interface CleanupReport {
  /** CR 514.3a: state-based actions were performed during cleanup. Waiting triggers are seen directly. */
  readonly stateBasedActions?: boolean;
}

/**
 * [engine] CR 514.1–514.3a: the engine has discarded down to hand size and removed damage; this finishes the
 * step. If state-based actions happened or triggers wait, the active player gets priority and, once all pass
 * with an empty stack, another cleanup step begins. Otherwise the turn ends.
 */
export function finishCleanup(state: TurnState, report?: CleanupReport, context?: TurnContext): TurnResult {
  const sba = optFlag(report, "stateBasedActions");
  const ctx = checkCtx(context);
  assertLive(state);
  if (state.awaiting?.kind !== "cleanup") throw new TurnRuleError("Not waiting for cleanup", "514.1");
  const events: TurnEvent[] = [{ type: "cleanupDamage", cleanup: state.turn.cleanupCount }];
  const s: TurnState = { ...state, awaiting: null };
  if (sba || s.pendingTriggers.length > 0) return { state: givePriority(s, events), events };
  return { state: endStepAndAdvance(s, events, ctx), events };
}

// ---------------------------------------------------------------------------------------------------------
// Leaving the game

/** CR 800.4a: what happens to a stack object of a player who leaves. */
function fateOf(o: StackObject, player: PlayerId): "leftGame" | "ceasedToExist" | "exiled" | null {
  if (o.owner !== player && o.controller !== player) return null;
  if (o.kind === "ability" || o.copy === true) return o.controller === player ? "ceasedToExist" : null;
  return o.owner === player ? "leftGame" : "exiled";
}

/**
 * [engine] CR 800.4: a player leaves the game (lost, conceded). Their stack objects leave (800.4a), their
 * waiting triggers and extra turns vanish (800.4d, 800.4k), priority passes to the next player still in the
 * game and the passes start over (800.4a), a turn of theirs continues without an active player (800.4j), and
 * the last player standing wins (104.2a).
 */
export function eliminatePlayer(state: TurnState, player: PlayerId, context?: TurnContext): TurnResult {
  checkCtx(context);
  if (state.gameOver) throw new TurnRuleError("The game is over", "104.1");
  const p = checkPlayer(state, player);
  const events: TurnEvent[] = [{ type: "playerLeft", player: p }];
  const stack: StackObject[] = [];
  for (const o of state.stack) {
    const fate = fateOf(o, p);
    if (fate) events.push({ type: "removedFromStack", object: o, reason: "playerLeft", fate });
    else stack.push(o);
  }
  const a0 = state.awaiting;
  if (a0?.kind === "resolving") {
    const fate = fateOf(a0.object, p);
    if (fate) events.push({ type: "removedFromStack", object: a0.object, reason: "playerLeft", fate });
  }
  const stackChanged = stack.length !== state.stack.length;
  const combat = state.turn.combat;
  const triggerOrders = { ...state.triggerOrders };
  delete triggerOrders[p];
  let s: TurnState = {
    ...state,
    eliminated: [...state.eliminated, p],
    stack,
    pendingTriggers: state.pendingTriggers.filter((t) => t.controller !== p),
    triggerOrders,
    extraTurns: state.extraTurns.filter((t) => t.player !== p),
    skips: state.skips.filter((k) => k.player !== p),
    passed: stackChanged || state.priority === p ? [] : state.passed.filter((q) => q !== p),
    turn: combat
      ? { ...state.turn, combat: { ...combat, defenders: combat.defenders.filter((d) => d !== p) } }
      : state.turn,
  };
  const left = livingPlayers(s);
  if (left.length <= 1) {
    const winner = left[0] ?? null;
    events.push({ type: "gameOver", winner });
    return { state: { ...s, gameOver: true, winner, priority: null, awaiting: null }, events };
  }
  const a = s.awaiting;
  if (a?.kind === "declareAttackers" && a.player === p) {
    // CR 800.4j: the turn goes on without its active player, who declares no attackers.
    s = givePriority({ ...s, awaiting: null }, events);
  } else if (a?.kind === "declareBlockers") {
    const players = a.players.filter((q) => q !== p);
    s =
      players.length > 0
        ? { ...s, awaiting: { kind: "declareBlockers", players } }
        : givePriority({ ...s, awaiting: null }, events);
  } else if (a?.kind === "cleanup" && a.player === p) {
    s = { ...s, awaiting: { ...a, discard: 0, maxHandSize: null } };
  } else if (a === null && s.priority === p) {
    const next = nextPlayerAfter(s, p) as PlayerId;
    events.push({ type: "priority", player: next });
    s = { ...s, priority: next };
  }
  return { state: s, events };
}

// ---------------------------------------------------------------------------------------------------------
// Who acts

export type Actor =
  | { readonly kind: "notStarted" }
  | { readonly kind: "gameOver"; readonly winner: PlayerId | null }
  | { readonly kind: "declareAttackers"; readonly player: PlayerId }
  | { readonly kind: "declareBlockers"; readonly player: PlayerId }
  | { readonly kind: "cleanup"; readonly player: PlayerId }
  | { readonly kind: "resolving"; readonly object: StackObject }
  | { readonly kind: "orderTriggers"; readonly players: readonly PlayerId[] }
  | { readonly kind: "stackTriggers" }
  | { readonly kind: "priority"; readonly player: PlayerId };

/** Who the table is waiting on right now, for the UI ("stackTriggers" and "resolving" are the engine's turn). */
export function whoActs(state: TurnState): Actor {
  if (state.gameOver) return { kind: "gameOver", winner: state.winner };
  if (state.turn.number === 0) return { kind: "notStarted" };
  const a = state.awaiting;
  if (a?.kind === "declareAttackers") return { kind: "declareAttackers", player: a.player };
  if (a?.kind === "declareBlockers") return { kind: "declareBlockers", player: a.players[0] as PlayerId };
  if (a?.kind === "cleanup") return { kind: "cleanup", player: a.player };
  if (a?.kind === "resolving") return { kind: "resolving", object: a.object };
  if (state.pendingTriggers.length > 0) {
    const players = triggerOrderNeeded(state);
    return players.length > 0 ? { kind: "orderTriggers", players } : { kind: "stackTriggers" };
  }
  return { kind: "priority", player: state.priority ?? (firstToAct(state) as PlayerId) };
}

/** CR 506.2: the defending players of the current combat. */
export function defendingPlayers(state: TurnState): readonly PlayerId[] {
  return state.turn.combat?.defenders ?? [];
}

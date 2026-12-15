/**
 * Priority, the stack and the choices inside a turn: passing (CR 117.3d, 117.4), casting and activating with
 * timing enforced, resolving (CR 405.5, 608.2b), countering (CR 701.6a), triggered abilities in APNAP order
 * (CR 603.3b), attack/block declarations (CR 508.1, 509.1), cleanup (CR 514) and players leaving (CR 800.4).
 */
import { enforce, TurnRuleError } from "./errors.ts";
import { apnapOrder, firstToAct, inApnapOrder, isInGame, livingPlayers, nextPlayerAfter } from "./order.ts";
import { endStepAndAdvance, givePriority, newId, withTurn } from "./steps.ts";
import {
  type AbilityTiming,
  activationKey,
  canActivate,
  canCastNow,
  canPlayLand,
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
  if (state.stack.length > 0) return resolveInto(state, events, ctx);
  return endStepAndAdvance(state, events, ctx);
}

/** CR 117.3d: `player` passes priority. */
export function passPriority(state: TurnState, player: PlayerId, ctx: TurnContext = {}): TurnResult {
  assertLive(state);
  assertNoChoicePending(state);
  if (state.priority !== player) throw new TurnRuleError(`${player} doesn't have priority`, "117.3d");
  const events: TurnEvent[] = [];
  const passed = [...state.passed, player];
  let s: TurnState = { ...state, passed };
  if (livingPlayers(s).every((p) => passed.includes(p))) {
    s = allPassed(s, events, ctx);
  } else {
    const next = nextPlayerAfter(s, player) as PlayerId;
    events.push({ type: "priority", player: next });
    s = { ...s, priority: next };
  }
  return { state: s, events };
}

function resolveInto(state: TurnState, events: TurnEvent[], ctx: TurnContext): TurnState {
  const top = state.stack[state.stack.length - 1] as StackObject;
  const rest = state.stack.slice(0, -1);
  const legal = ctx.isTargetLegal;
  const illegal: TargetRef[] = legal ? top.targets.filter((t) => !legal(t, top)) : [];
  if (top.targets.length > 0 && illegal.length === top.targets.length)
    events.push({ type: "fizzle", object: top });
  else events.push({ type: "resolve", object: top, illegalTargets: illegal });
  // CR 117.3b: the active player (or, if they left, the next player: CR 800.4j) receives priority.
  return givePriority({ ...state, stack: rest }, events);
}

/**
 * CR 405.5, 608: resolves the top object now. passPriority calls this when all players pass; the engine may
 * call it directly for an agreed "resolve now". The engine applies the effect from the returned event.
 */
export function resolveTop(state: TurnState, ctx: TurnContext = {}): TurnResult {
  assertLive(state);
  assertNoChoicePending(state);
  if (state.stack.length === 0) throw new TurnRuleError("The stack is empty", "405.5");
  const events: TurnEvent[] = [];
  return { state: resolveInto(state, events, ctx), events };
}

/** CR 701.6a: counters a spell or ability, removing it from the stack (priority is unchanged). */
export function counterObject(state: TurnState, objectId: string): TurnResult {
  const object = state.stack.find((o) => o.id === objectId);
  if (!object) throw new TurnRuleError(`${objectId} is not on the stack`, "701.6a");
  return {
    state: { ...state, stack: state.stack.filter((o) => o.id !== objectId) },
    events: [{ type: "countered", object }],
  };
}

export function topOfStack(state: TurnState): StackObject | null {
  return state.stack[state.stack.length - 1] ?? null;
}

// ---------------------------------------------------------------------------------------------------------
// Putting things on the stack

/**
 * CR 405.1, 117.3c: puts a spell or activated ability on the stack for a player who has priority; they get
 * priority again. No timing check beyond priority: use castSpell / activateAbility for that.
 */
export function pushToStack(state: TurnState, input: NewStackObject): TurnResult {
  assertLive(state);
  assertNoChoicePending(state);
  if (!isInGame(state, input.controller))
    throw new TurnRuleError(`${input.controller} has left the game`, "800.4b");
  if (state.priority !== input.controller)
    throw new TurnRuleError(`${input.controller} doesn't have priority`, "117.1");
  const [id, s] = newId(state, "s");
  const object: StackObject = { ...input, id, owner: input.owner ?? input.controller };
  return {
    state: { ...s, stack: [...s.stack, object], passed: [] },
    events: [{ type: "pushed", object }],
  };
}

/** CR 601, 117.1a, 307.1: casts a spell after checking timing. */
export function castSpell(
  state: TurnState,
  player: PlayerId,
  timing: SpellTiming,
  input: NewStackObject,
): TurnResult {
  enforce(canCastNow(state, player, timing));
  if (input.kind !== "spell" || input.controller !== player)
    throw new TurnRuleError("A spell is cast by, and controlled by, the player casting it", "405.4");
  const r = pushToStack(state, input);
  const spellsCast = { ...r.state.turn.spellsCast, [player]: (r.state.turn.spellsCast[player] ?? 0) + 1 };
  return { state: withTurn(r.state, { spellsCast }), events: r.events };
}

/**
 * CR 602, 605, 606: activates an ability after checking timing and per-turn limits. Mana abilities (input
 * null) don't use the stack (CR 605.3b) and leave priority where it is.
 */
export function activateAbility(
  state: TurnState,
  player: PlayerId,
  ability: AbilityTiming,
  input: NewStackObject | null,
): TurnResult {
  enforce(canActivate(state, player, ability));
  const key = activationKey(ability);
  const recorded = withTurn(state, {
    activations: { ...state.turn.activations, [key]: (state.turn.activations[key] ?? 0) + 1 },
  });
  if (ability.mana) return { state: recorded, events: [] };
  if (input?.kind !== "ability" || input.controller !== player)
    throw new TurnRuleError("An activated ability is controlled by the player who activated it", "405.4");
  return pushToStack(recorded, { ...input, abilityKind: "activated" });
}

/** CR 305.1, 116.3: plays a land as a special action; the player keeps priority. */
export function playLand(state: TurnState, player: PlayerId, opts: LandOptions = {}): TurnResult {
  enforce(canPlayLand(state, player, opts));
  const landsPlayed = { ...state.turn.landsPlayed, [player]: (state.turn.landsPlayed[player] ?? 0) + 1 };
  return {
    state: { ...withTurn(state, { landsPlayed }), passed: [] },
    events: [{ type: "landPlayed", player }],
  };
}

// ---------------------------------------------------------------------------------------------------------
// Triggered abilities

/**
 * CR 603.2: abilities triggered. They wait until a player would receive priority (CR 117.5). Triggers
 * controlled by a player who left the game are dropped (CR 800.4d).
 */
export function queueTriggers(state: TurnState, triggers: readonly NewTrigger[]): TurnResult {
  let s = state;
  const added: PendingTrigger[] = [];
  for (const t of triggers) {
    if (!isInGame(s, t.controller)) continue;
    const [id, next] = newId(s, "t");
    s = next;
    added.push({ ...t, id, targets: t.targets ?? [] });
  }
  return { state: { ...s, pendingTriggers: [...s.pendingTriggers, ...added] }, events: [] };
}

/** Players who control more than one waiting trigger and so choose an order (CR 603.3b), in APNAP order. */
export function triggerOrderNeeded(state: TurnState): PlayerId[] {
  return apnapOrder(state).filter((p) => state.pendingTriggers.filter((t) => t.controller === p).length > 1);
}

/**
 * CR 603.3b, 405.3: puts waiting triggers on the stack: the active player's first (lowest), then each other
 * player's in turn order. `order[player]` lists that player's trigger ids bottom-first; missing = queue order.
 */
export function stackPendingTriggers(
  state: TurnState,
  order: Readonly<Partial<Record<PlayerId, readonly string[]>>> = {},
): TurnResult {
  assertLive(state);
  if (state.awaiting) throw new TurnRuleError("Triggers wait until a player would receive priority", "117.5");
  if (state.pendingTriggers.length === 0) return { state, events: [] };
  let s = state;
  const events: TurnEvent[] = [];
  const stack = [...s.stack];
  for (const p of apnapOrder(s)) {
    const mine = s.pendingTriggers.filter((t) => t.controller === p);
    const chosen = order[p];
    let ordered = mine;
    if (chosen) {
      const valid = chosen.length === mine.length && mine.every((t) => chosen.includes(t.id));
      if (!valid)
        throw new TurnRuleError(
          `Trigger order for ${p} must list each of their waiting triggers exactly once`,
          "603.3b",
        );
      ordered = chosen.map((id) => mine.find((t) => t.id === id) as PendingTrigger);
    }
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
  s = { ...s, stack, pendingTriggers: [], passed: [] };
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

/** CR 508.1: the active player declares attackers (a turn-based action), then gets priority (CR 117.3a). */
export function declareAttackers(state: TurnState, player: PlayerId, decl: AttackDeclaration): TurnResult {
  assertLive(state);
  const a = state.awaiting;
  if (a?.kind !== "declareAttackers") throw new TurnRuleError("Attackers aren't being declared now", "508.1");
  if (a.player !== player) throw new TurnRuleError("Only the active player declares attackers", "508.1");
  for (const d of decl.defenders) {
    if (d === player || !isInGame(state, d))
      throw new TurnRuleError(`${player} can only attack an opponent still in the game`, "506.2");
  }
  const defenders = inApnapOrder(state, decl.defenders);
  const combat = {
    attackers: defenders.length > 0,
    defenders,
    firstStrike: defenders.length > 0 && decl.firstStrike === true,
  };
  const events: TurnEvent[] = [{ type: "attackersDeclared", player, defenders }];
  const s = givePriority({ ...withTurn(state, { combat }), awaiting: null }, events);
  return { state: s, events };
}

export interface BlockDeclaration {
  /** CR 510.4: some blocking creature has first strike or double strike. */
  readonly firstStrike?: boolean;
}

/** CR 509.1, 101.4: each defending player declares blockers, in APNAP order; then the active player acts. */
export function declareBlockers(state: TurnState, player: PlayerId, decl: BlockDeclaration = {}): TurnResult {
  assertLive(state);
  const a = state.awaiting;
  if (a?.kind !== "declareBlockers") throw new TurnRuleError("Blockers aren't being declared now", "509.1");
  const first = a.players[0];
  if (first !== player)
    throw new TurnRuleError(
      `${player} can't declare blockers yet: waiting for ${first ?? "nobody"}`,
      "101.4",
    );
  const combat = state.turn.combat;
  let s = combat && decl.firstStrike ? withTurn(state, { combat: { ...combat, firstStrike: true } }) : state;
  const events: TurnEvent[] = [{ type: "blockersDeclared", player }];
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
 * CR 514.1–514.3a: the engine has discarded down to hand size and removed damage; this finishes the step.
 * If state-based actions happened or triggers wait, the active player gets priority and, once all pass with
 * an empty stack, another cleanup step begins. Otherwise the turn ends.
 */
export function finishCleanup(
  state: TurnState,
  report: CleanupReport = {},
  ctx: TurnContext = {},
): TurnResult {
  assertLive(state);
  if (state.awaiting?.kind !== "cleanup") throw new TurnRuleError("Not waiting for cleanup", "514.1");
  const events: TurnEvent[] = [{ type: "cleanupDamage", cleanup: state.turn.cleanupCount }];
  const s: TurnState = { ...state, awaiting: null };
  if (report.stateBasedActions || s.pendingTriggers.length > 0) {
    return { state: givePriority(s, events), events };
  }
  return { state: endStepAndAdvance(s, events, ctx), events };
}

// ---------------------------------------------------------------------------------------------------------
// Leaving the game

/**
 * CR 800.4: a player leaves the game (lost, conceded). Their spells and abilities leave the stack (800.4a),
 * their waiting triggers and extra turns vanish (800.4d, 800.4k), priority moves on (800.4a), a turn of theirs
 * continues without an active player (800.4j), and the last player standing wins (104.2a).
 */
export function eliminatePlayer(state: TurnState, player: PlayerId, ctx: TurnContext = {}): TurnResult {
  if (state.gameOver) throw new TurnRuleError("The game is over", "104.1");
  if (!isInGame(state, player)) throw new TurnRuleError(`${player} is not in the game`, "800.4");
  const events: TurnEvent[] = [{ type: "playerLeft", player }];
  const stack: StackObject[] = [];
  for (const o of state.stack) {
    if (o.owner === player || o.controller === player)
      events.push({ type: "removedFromStack", object: o, reason: "playerLeft" });
    else stack.push(o);
  }
  const combat = state.turn.combat;
  let s: TurnState = {
    ...state,
    eliminated: [...state.eliminated, player],
    stack,
    pendingTriggers: state.pendingTriggers.filter((t) => t.controller !== player),
    extraTurns: state.extraTurns.filter((t) => t.player !== player),
    skips: state.skips.filter((k) => k.player !== player),
    passed: state.passed.filter((p) => p !== player),
    turn: combat
      ? { ...state.turn, combat: { ...combat, defenders: combat.defenders.filter((d) => d !== player) } }
      : state.turn,
  };
  const left = livingPlayers(s);
  if (left.length <= 1) {
    const winner = left[0] ?? null;
    events.push({ type: "gameOver", winner });
    return { state: { ...s, gameOver: true, winner, priority: null, awaiting: null }, events };
  }
  const a = s.awaiting;
  if (a?.kind === "declareAttackers" && a.player === player) {
    // CR 800.4j: the turn goes on without its active player, who declares no attackers.
    s = givePriority({ ...s, awaiting: null }, events);
  } else if (a?.kind === "declareBlockers") {
    const players = a.players.filter((p) => p !== player);
    s =
      players.length > 0
        ? { ...s, awaiting: { kind: "declareBlockers", players } }
        : givePriority({ ...s, awaiting: null }, events);
  } else if (a?.kind === "cleanup" && a.player === player) {
    s = { ...s, awaiting: { ...a, discard: 0, maxHandSize: null } };
  } else if (a === null && s.priority === player) {
    if (left.every((p) => s.passed.includes(p))) s = allPassed(s, events, ctx);
    else {
      const next = nextPlayerAfter(s, player) as PlayerId;
      events.push({ type: "priority", player: next });
      s = { ...s, priority: next };
    }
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
  | { readonly kind: "orderTriggers"; readonly players: readonly PlayerId[] }
  | { readonly kind: "priority"; readonly player: PlayerId };

/** Who the table is waiting on right now, for the UI. */
export function whoActs(state: TurnState): Actor {
  if (state.gameOver) return { kind: "gameOver", winner: state.winner };
  if (state.turn.number === 0) return { kind: "notStarted" };
  const a = state.awaiting;
  if (a?.kind === "declareAttackers") return { kind: "declareAttackers", player: a.player };
  if (a?.kind === "declareBlockers") return { kind: "declareBlockers", player: a.players[0] as PlayerId };
  if (a?.kind === "cleanup") return { kind: "cleanup", player: a.player };
  if (state.pendingTriggers.length > 0)
    return {
      kind: "orderTriggers",
      players: inApnapOrder(
        state,
        state.pendingTriggers.map((t) => t.controller),
      ),
    };
  return { kind: "priority", player: state.priority ?? (firstToAct(state) as PlayerId) };
}

/** CR 506.2: the defending players of the current combat. */
export function defendingPlayers(state: TurnState): readonly PlayerId[] {
  return state.turn.combat?.defenders ?? [];
}

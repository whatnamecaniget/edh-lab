/**
 * The turn-structure state machine: creating the game, walking phases and steps (CR 500–514), starting turns
 * in turn order with extra turns and skips (CR 500.7–500.11, 103.8), and the data hooks effects use.
 */
import { createRng } from "../../sim/rng.ts";
import { TurnRuleError } from "./errors.ts";
import { emptyManaPools } from "./mana.ts";
import { firstToAct, inApnapOrder, isInGame, nextPlayerAfter } from "./order.ts";
import type {
  Awaiting,
  FirstDrawRule,
  PhaseKind,
  PlayerId,
  SkipEffect,
  SkipTarget,
  StepKind,
  TurnContext,
  TurnEvent,
  TurnInfo,
  TurnOptions,
  TurnResult,
  TurnState,
} from "./types.ts";

/** CR 500.1, 501–514: the steps of each phase, in order. */
export const PHASE_STEPS: Readonly<Record<PhaseKind, readonly StepKind[]>> = {
  beginning: ["untap", "upkeep", "draw"],
  main: ["main"],
  combat: [
    "beginCombat",
    "declareAttackers",
    "declareBlockers",
    "firstStrikeDamage",
    "combatDamage",
    "endCombat",
  ],
  ending: ["end", "cleanup"],
};

/** CR 500.1: the normal phases of a turn. */
export const NORMAL_PHASES: readonly PhaseKind[] = ["beginning", "main", "combat", "main", "ending"];

export interface CreateTurnStateOptions {
  /** Seats in clockwise order; turn order follows it (CR 103.1). 2–8 distinct ids. */
  readonly seats: readonly PlayerId[];
  /** The starting player; when missing it is chosen with a seeded random pick (CR 103.1). */
  readonly startingPlayer?: PlayerId;
  readonly seed?: number;
  readonly firstDraw?: FirstDrawRule;
  /** CR 402.2: seven unless the pod plays otherwise. */
  readonly maxHandSize?: number;
}

function blankTurn(active: PlayerId): TurnInfo {
  return {
    number: 0,
    active,
    extra: false,
    phases: NORMAL_PHASES,
    phaseIndex: NORMAL_PHASES.length - 1,
    step: "cleanup",
    landsPlayed: {},
    extraLandDrops: {},
    spellsCast: {},
    activations: {},
    combat: null,
    cleanupCount: 0,
  };
}

/** A new game, before the first turn. Call startGame to begin it. */
export function createTurnState(opts: CreateTurnStateOptions): TurnState {
  const seats = [...opts.seats];
  if (seats.length < 2) throw new TurnRuleError("A game needs at least two players", "102.1");
  if (new Set(seats).size !== seats.length) throw new TurnRuleError("Seat ids must be distinct", "102.1");
  let starting = opts.startingPlayer;
  if (starting === undefined) starting = seats[createRng(opts.seed ?? 0).int(seats.length)] as PlayerId;
  if (!seats.includes(starting)) throw new TurnRuleError(`${starting} is not seated`, "103.1");
  const options: TurnOptions = {
    firstDraw: opts.firstDraw ?? "auto",
    defaultMaxHandSize: opts.maxHandSize ?? 7,
  };
  return {
    v: 1,
    seats,
    startingPlayer: starting,
    eliminated: [],
    gameOver: false,
    winner: null,
    turn: blankTurn(starting),
    lastNaturalTurn: null,
    turnsTaken: {},
    priority: null,
    passed: [],
    stack: [],
    pendingTriggers: [],
    awaiting: null,
    extraTurns: [],
    skips: [],
    manaPools: {},
    manaRetention: {},
    maxHandSize: {},
    nextId: 1,
    options,
  };
}

/** CR 103.8: the starting player takes their first turn. Runs untap and stops in upkeep with priority. */
export function startGame(state: TurnState, ctx: TurnContext = {}): TurnResult {
  if (state.turn.number !== 0) throw new TurnRuleError("The game has already started", "103.8");
  const events: TurnEvent[] = [{ type: "gameStart", startingPlayer: state.startingPlayer }];
  const s = beginNextTurn(state, events, ctx);
  return { state: s, events };
}

// ---------------------------------------------------------------------------------------------------------
// Positions

export function currentPhase(state: TurnState): PhaseKind {
  return state.turn.phases[state.turn.phaseIndex] ?? "ending";
}

/** CR 505.1a: only the first main phase of the turn is the precombat main phase. */
export function isPrecombatMain(state: TurnState): boolean {
  const { phases, phaseIndex } = state.turn;
  return phases[phaseIndex] === "main" && !phases.slice(0, phaseIndex).includes("main");
}

export function isMainPhase(state: TurnState): boolean {
  return currentPhase(state) === "main";
}

export interface StepInfo {
  readonly turn: number;
  readonly active: PlayerId;
  readonly extra: boolean;
  readonly phase: PhaseKind;
  readonly step: StepKind;
  readonly precombatMain: boolean;
}

export function currentStep(state: TurnState): StepInfo {
  return {
    turn: state.turn.number,
    active: state.turn.active,
    extra: state.turn.extra,
    phase: currentPhase(state),
    step: state.turn.step,
    precombatMain: isPrecombatMain(state),
  };
}

// ---------------------------------------------------------------------------------------------------------
// Skips

function skipMatches(skip: SkipEffect, player: PlayerId, what: SkipTarget): boolean {
  return skip.player === player && skip.what === what;
}

/** CR 500.11: if a skip effect applies to this step/phase/turn, use it up and say so. */
function consumeSkip(
  state: TurnState,
  player: PlayerId,
  what: SkipTarget,
  events: TurnEvent[],
): TurnState | null {
  const skip = state.skips.find((k) => skipMatches(k, player, what));
  if (!skip) return null;
  events.push({ type: "skipped", what, player, rule: "500.11" });
  if (skip.uses === "always") return state;
  const skips =
    skip.uses <= 1
      ? state.skips.filter((k) => k !== skip)
      : state.skips.map((k) => (k === skip ? { ...k, uses: (skip.uses as number) - 1 } : k));
  return { ...state, skips };
}

/** CR 103.8a/103.8c (or a house rule): whether this draw step is skipped as the starting player's first. */
function firstDrawSkipRule(state: TurnState): string | null {
  if (state.turn.number !== 1 || state.turn.active !== state.startingPlayer) return null;
  const twoPlayer = state.seats.length === 2;
  switch (state.options.firstDraw) {
    case "auto":
      return twoPlayer ? "103.8a" : null;
    case "startingPlayerSkips":
      return twoPlayer ? "103.8a" : "house";
    case "nobodySkips":
      return null;
  }
}

/** Steps the rules themselves leave out (CR 508.8, 510.4). */
function ruleSkipsStep(state: TurnState, step: StepKind): boolean {
  const combat = state.turn.combat;
  if (step === "declareBlockers" || step === "combatDamage") return !combat?.attackers;
  if (step === "firstStrikeDamage") return !combat?.attackers || !combat.firstStrike;
  return false;
}

// ---------------------------------------------------------------------------------------------------------
// Walking the turn

function withTurn(state: TurnState, patch: Partial<TurnInfo>): TurnState {
  return { ...state, turn: { ...state.turn, ...patch } };
}

function givePriority(state: TurnState, events: TurnEvent[]): TurnState {
  const p = firstToAct(state);
  if (p === null) return { ...state, priority: null, passed: [] };
  events.push({ type: "priority", player: p });
  return { ...state, priority: p, passed: [] };
}

function maxHandSizeOf(state: TurnState, player: PlayerId): number | null {
  const own = state.maxHandSize[player];
  return own === undefined ? state.options.defaultMaxHandSize : own;
}

/**
 * Enters a step: start event, turn-based actions, then priority or a pending choice. Returns whether the
 * machine must stop here (someone gets priority or a choice is awaited) or run straight on (untap).
 */
function enterStep(
  state: TurnState,
  phaseIndex: number,
  step: StepKind,
  events: TurnEvent[],
  ctx: TurnContext,
): { state: TurnState; stop: boolean } {
  let s = withTurn(state, { phaseIndex, step });
  const active = s.turn.active;
  const here = isInGame(s, active);
  const phase = currentPhase(s);
  events.push(
    step === "main"
      ? { type: "stepStart", phase, step, player: active, precombatMain: isPrecombatMain(s) }
      : { type: "stepStart", phase, step, player: active },
  );
  switch (step) {
    case "untap":
      if (here) events.push({ type: "untap", player: active });
      return { state: s, stop: false };
    case "draw":
      if (here) events.push({ type: "draw", player: active });
      return { state: givePriority(s, events), stop: true };
    case "beginCombat":
      s = withTurn(s, { combat: { attackers: false, defenders: [], firstStrike: false } });
      return { state: givePriority(s, events), stop: true };
    case "declareAttackers":
      if (!here) return { state: givePriority(s, events), stop: true };
      return { state: { ...s, awaiting: { kind: "declareAttackers", player: active } }, stop: true };
    case "declareBlockers": {
      const players = inApnapOrder(s, s.turn.combat?.defenders ?? []);
      if (players.length === 0) return { state: givePriority(s, events), stop: true };
      return { state: { ...s, awaiting: { kind: "declareBlockers", players } }, stop: true };
    }
    case "firstStrikeDamage":
    case "combatDamage":
      events.push({ type: "combatDamage", firstStrike: step === "firstStrikeDamage" });
      return { state: givePriority(s, events), stop: true };
    case "cleanup": {
      const maxHandSize = here ? maxHandSizeOf(s, active) : null;
      const hand = ctx.handSizes?.[active];
      const discard = !here
        ? 0
        : hand === undefined
          ? null
          : maxHandSize === null
            ? 0
            : Math.max(0, hand - maxHandSize);
      const awaiting: Awaiting = { kind: "cleanup", player: active, maxHandSize, discard };
      s = withTurn(s, { cleanupCount: s.turn.cleanupCount + 1 });
      return { state: { ...s, awaiting }, stop: true };
    }
    default:
      return { state: givePriority(s, events), stop: true };
  }
}

/** CR 500.5, 511.3: what happens as the current step ends. */
function leaveStep(state: TurnState, events: TurnEvent[]): TurnState {
  events.push({ type: "stepEnd", phase: currentPhase(state), step: state.turn.step });
  let s: TurnState = { ...state, priority: null, passed: [] };
  s = emptyManaPools(s, events);
  if (s.turn.step === "endCombat") {
    events.push({ type: "combatEnd" });
    s = withTurn(s, { combat: null });
  }
  return s;
}

/**
 * From a position, finds and enters the next step that actually happens, applying rule skips and skip
 * effects; runs through steps without priority; starts the next turn when the turn is over.
 */
function runFrom(
  state: TurnState,
  phaseIndex: number,
  stepIndex: number,
  checkPhaseSkip: boolean,
  events: TurnEvent[],
  ctx: TurnContext,
): TurnState {
  let s = state;
  let pi = phaseIndex;
  let si = stepIndex;
  let checkPhase = checkPhaseSkip;
  for (let guard = 0; guard < 1000; guard++) {
    const phase = s.turn.phases[pi];
    if (phase === undefined) return beginNextTurn(s, events, ctx);
    const active = s.turn.active;
    if (checkPhase) {
      checkPhase = false;
      const skipped = consumeSkip(s, active, phase, events);
      if (skipped) {
        s = skipped;
        pi++;
        si = 0;
        checkPhase = true;
        continue;
      }
    }
    const steps = PHASE_STEPS[phase];
    const step = steps[si];
    if (step === undefined) {
      pi++;
      si = 0;
      checkPhase = true;
      continue;
    }
    if (ruleSkipsStep(s, step)) {
      si++;
      continue;
    }
    if (step === "draw") {
      const rule = firstDrawSkipRule(s);
      if (rule !== null) {
        events.push({ type: "skipped", what: "draw", player: active, rule });
        si++;
        continue;
      }
    }
    if (phase !== "main") {
      const skipped = consumeSkip(s, active, step, events);
      if (skipped) {
        s = skipped;
        si++;
        continue;
      }
    }
    const entered = enterStep(s, pi, step, events, ctx);
    s = entered.state;
    if (entered.stop) return s;
    s = leaveStep(s, events);
    si++;
  }
  throw new TurnRuleError("Turn structure did not settle (endless skips?)", "500.11");
}

/** Picks who takes the next turn: extra turns first, most recent first (CR 500.7); else the next seat. */
function beginNextTurn(state: TurnState, events: TurnEvent[], ctx: TurnContext): TurnState {
  let s = state;
  for (let guard = 0; guard < 1000; guard++) {
    let player: PlayerId;
    let extra = false;
    const last = s.extraTurns[s.extraTurns.length - 1];
    if (last) {
      s = { ...s, extraTurns: s.extraTurns.slice(0, -1) };
      // CR 800.4k: a turn of a player who left doesn't begin.
      if (!isInGame(s, last.player)) continue;
      player = last.player;
      extra = true;
    } else {
      const prev = s.lastNaturalTurn;
      const next =
        prev === null
          ? isInGame(s, s.startingPlayer)
            ? s.startingPlayer
            : nextPlayerAfter(s, s.startingPlayer)
          : nextPlayerAfter(s, prev);
      if (next === null) return s;
      player = next;
      s = { ...s, lastNaturalTurn: player };
    }
    const skipped = consumeSkip(s, player, "turn", events);
    if (skipped) {
      s = skipped;
      continue;
    }
    const number = s.turn.number + 1;
    s = {
      ...s,
      turn: { ...blankTurn(player), number, extra, phaseIndex: 0, step: "untap" },
      turnsTaken: { ...s.turnsTaken, [player]: (s.turnsTaken[player] ?? 0) + 1 },
      priority: null,
      passed: [],
      awaiting: null,
    };
    events.push({ type: "turnStart", turn: number, player, extra });
    return runFrom(s, 0, 0, true, events, ctx);
  }
  throw new TurnRuleError("No player can take a turn (every turn skipped?)", "500.11");
}

/**
 * CR 500.2, 500.3: ends the current step and moves on. Internal callers have checked that the stack is empty
 * and every player passed (or the step had no priority). `again` re-enters the same step (CR 514.3a).
 */
export function endStepAndAdvance(state: TurnState, events: TurnEvent[], ctx: TurnContext): TurnState {
  const again = state.turn.step === "cleanup" && state.priority !== null;
  const s = leaveStep({ ...state, awaiting: null }, events);
  const steps = PHASE_STEPS[currentPhase(s)];
  const si = steps.indexOf(s.turn.step);
  return runFrom(s, s.turn.phaseIndex, again ? si : si + 1, false, events, ctx);
}

/**
 * Ends the current step on demand (e.g. the table agreed to move on, or a "resolve manually" flow).
 * Refused while anything is on the stack, a choice is awaited, or triggers wait (CR 500.2, 117.5).
 */
export function advanceStep(state: TurnState, ctx: TurnContext = {}): TurnResult {
  if (state.gameOver) throw new TurnRuleError("The game is over", "104.1");
  if (state.turn.number === 0) throw new TurnRuleError("The game hasn't started", "103.8");
  if (state.stack.length > 0)
    throw new TurnRuleError("A step can't end while the stack isn't empty", "500.2");
  if (state.awaiting) throw new TurnRuleError(`Waiting for ${state.awaiting.kind}`, "117.2c");
  if (state.pendingTriggers.length > 0)
    throw new TurnRuleError("Waiting triggered abilities must go on the stack first", "117.5");
  const events: TurnEvent[] = [];
  const s = endStepAndAdvance(state, events, ctx);
  return { state: s, events };
}

// ---------------------------------------------------------------------------------------------------------
// Data hooks for effects

function newId(state: TurnState, prefix: string): [string, TurnState] {
  return [`${prefix}${state.nextId}`, { ...state, nextId: state.nextId + 1 }];
}

/**
 * CR 500.7: "take an extra turn after this one". Several players at once are added one at a time in APNAP
 * order, and the most recently added is taken first.
 */
export function addExtraTurn(
  state: TurnState,
  players: PlayerId | readonly PlayerId[],
  source?: string,
): TurnState {
  const list = typeof players === "string" ? [players] : inApnapOrder(state, players);
  let s = state;
  for (const player of list) {
    if (!isInGame(s, player)) continue;
    const [id, next] = newId(s, "x");
    s = { ...next, extraTurns: [...next.extraTurns, source ? { id, player, source } : { id, player }] };
  }
  return s;
}

/** CR 500.8: adds phases directly after the current phase; the most recently added comes first. */
export function addExtraPhases(state: TurnState, phases: readonly PhaseKind[]): TurnState {
  const { phases: now, phaseIndex } = state.turn;
  const next = [...now.slice(0, phaseIndex + 1), ...phases, ...now.slice(phaseIndex + 1)];
  return withTurn(state, { phases: next });
}

/** CR 500.11: registers a skip effect ("skip your next untap step", Necropotence's "skip your draw step"). */
export function addSkip(state: TurnState, skip: Omit<SkipEffect, "id">): TurnState {
  if (skip.uses !== "always" && (!Number.isInteger(skip.uses) || skip.uses < 1))
    throw new TurnRuleError("A skip must apply at least once", "500.11");
  if (skip.what === "turn" && skip.uses === "always")
    throw new TurnRuleError("An always-on turn skip would stop the game", "500.11");
  const [id, s] = newId(state, "k");
  return { ...s, skips: [...s.skips, { ...skip, id }] };
}

export function removeSkip(state: TurnState, id: string): TurnState {
  return { ...state, skips: state.skips.filter((k) => k.id !== id) };
}

/** CR 305.2: "you may play an additional land this turn" (one-shot; continuous ones go in canPlayLand). */
export function grantExtraLandDrop(state: TurnState, player: PlayerId, count = 1): TurnState {
  const now = state.turn.extraLandDrops[player] ?? 0;
  return withTurn(state, { extraLandDrops: { ...state.turn.extraLandDrops, [player]: now + count } });
}

/** CR 402.2: a player's maximum hand size; null = no maximum hand size. */
export function setMaxHandSize(state: TurnState, player: PlayerId, size: number | null): TurnState {
  return { ...state, maxHandSize: { ...state.maxHandSize, [player]: size } };
}

/** CR 508.8: creatures put onto the battlefield attacking count as attackers for skipping purposes. */
export function markAttacking(state: TurnState, defenders: readonly PlayerId[]): TurnState {
  const combat = state.turn.combat;
  if (!combat) throw new TurnRuleError("Not in combat", "506.1");
  const all = inApnapOrder(state, [...combat.defenders, ...defenders]);
  return withTurn(state, { combat: { ...combat, attackers: true, defenders: all } });
}

/** CR 510.4: whether some attacking or blocking creature has first strike or double strike. */
export function setCombatFirstStrike(state: TurnState, firstStrike: boolean): TurnState {
  const combat = state.turn.combat;
  if (!combat) throw new TurnRuleError("Not in combat", "506.1");
  return withTurn(state, { combat: { ...combat, firstStrike } });
}

export { givePriority, newId, withTurn };

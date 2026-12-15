/**
 * Timing legality (CR 117.1, 304.1, 305, 307.1, 602.5, 605.3, 606.3, 702.8, 702.61): who may cast, play a land
 * or activate right now. Queries only; the matching transitions in priority.ts enforce the same verdicts.
 */
import { malformed, no, OK } from "./errors.ts";
import { isInGame } from "./order.ts";
import { isMainPhase } from "./steps.ts";
import type { PlayerId, Speed, TurnState, Verdict } from "./types.ts";
import { checkCount, checkId, isRecord, own } from "./validate.ts";

/** How a spell may be cast. "instant" covers instants, flash and "as though it had flash" effects. */
export interface SpellTiming {
  readonly speed: Speed;
}

/** How an activated ability may be activated. */
export interface AbilityTiming {
  /** "sorcery" for "Activate only as a sorcery" (CR 602.5d), equip, and the like. */
  readonly speed: Speed;
  /** The permanent (or card) whose ability it is. */
  readonly source: string;
  /** Tells abilities of one source apart, for per-turn limits. Defaults to "ability". */
  readonly key?: string;
  /** CR 605: mana abilities don't use the stack and ignore split second. */
  readonly mana?: boolean;
  /** CR 606.3: a loyalty ability (sorcery timing, one loyalty activation per permanent per turn). */
  readonly loyalty?: boolean;
  /** CR 602.5b: "Activate only once each turn" = 1. */
  readonly maxPerTurn?: number;
}

function checkSpeed(x: unknown): Speed {
  if (x !== "instant" && x !== "sorcery") malformed("speed must be instant or sorcery");
  return x;
}

export function checkSpellTiming(x: unknown): SpellTiming {
  if (!isRecord(x)) malformed("spell timing must be an object");
  return { speed: checkSpeed(x.speed) };
}

export function checkAbilityTiming(x: unknown): AbilityTiming {
  if (!isRecord(x)) malformed("ability timing must be an object");
  const out: { -readonly [K in keyof AbilityTiming]: AbilityTiming[K] } = {
    speed: checkSpeed(x.speed),
    source: checkId(x.source, "source"),
  };
  if (x.key !== undefined) out.key = checkId(x.key, "key");
  for (const k of ["mana", "loyalty"] as const) {
    if (x[k] === undefined) continue;
    if (typeof x[k] !== "boolean") malformed(`${k} must be true or false`);
    out[k] = x[k];
  }
  if (x.maxPerTurn !== undefined) out.maxPerTurn = checkCount(x.maxPerTurn, "maxPerTurn", 1);
  return out;
}

export function checkLandOptions(x: unknown): LandOptions {
  if (x === undefined) return {};
  if (!isRecord(x)) malformed("land options must be an object");
  return x.landsPerTurn === undefined ? {} : { landsPerTurn: checkCount(x.landsPerTurn, "landsPerTurn") };
}

export function activationKey(ability: AbilityTiming): string {
  return ability.loyalty ? `${ability.source}#loyalty` : `${ability.source}#${ability.key ?? "ability"}`;
}

/** The checks shared by every action that needs priority. */
export function priorityGate(state: TurnState, player: PlayerId): Verdict {
  checkId(player, "player");
  if (!state.seats.includes(player)) malformed(`${player} is not seated at this table`);
  if (state.gameOver) return no("The game is over", "104.1");
  if (state.turn.number === 0) return no("The game hasn't started", "103.8");
  if (!isInGame(state, player)) return no(`${player} has left the game`, "800.4a");
  const a = state.awaiting;
  if (a?.kind === "declareAttackers") return no("Attackers are being declared", "508.1");
  if (a?.kind === "declareBlockers") return no("Blockers are being declared", "509.1");
  if (a?.kind === "cleanup") return no("Nobody gets priority during cleanup", "514.3");
  if (a?.kind === "resolving") return no("Nobody has priority while a spell or ability resolves", "117.2e");
  if (state.pendingTriggers.length > 0)
    return no("Waiting triggered abilities must go on the stack first", "117.5");
  if (state.priority === null) return no("Nobody has priority in the untap step", "502.4");
  if (state.priority !== player) return no(`${player} doesn't have priority`, "117.1");
  return OK;
}

function splitSecondOnStack(state: TurnState): boolean {
  return state.stack.some((o) => o.splitSecond === true);
}

/** Sorcery timing: own turn, main phase, empty stack (CR 307.1, 117.1a). Priority is checked separately. */
function sorceryTiming(state: TurnState, player: PlayerId, rule: string, what: string): Verdict {
  if (state.turn.active !== player) return no(`${what} only during a main phase of your own turn`, rule);
  if (!isMainPhase(state)) return no(`${what} only during a main phase`, rule);
  if (state.stack.length > 0) return no(`${what} only while the stack is empty`, rule);
  return OK;
}

/** CR 117.1a, 304.1, 307.1, 702.8a, 702.61a: can `player` cast a spell of this timing now? */
export function canCastNow(state: TurnState, player: PlayerId, timing: SpellTiming): Verdict {
  const spell = checkSpellTiming(timing);
  const gate = priorityGate(state, player);
  if (!gate.ok) return gate;
  if (splitSecondOnStack(state)) return no("A spell with split second is on the stack", "702.61a");
  if (spell.speed === "sorcery")
    return sorceryTiming(state, player, "307.1", "Sorcery-speed spells can be cast");
  return OK;
}

export interface LandOptions {
  /** CR 305.2: lands the player may play each turn from continuous effects (Exploration: 2). Default 1. */
  readonly landsPerTurn?: number;
}

/** CR 305.1, 305.2, 505.6b: can `player` play a land now? (Special action: split second doesn't stop it.) */
export function canPlayLand(state: TurnState, player: PlayerId, options?: LandOptions): Verdict {
  const opts = checkLandOptions(options);
  const gate = priorityGate(state, player);
  if (!gate.ok) return gate;
  const timing = sorceryTiming(state, player, "305.1", "Lands can be played");
  if (!timing.ok) return timing;
  const allowed = (opts.landsPerTurn ?? 1) + (own(state.turn.extraLandDrops, player) ?? 0);
  const played = own(state.turn.landsPlayed, player) ?? 0;
  if (played >= allowed)
    return no(`${player} has already played ${played} of ${allowed} land(s) this turn`, "305.2");
  return OK;
}

/** CR 117.1b, 602.5, 605.3a, 606.3, 702.61: can `player` activate this ability now? */
export function canActivate(state: TurnState, player: PlayerId, timing: AbilityTiming): Verdict {
  const ability = checkAbilityTiming(timing);
  const gate = priorityGate(state, player);
  if (!gate.ok) return gate;
  if (ability.mana) return OK;
  if (splitSecondOnStack(state)) return no("A spell with split second is on the stack", "702.61a");
  const used = own(state.turn.activations, activationKey(ability)) ?? 0;
  if (ability.loyalty) {
    const t = sorceryTiming(state, player, "606.3", "Loyalty abilities can be activated");
    if (!t.ok) return t;
    if (used > 0) return no("A loyalty ability of this permanent was already activated this turn", "606.3");
    return OK;
  }
  if (ability.speed === "sorcery") {
    const t = sorceryTiming(state, player, "602.5d", "This ability can be activated");
    if (!t.ok) return t;
  }
  if (ability.maxPerTurn !== undefined && used >= ability.maxPerTurn)
    return no(`This ability can be activated only ${ability.maxPerTurn} time(s) each turn`, "602.5b");
  return OK;
}

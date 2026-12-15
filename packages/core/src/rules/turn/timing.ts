/**
 * Timing legality (CR 117.1, 304.1, 305, 307.1, 602.5, 605.3, 606.3, 702.8, 702.61): who may cast, play a land
 * or activate right now. Queries only; the matching transitions in priority.ts enforce the same verdicts.
 *
 * Inputs come in two kinds: Player…Action is what a player sends (which object, targets, choices) and may come
 * from a relayed message; Engine…Facts is what the engine knows about the card or permanent (speed, kind of
 * ability, limits, owner) and must never be taken from a message.
 */
import { malformed, no, OK } from "./errors.ts";
import { isInGame } from "./order.ts";
import { isMainPhase } from "./steps.ts";
import type { JsonValue, PlayerId, Speed, TargetRef, TurnState, Verdict } from "./types.ts";
import { checkCount, checkId, checkPayload, checkTargets, isRecord, own } from "./validate.ts";

/** [player] What a player sends to cast a spell or activate an ability: the object, targets and choices. */
export interface PlayerStackAction {
  /** The card or permanent id. The engine checks the player may use it. */
  readonly source: string;
  readonly targets?: readonly TargetRef[];
  /** Modes, X and other choices made while casting/activating. */
  readonly payload?: { readonly [k: string]: JsonValue };
}

/** [engine] How a spell may be cast. "instant" covers instants, flash and "as though it had flash" effects. */
export interface SpellTiming {
  readonly speed: Speed;
}

/** [engine] What the engine knows about a spell being cast (from its card, never from the message). */
export interface EngineSpellFacts extends SpellTiming {
  readonly name: string;
  /** CR 112.2: the card's owner when it isn't the caster (a stolen card). */
  readonly owner?: PlayerId;
  readonly oracleId?: string;
  /** CR 702.61a */
  readonly splitSecond?: boolean;
}

/** [engine] What the engine knows about an activated ability (from the permanent, never from the message). */
export type EngineAbilityFacts =
  /** CR 605: no stack, ignores split second; recorded only when it has a per-turn limit. */
  | { readonly kind: "mana"; readonly key?: string; readonly maxPerTurn?: number }
  /** CR 606.3: sorcery timing, one loyalty activation per permanent per turn. */
  | { readonly kind: "loyalty"; readonly name: string }
  /** CR 602: "sorcery" for "Activate only as a sorcery" (602.5d); maxPerTurn for "only once each turn" (602.5b). */
  | {
      readonly kind: "activated";
      readonly speed: Speed;
      readonly name: string;
      readonly key?: string;
      readonly maxPerTurn?: number;
    };

/** [engine] Continuous effects on land drops. */
export interface EngineLandFacts {
  /** CR 305.2: lands the player may play each turn (Exploration: 2). Default 1, at most 20. */
  readonly landsPerTurn?: number;
}

function checkSpeed(x: unknown): Speed {
  if (x !== "instant" && x !== "sorcery") malformed("speed must be instant or sorcery");
  return x;
}

function optFlag(x: Record<string, unknown>, key: string): boolean | undefined {
  const v = x[key];
  if (v !== undefined && typeof v !== "boolean") malformed(`${key} must be true or false`);
  return v as boolean | undefined;
}

export function checkSpellTiming(x: unknown): SpellTiming {
  if (!isRecord(x)) malformed("spell timing must be an object");
  return { speed: checkSpeed(x.speed) };
}

export function checkPlayerAction(x: unknown): PlayerStackAction {
  if (!isRecord(x)) malformed("action must be an object");
  const out: { -readonly [K in keyof PlayerStackAction]: PlayerStackAction[K] } = {
    source: checkId(x.source, "source"),
    targets: checkTargets(x.targets),
  };
  if (x.payload !== undefined) out.payload = checkPayload(x.payload);
  return out;
}

export function checkSpellFacts(x: unknown): EngineSpellFacts {
  if (!isRecord(x)) malformed("spell facts must be an object");
  if (typeof x.name !== "string" || x.name.length > 200) malformed("name must be a string");
  const out: { -readonly [K in keyof EngineSpellFacts]: EngineSpellFacts[K] } = {
    speed: checkSpeed(x.speed),
    name: x.name,
  };
  if (x.owner !== undefined) out.owner = checkId(x.owner, "owner");
  if (x.oracleId !== undefined) out.oracleId = checkId(x.oracleId, "oracleId");
  const ss = optFlag(x, "splitSecond");
  if (ss !== undefined) out.splitSecond = ss;
  return out;
}

export function checkAbilityFacts(x: unknown): EngineAbilityFacts {
  if (!isRecord(x)) malformed("ability facts must be an object");
  const key = x.key === undefined ? undefined : checkId(x.key, "key");
  const max = x.maxPerTurn === undefined ? undefined : checkCount(x.maxPerTurn, "maxPerTurn", 1, 100);
  const name = (): string => {
    if (typeof x.name !== "string" || x.name.length > 200) malformed("name must be a string");
    return x.name;
  };
  if (x.kind === "mana") {
    if (x.loyalty !== undefined || x.speed !== undefined) malformed("a mana ability has no speed or loyalty");
    return {
      kind: "mana",
      ...(key !== undefined ? { key } : {}),
      ...(max !== undefined ? { maxPerTurn: max } : {}),
    };
  }
  if (x.kind === "loyalty") {
    if (key !== undefined || max !== undefined)
      malformed("a loyalty ability has its own once-per-turn limit");
    return { kind: "loyalty", name: name() };
  }
  if (x.kind === "activated")
    return {
      kind: "activated",
      speed: checkSpeed(x.speed),
      name: name(),
      ...(key !== undefined ? { key } : {}),
      ...(max !== undefined ? { maxPerTurn: max } : {}),
    };
  return malformed("ability kind must be mana, loyalty or activated");
}

export function checkLandFacts(x: unknown): EngineLandFacts {
  if (x === undefined) return {};
  if (!isRecord(x)) malformed("land facts must be an object");
  return x.landsPerTurn === undefined
    ? {}
    : { landsPerTurn: checkCount(x.landsPerTurn, "landsPerTurn", 0, 20) };
}

/** The per-turn activation record key, or null for abilities with no per-turn limit (never recorded). */
export function activationKey(source: string, facts: EngineAbilityFacts): string | null {
  if (facts.kind === "loyalty") return `${source}#loyalty`;
  if (facts.maxPerTurn === undefined) return null;
  return `${source}#${facts.key ?? "ability"}`;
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

export function splitSecondOnStack(state: TurnState): boolean {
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

/** CR 305.1, 305.2, 505.6b: can `player` play a land now? (Special action: split second doesn't stop it.) */
export function canPlayLand(state: TurnState, player: PlayerId, facts?: EngineLandFacts): Verdict {
  const opts = checkLandFacts(facts);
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

/** CR 117.1b, 602.5, 605.3a, 606.3, 702.61: can `player` activate this ability of `source` now? */
export function canActivate(
  state: TurnState,
  player: PlayerId,
  source: string,
  abilityFacts: EngineAbilityFacts,
): Verdict {
  const src = checkId(source, "source");
  const facts = checkAbilityFacts(abilityFacts);
  const gate = priorityGate(state, player);
  if (!gate.ok) return gate;
  const key = activationKey(src, facts);
  const used = key === null ? 0 : (own(state.turn.activations, key) ?? 0);
  if (facts.kind !== "mana" && splitSecondOnStack(state))
    return no("A spell with split second is on the stack", "702.61a");
  if (facts.kind === "loyalty") {
    const t = sorceryTiming(state, player, "606.3", "Loyalty abilities can be activated");
    if (!t.ok) return t;
    if (used > 0) return no("A loyalty ability of this permanent was already activated this turn", "606.3");
    return OK;
  }
  if (facts.kind === "activated" && facts.speed === "sorcery") {
    const t = sorceryTiming(state, player, "602.5d", "This ability can be activated");
    if (!t.ok) return t;
  }
  if (facts.maxPerTurn !== undefined && used >= facts.maxPerTurn)
    return no(`This ability can be activated only ${facts.maxPerTurn} time(s) each turn`, "602.5b");
  return OK;
}

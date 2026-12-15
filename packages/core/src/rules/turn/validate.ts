/**
 * Shape checks for everything that crosses the module boundary. State and actions arrive over the pod relay,
 * so nothing is trusted: bad shapes become TurnRuleError, never TypeError, and no input can create mana,
 * corrupt JSON (NaN, Infinity) or reach Object.prototype through a player id.
 */
import { malformed, TurnRuleError } from "./errors.ts";
import type {
  JsonValue,
  ManaAmounts,
  ManaSymbol,
  NewStackObject,
  NewTrigger,
  PlayerId,
  TargetRef,
  TurnContext,
  TurnState,
} from "./types.ts";

export const MANA_KEYS: readonly ManaSymbol[] = ["W", "U", "B", "R", "G", "C"];
const MAX_COUNT = 1_000_000;
const MAX_ID = 200;
const RESERVED_IDS = new Set(["__proto__", "constructor", "prototype"]);

export function isRecord(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}

/** Own-property read of a record keyed by player or object id (never the prototype chain). */
export function own<T>(rec: Readonly<Record<string, T>>, key: string): T | undefined {
  return Object.hasOwn(rec, key) ? rec[key] : undefined;
}

/** A whole, finite, non-negative number (at most a million). */
export function checkCount(x: unknown, what: string, min = 0): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < min || x > MAX_COUNT)
    malformed(`${what} must be a whole number from ${min} to ${MAX_COUNT}`);
  return x;
}

export function checkId(x: unknown, what: string): string {
  if (typeof x !== "string" || x.length === 0 || x.length > MAX_ID)
    malformed(`${what} must be a short non-empty string`);
  if (RESERVED_IDS.has(x)) malformed(`${what} can't be "${x}"`);
  return x;
}

function optString(x: unknown, what: string): string | undefined {
  if (x === undefined) return undefined;
  if (typeof x !== "string" || x.length > 1000) malformed(`${what} must be a string`);
  return x;
}

function optBool(x: unknown, what: string): boolean | undefined {
  if (x === undefined) return undefined;
  if (typeof x !== "boolean") malformed(`${what} must be true or false`);
  return x;
}

export function checkStringArray(x: unknown, what: string): string[] {
  if (!Array.isArray(x) || x.length > 1000) malformed(`${what} must be a list`);
  return x.map((v, i) => checkId(v, `${what}[${i}]`));
}

/** A player seated at this table and still in the game. */
export function checkPlayer(state: TurnState, x: unknown, what = "player"): PlayerId {
  const p = checkId(x, what);
  if (!state.seats.includes(p)) malformed(`${what} ${p} is not seated at this table`);
  if (state.eliminated.includes(p)) throw new TurnRuleError(`${p} has left the game`, "800.4a");
  return p;
}

export function checkMana(x: unknown): Partial<ManaAmounts> {
  if (!isRecord(x)) malformed("mana must be an object like { G: 2 }");
  const out: { -readonly [K in ManaSymbol]?: number } = {};
  for (const k of Object.keys(x)) {
    if (!(MANA_KEYS as readonly string[]).includes(k)) malformed(`unknown mana symbol "${k}"`);
    out[k as ManaSymbol] = checkCount(x[k], `mana ${k}`);
  }
  return out;
}

function checkTarget(x: unknown, i: number): TargetRef {
  if (!isRecord(x)) malformed(`target ${i} must be an object`);
  const id = checkId(x.id, `target ${i} id`);
  if (x.kind === "player" || x.kind === "object" || x.kind === "stack") return { kind: x.kind, id };
  return malformed(`target ${i} kind must be player, object or stack`);
}

export function checkTargets(x: unknown): TargetRef[] {
  if (x === undefined) return [];
  if (!Array.isArray(x) || x.length > 100) malformed("targets must be a list");
  return x.map(checkTarget);
}

function checkJson(x: unknown, depth: number): JsonValue {
  if (depth > 32) malformed("payload is nested too deeply");
  if (x === null || typeof x === "string" || typeof x === "boolean") return x;
  if (typeof x === "number") {
    if (!Number.isFinite(x)) malformed("payload numbers must be finite");
    return x;
  }
  if (Array.isArray(x)) return x.map((v) => checkJson(v, depth + 1));
  if (isRecord(x)) return checkPayload(x, depth + 1);
  return malformed("payload must be plain JSON");
}

function checkPayload(x: unknown, depth = 0): { readonly [k: string]: JsonValue } {
  if (!isRecord(x)) malformed("payload must be an object");
  const out: Record<string, JsonValue> = {};
  for (const k of Object.keys(x)) {
    if (RESERVED_IDS.has(k)) malformed(`payload key "${k}" is not allowed`);
    out[k] = checkJson(x[k], depth);
  }
  return out;
}

/** A clean copy of a stack-object input with only known fields. */
export function checkStackInput(x: unknown): NewStackObject {
  if (!isRecord(x)) malformed("a stack object must be an object");
  if (x.kind !== "spell" && x.kind !== "ability") malformed("kind must be spell or ability");
  const abilityKind = x.abilityKind;
  if (abilityKind !== undefined && abilityKind !== "activated" && abilityKind !== "triggered")
    malformed("abilityKind must be activated or triggered");
  const out: {
    -readonly [K in keyof NewStackObject]: NewStackObject[K];
  } = {
    kind: x.kind,
    controller: checkId(x.controller, "controller"),
    source: checkId(x.source, "source"),
    name: optString(x.name, "name") ?? "",
    targets: checkTargets(x.targets),
  };
  if (abilityKind !== undefined) out.abilityKind = abilityKind;
  if (x.owner !== undefined) out.owner = checkId(x.owner, "owner");
  const oracleId = optString(x.oracleId, "oracleId");
  if (oracleId !== undefined) out.oracleId = oracleId;
  const splitSecond = optBool(x.splitSecond, "splitSecond");
  if (splitSecond !== undefined) out.splitSecond = splitSecond;
  const copy = optBool(x.copy, "copy");
  if (copy !== undefined) out.copy = copy;
  if (x.payload !== undefined) out.payload = checkPayload(x.payload);
  return out;
}

export function checkTriggerInput(x: unknown): NewTrigger {
  if (!isRecord(x)) malformed("a trigger must be an object");
  const out: { -readonly [K in keyof NewTrigger]: NewTrigger[K] } = {
    controller: checkId(x.controller, "controller"),
    source: checkId(x.source, "source"),
    name: optString(x.name, "name") ?? "",
    targets: checkTargets(x.targets),
  };
  const oracleId = optString(x.oracleId, "oracleId");
  if (oracleId !== undefined) out.oracleId = oracleId;
  if (x.payload !== undefined) out.payload = checkPayload(x.payload);
  return out;
}

export function checkCtx(x: unknown): TurnContext {
  if (x === undefined) return {};
  if (!isRecord(x)) malformed("context must be an object");
  const out: { -readonly [K in keyof TurnContext]: TurnContext[K] } = {};
  if (x.handSizes !== undefined) {
    if (!isRecord(x.handSizes)) malformed("handSizes must be an object");
    const hands: Record<string, number> = {};
    for (const k of Object.keys(x.handSizes))
      hands[checkId(k, "hand owner")] = checkCount(x.handSizes[k], "hand size");
    out.handSizes = hands;
  }
  if (x.isTargetLegal !== undefined) {
    if (typeof x.isTargetLegal !== "function") malformed("isTargetLegal must be a function");
    const fn = x.isTargetLegal as TurnContext["isTargetLegal"] & {};
    out.isTargetLegal = (t, o) => fn(t, o) === true;
  }
  return out;
}

const arr = (x: unknown): boolean => Array.isArray(x);
const rec = (x: unknown): boolean => isRecord(x);
const str = (x: unknown): boolean => typeof x === "string";
const num = (x: unknown): boolean => typeof x === "number" && Number.isFinite(x);

/** Shallow structural check of a TurnState (the relay may hand us anything). */
export function assertState(x: unknown): asserts x is TurnState {
  if (!isRecord(x) || x.v !== 1) malformed("not a turn state (v: 1)");
  const t = x.turn;
  const ok =
    Array.isArray(x.seats) &&
    x.seats.length >= 2 &&
    x.seats.every(str) &&
    str(x.startingPlayer) &&
    Array.isArray(x.eliminated) &&
    x.eliminated.every(str) &&
    typeof x.gameOver === "boolean" &&
    (x.winner === null || str(x.winner)) &&
    (x.lastNaturalTurn === null || str(x.lastNaturalTurn)) &&
    rec(x.turnsTaken) &&
    (x.priority === null || str(x.priority)) &&
    Array.isArray(x.passed) &&
    x.passed.every(str) &&
    Array.isArray(x.stack) &&
    x.stack.every(rec) &&
    Array.isArray(x.pendingTriggers) &&
    x.pendingTriggers.every(rec) &&
    rec(x.triggerOrders) &&
    (x.awaiting === null || (rec(x.awaiting) && str((x.awaiting as Record<string, unknown>).kind))) &&
    Array.isArray(x.extraTurns) &&
    x.extraTurns.every(rec) &&
    Array.isArray(x.skips) &&
    x.skips.every(rec) &&
    rec(x.manaPools) &&
    rec(x.manaRetention) &&
    rec(x.maxHandSize) &&
    num(x.nextId) &&
    rec(x.options) &&
    isRecord(t) &&
    num(t.number) &&
    str(t.active) &&
    typeof t.extra === "boolean" &&
    Array.isArray(t.phases) &&
    t.phases.every(str) &&
    num(t.phaseIndex) &&
    str(t.step) &&
    rec(t.landsPlayed) &&
    rec(t.extraLandDrops) &&
    rec(t.spellsCast) &&
    rec(t.activations) &&
    (t.combat === null || (rec(t.combat) && arr((t.combat as Record<string, unknown>).defenders))) &&
    num(t.cleanupCount);
  if (!ok) malformed("turn state has the wrong shape");
}

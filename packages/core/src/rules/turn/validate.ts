/**
 * Shape checks for everything that crosses the module boundary. State and actions arrive over the pod relay,
 * so nothing is trusted: bad shapes become TurnRuleError, never TypeError, and no input can create mana,
 * corrupt JSON (NaN, Infinity) or reach Object.prototype through a player id.
 */
import { PHASE_STEPS, PHASES, SKIP_TARGETS } from "./constants.ts";
import { EngineCallbackError, malformed, TurnRuleError } from "./errors.ts";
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
export function checkCount(x: unknown, what: string, min = 0, max = MAX_COUNT): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < min || x > max)
    malformed(`${what} must be a whole number from ${min} to ${max}`);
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

export function checkPayload(x: unknown, depth = 0): { readonly [k: string]: JsonValue } {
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
    out.isTargetLegal = (t, o) => {
      try {
        return fn(t, o) === true;
      } catch (e) {
        throw new EngineCallbackError("isTargetLegal", e);
      }
    };
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Deep TurnState check: the relay may hand us anything shaped like a state.

function bad(what: string): never {
  return malformed(`turn state: ${what}`);
}

function seatIn(seats: readonly string[], x: unknown, what: string): string {
  if (typeof x !== "string" || !seats.includes(x)) bad(`${what} must be a seat id`);
  return x;
}

function seatList(seats: readonly string[], x: unknown, what: string): void {
  if (!Array.isArray(x)) bad(`${what} must be a list`);
  for (const p of x) seatIn(seats, p, what);
  if (new Set(x).size !== x.length) bad(`${what} has duplicates`);
}

function recordOf(x: unknown, what: string, key: (k: string) => void, val: (v: unknown) => void): void {
  if (!isRecord(x) || (Object.getPrototypeOf(x) !== Object.prototype && Object.getPrototypeOf(x) !== null))
    bad(`${what} must be a plain object`);
  for (const k of Object.keys(x)) {
    key(k);
    val(x[k]);
  }
}

function count(x: unknown, what: string, min = 0): void {
  if (typeof x !== "number" || !Number.isInteger(x) || x < min || x > MAX_COUNT)
    bad(`${what} must be a whole number`);
}

function stackObject(seats: readonly string[], x: unknown, what: string): void {
  if (!isRecord(x)) bad(`${what} must be an object`);
  checkId(x.id, `${what} id`);
  const clean = checkStackInput(x);
  seatIn(seats, clean.controller, `${what} controller`);
  seatIn(seats, x.owner, `${what} owner`);
}

/** Deep structural check of a TurnState: every id, count, enum and nested record. */
export function assertState(x: unknown): asserts x is TurnState {
  if (!isRecord(x) || x.v !== 1) bad("not a turn state (v: 1)");
  if (!Array.isArray(x.seats) || x.seats.length < 2 || x.seats.length > 16)
    bad("seats must list 2 to 16 players");
  const seats = x.seats.map((s, i) => checkId(s, `seat ${i}`));
  if (new Set(seats).size !== seats.length) bad("seats must be distinct");
  const seatKey = (k: string) => seatIn(seats, k, "record key");
  seatIn(seats, x.startingPlayer, "startingPlayer");
  seatList(seats, x.eliminated, "eliminated");
  if (typeof x.gameOver !== "boolean") bad("gameOver must be true or false");
  if (x.winner !== null) seatIn(seats, x.winner, "winner");
  if (x.lastNaturalTurn !== null) seatIn(seats, x.lastNaturalTurn, "lastNaturalTurn");
  recordOf(x.turnsTaken, "turnsTaken", seatKey, (v) => count(v, "turns taken"));
  if (x.priority !== null) seatIn(seats, x.priority, "priority");
  seatList(seats, x.passed, "passed");
  if (!Array.isArray(x.stack) || x.stack.length > 1000) bad("stack must be a list");
  x.stack.forEach((o, i) => {
    stackObject(seats, o, `stack[${i}]`);
  });
  if (!Array.isArray(x.pendingTriggers) || x.pendingTriggers.length > 1000)
    bad("pendingTriggers must be a list");
  for (const t of x.pendingTriggers) {
    if (!isRecord(t)) bad("trigger must be an object");
    checkId(t.id, "trigger id");
    seatIn(seats, checkTriggerInput(t).controller, "trigger controller");
  }
  recordOf(x.triggerOrders, "triggerOrders", seatKey, (v) => checkStringArray(v, "trigger order"));
  const a = x.awaiting;
  if (a !== null) {
    if (!isRecord(a)) bad("awaiting must be an object or null");
    if (a.kind === "declareAttackers" || a.kind === "cleanup") seatIn(seats, a.player, "awaiting player");
    else if (a.kind === "declareBlockers") seatList(seats, a.players, "awaiting players");
    else if (a.kind === "resolving") {
      stackObject(seats, a.object, "resolving object");
      if (typeof a.fizzled !== "boolean") bad("fizzled must be true or false");
    } else bad("unknown awaiting kind");
    if (a.kind === "cleanup") {
      if (a.maxHandSize !== null) count(a.maxHandSize, "maxHandSize");
      if (a.discard !== null) count(a.discard, "discard");
    }
  }
  if (!Array.isArray(x.extraTurns) || x.extraTurns.length > 1000) bad("extraTurns must be a list");
  for (const e of x.extraTurns) {
    if (!isRecord(e)) bad("extra turn must be an object");
    checkId(e.id, "extra turn id");
    seatIn(seats, e.player, "extra turn player");
    if (e.source !== undefined && typeof e.source !== "string") bad("extra turn source must be a string");
  }
  if (!Array.isArray(x.skips) || x.skips.length > 1000) bad("skips must be a list");
  for (const k of x.skips) {
    if (!isRecord(k)) bad("skip must be an object");
    checkId(k.id, "skip id");
    seatIn(seats, k.player, "skip player");
    if (!(SKIP_TARGETS as readonly unknown[]).includes(k.what)) bad("unknown skip target");
    if (k.uses !== "always") count(k.uses, "skip uses", 1);
    if (k.source !== undefined && typeof k.source !== "string") bad("skip source must be a string");
  }
  recordOf(x.manaPools, "manaPools", seatKey, (pool) => {
    if (!isRecord(pool)) bad("a mana pool must be an object");
    for (const s of MANA_KEYS) count(pool[s], `mana ${s}`);
    if (Object.keys(pool).length !== MANA_KEYS.length) bad("a mana pool has unknown symbols");
  });
  recordOf(x.manaRetention, "manaRetention", seatKey, (r) => {
    if (typeof r !== "string" || r.length > 6) bad("mana retention must be a short string");
  });
  recordOf(x.maxHandSize, "maxHandSize", seatKey, (n) => {
    if (n !== null) count(n, "max hand size");
  });
  count(x.nextId, "nextId", 1);
  const o = x.options;
  if (!isRecord(o)) bad("options must be an object");
  if (o.firstDraw !== "auto" && o.firstDraw !== "startingPlayerSkips" && o.firstDraw !== "nobodySkips")
    bad("unknown firstDraw");
  count(o.defaultMaxHandSize, "defaultMaxHandSize");
  const t = x.turn;
  if (!isRecord(t)) bad("turn must be an object");
  count(t.number, "turn number");
  seatIn(seats, t.active, "active player");
  if (typeof t.extra !== "boolean") bad("extra must be true or false");
  if (!Array.isArray(t.phases) || t.phases.length < 1 || t.phases.length > 60) bad("phases must be a list");
  for (const p of t.phases) if (!(PHASES as readonly unknown[]).includes(p)) bad("unknown phase");
  count(t.phaseIndex, "phaseIndex");
  const phase = t.phases[t.phaseIndex as number] as keyof typeof PHASE_STEPS | undefined;
  if (phase === undefined) bad("phaseIndex is out of range");
  if (!(PHASE_STEPS[phase] as readonly unknown[]).includes(t.step)) bad("step doesn't belong to the phase");
  for (const key of ["landsPlayed", "extraLandDrops", "spellsCast"] as const)
    recordOf(t[key], key, seatKey, (n) => count(n, key));
  recordOf(
    t.activations,
    "activations",
    (k) => {
      if (k.length > 500) bad("activation key too long");
    },
    (n) => count(n, "activations"),
  );
  const c = t.combat;
  if (c !== null) {
    if (!isRecord(c) || typeof c.attackers !== "boolean" || typeof c.firstStrike !== "boolean")
      bad("bad combat");
    seatList(seats, c.defenders, "defenders");
  }
  count(t.cleanupCount, "cleanupCount");
}

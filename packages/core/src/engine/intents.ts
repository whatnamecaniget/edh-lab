/**
 * Intent validation: every intent is untrusted JSON from the relay. Shapes are checked field by field, unknown
 * fields are refused (so nothing like `allowed` can ride along), numbers are bounded.
 */
import type { TableAction } from "../table/types.ts";
import { MAX_ANIMATE_COUNTERS, MAX_ANIMATE_PT } from "./animate.ts";
import type {
  AttackTargetChoice,
  AutoPassStops,
  DamageAssignmentChoice,
  DecisionAnswer,
  EffectAnswer,
  Intent,
  ManaLetter,
  TargetChoice,
  TargetChoices,
} from "./types.ts";

const MAX_LIST = 200;
const MAX_ID = Number.MAX_SAFE_INTEGER;

class Bad extends Error {}
const bad = (why: string): never => {
  throw new Bad(why);
};

const isObj = (x: unknown): x is Record<string, unknown> =>
  typeof x === "object" && x !== null && !Array.isArray(x) && Object.getPrototypeOf(x) === Object.prototype;

function obj(x: unknown, keys: readonly string[], what: string): Record<string, unknown> {
  if (!isObj(x)) return bad(`${what} must be an object`);
  for (const k of Object.keys(x)) if (!keys.includes(k)) bad(`unknown field "${k}" in ${what}`);
  return x;
}

function int(x: unknown, min: number, max: number, what: string): number {
  if (typeof x !== "number" || !Number.isInteger(x) || x < min || x > max)
    return bad(`${what} must be a whole number from ${min} to ${max}`);
  return x;
}

const id = (x: unknown, what: string): number => int(x, 1, MAX_ID, what);

function list<T>(x: unknown, what: string, item: (v: unknown) => T, max = MAX_LIST): T[] {
  if (!Array.isArray(x) || x.length > max) return bad(`${what} must be a list of at most ${max}`);
  return x.map(item);
}

function opt<T>(x: unknown, f: (v: unknown) => T): T | undefined {
  return x === undefined ? undefined : f(x);
}

function bool(x: unknown, what: string): boolean {
  if (typeof x !== "boolean") return bad(`${what} must be true or false`);
  return x;
}

function target(x: unknown): TargetChoice {
  const o = obj(x, ["player", "card", "stack"], "target");
  const keys = Object.keys(o);
  if (keys.length !== 1) return bad("a target names exactly one player, card or stack object");
  if ("player" in o) return { player: int(o.player, 0, 15, "player") };
  if ("card" in o) return { card: id(o.card, "card") };
  if (typeof o.stack !== "string" || !/^s\d{1,9}$/.test(o.stack)) return bad("stack id");
  return { stack: o.stack };
}

function targets(x: unknown): TargetChoices {
  if (!isObj(x)) return bad("targets must be an object");
  const out: Record<string, TargetChoice[]> = {};
  const keys = Object.keys(x);
  if (keys.length > 30) bad("too many target specs");
  for (const k of keys) {
    if (!/^t\d{1,3}(?:#\d{1,3})?(?:@p\d{1,2})?$/.test(k)) bad("target spec id");
    out[k] = list(x[k], "targets", target, 30);
  }
  return out;
}

const MANA: readonly string[] = ["W", "U", "B", "R", "G", "C"];

function manaLetter(x: unknown): ManaLetter {
  if (typeof x !== "string" || !MANA.includes(x)) return bad("mana must be W, U, B, R, G or C");
  return x as ManaLetter;
}

function attackTarget(x: unknown): AttackTargetChoice {
  const o = obj(x, ["player", "planeswalker"], "attack target");
  if (Object.keys(o).length !== 1) return bad("attack a player or a planeswalker");
  if ("player" in o) return { player: int(o.player, 0, 15, "player") };
  return { planeswalker: id(o.planeswalker, "planeswalker") };
}

function assignments(x: unknown): Record<string, DamageAssignmentChoice[]> {
  if (!isObj(x)) return bad("assignments must be an object");
  const out: Record<string, DamageAssignmentChoice[]> = {};
  const keys = Object.keys(x);
  if (keys.length > 100) bad("too many attackers");
  for (const k of keys) {
    if (!/^\d{1,15}$/.test(k)) bad("attacker id");
    out[k] = list(
      x[k],
      "assignment",
      (v) => {
        const o = obj(v, ["target", "amount"], "assignment");
        const t = obj(o.target, ["card", "player"], "assignment target");
        if (Object.keys(t).length !== 1) bad("one target per assignment");
        return {
          target: "player" in t ? { player: int(t.player, 0, 15, "player") } : { card: id(t.card, "card") },
          amount: int(o.amount, 0, 10_000, "amount"),
        };
      },
      50,
    );
  }
  return out;
}

/** T-172: the answer to an effect prompt; only known fields, bounded. */
function effectAnswer(x: unknown): EffectAnswer {
  if (!isObj(x)) return bad("effect answer must be an object");
  for (const k of Object.keys(x))
    if (!["top", "chosen", "mana", "yes", "modes"].includes(k)) bad(`unknown effect answer field ${k}`);
  const out: { -readonly [K in keyof EffectAnswer]: EffectAnswer[K] } = {};
  if (x.top !== undefined) out.top = list(x.top, "top", (v) => id(v, "card"));
  if (x.chosen !== undefined) out.chosen = list(x.chosen, "chosen", (v) => id(v, "card"));
  if (x.mana !== undefined) {
    if (typeof x.mana !== "string" || x.mana.length > 200 || !/^(?:\{[WUBRGC]\})*$/.test(x.mana))
      bad("mana must be symbols like {G}{G}");
    out.mana = x.mana as string;
  }
  if (x.yes !== undefined) out.yes = bool(x.yes, "yes");
  // T-183a: an option index, a mode or (as a permanent enters, CR 614.12) one of ~300 creature types.
  if (x.modes !== undefined) out.modes = list(x.modes, "modes", (v) => int(v, 0, 499, "mode"));
  return out;
}

function answer(x: unknown): DecisionAnswer {
  if (!isObj(x)) return bad("answer must be an object");
  const keys = Object.keys(x);
  if (keys.length !== 1) return bad("an answer has exactly one field");
  const k = keys[0];
  switch (k) {
    case "done":
      if (x.done !== true) bad("done must be true");
      return { done: true };
    case "keep":
      return { keep: id(x.keep, "keep") };
    case "move":
      return { move: bool(x.move, "move") };
    case "cards":
      return { cards: list(x.cards, "cards", (v) => id(v, "card")) };
    case "order":
      return {
        order: list(x.order, "order", (v) => {
          if (typeof v !== "string" || !/^t\d{1,9}$/.test(v)) return bad("trigger id");
          return v;
        }),
      };
    case "targets":
      return { targets: targets(x.targets) };
    case "auto":
      if (x.auto !== true) bad("auto must be true");
      return { auto: true };
    case "assignments":
      return { assignments: assignments(x.assignments) };
    case "effect":
      return { effect: effectAnswer(x.effect) };
    default:
      return bad("unknown answer");
  }
}

const TABLE_TYPES = [
  "draw",
  "shuffle",
  "look",
  "move",
  "tap",
  "face",
  "attach",
  "counter",
  "token",
  "life",
  "commanderDamage",
  "tax",
  "passTurn",
  "undo",
  "mulligan",
];

function tableAction(x: unknown): TableAction {
  if (!isObj(x) || typeof x.type !== "string" || !TABLE_TYPES.includes(x.type))
    return bad("unknown table action");
  // T-141 apply checks every field itself and never throws; a deep copy drops anything that isn't JSON.
  let copy: unknown;
  try {
    copy = JSON.parse(JSON.stringify(x));
  } catch {
    return bad("table action must be JSON");
  }
  return copy as TableAction;
}

const COMMON = ["type", "confirm"];
const STOP_KEYS = ["ownMain", "stack", "opponentEndStep", "attackers", "always", "manualOptions"];

/** The intent, checked; or the reason it is malformed. Never throws. */
export function parseIntent(raw: unknown): Intent | string {
  try {
    return parse(raw);
  } catch (e) {
    return e instanceof Bad ? e.message : "malformed intent";
  }
}

function parse(raw: unknown): Intent {
  if (!isObj(raw) || typeof raw.type !== "string") return bad("an intent is an object with a type");
  const confirm = raw.confirm === undefined ? undefined : bool(raw.confirm, "confirm");
  const c = confirm ? { confirm: true } : {};
  const f = (keys: string[]) => obj(raw, [...COMMON, ...keys], raw.type as string);
  switch (raw.type) {
    case "keepHand": {
      const o = f(["bottom"]);
      return {
        type: "keepHand",
        ...(o.bottom !== undefined ? { bottom: list(o.bottom, "bottom", (v) => id(v, "card"), 7) } : {}),
        ...c,
      };
    }
    case "mulligan":
    case "passPriority":
    case "concede":
    case "requestUndo":
      f([]);
      return { type: raw.type, ...c };
    case "pregameAction": {
      const o = f(["play"]);
      return {
        type: "pregameAction",
        play: list(
          o.play,
          "play",
          (v) => {
            const p = obj(v, ["card", "exile"], "pregame play");
            return {
              card: id(p.card, "card"),
              ...(p.exile !== undefined ? { exile: list(p.exile, "exile", (e) => id(e, "card"), 7) } : {}),
            };
          },
          7,
        ),
        ...c,
      };
    }
    case "playLand": {
      const o = f(["card", "face"]);
      return {
        type: "playLand",
        card: id(o.card, "card"),
        ...(o.face !== undefined ? { face: int(o.face, 0, 3, "face") } : {}),
        ...c,
      };
    }
    case "castSpell": {
      const o = f([
        "card",
        "from",
        "face",
        "targets",
        "modes",
        "x",
        "kicked",
        "payment",
        "alternativeCost",
        "exile",
        "delve",
        "faceDown",
      ]);
      if (o.from !== undefined && o.from !== "hand" && o.from !== "command" && o.from !== "exile")
        bad("from must be hand, command or exile");
      const payment = opt(o.payment, (v) => {
        const p = obj(v, ["sources"], "payment");
        return { sources: list(p.sources, "sources", (s) => id(s, "source")) };
      });
      return {
        type: "castSpell",
        card: id(o.card, "card"),
        ...(o.from !== undefined ? { from: o.from as "hand" | "command" | "exile" } : {}),
        ...(o.face !== undefined ? { face: int(o.face, 0, 3, "face") } : {}),
        ...(o.targets !== undefined ? { targets: targets(o.targets) } : {}),
        ...(o.modes !== undefined ? { modes: list(o.modes, "modes", (m) => int(m, 0, 20, "mode"), 20) } : {}),
        ...(o.x !== undefined ? { x: int(o.x, 0, 1000, "x") } : {}),
        ...(o.kicked !== undefined ? { kicked: int(o.kicked, 0, 20, "kicked") } : {}),
        ...(payment ? { payment } : {}),
        ...(o.alternativeCost !== undefined
          ? { alternativeCost: bool(o.alternativeCost, "alternativeCost") }
          : {}),
        ...(o.exile !== undefined ? { exile: list(o.exile, "exile", (v) => id(v, "exile"), 10) } : {}),
        ...(o.delve !== undefined ? { delve: list(o.delve, "delve", (v) => id(v, "delve"), 60) } : {}),
        ...(o.faceDown !== undefined ? { faceDown: bool(o.faceDown, "faceDown") } : {}),
        ...c,
      };
    }
    case "activateAbility": {
      const o = f(["card", "ability", "targets", "x", "payment", "mana"]);
      const payment = opt(o.payment, (v) => {
        const p = obj(v, ["sources"], "payment");
        return { sources: list(p.sources, "sources", (s) => id(s, "source")) };
      });
      return {
        type: "activateAbility",
        card: id(o.card, "card"),
        ability: int(o.ability, 0, 50, "ability"),
        ...(o.targets !== undefined ? { targets: targets(o.targets) } : {}),
        ...(o.x !== undefined ? { x: int(o.x, 0, 1000, "x") } : {}),
        ...(payment ? { payment } : {}),
        ...(o.mana !== undefined ? { mana: list(o.mana, "mana", manaLetter, 20) } : {}),
        ...c,
      };
    }
    case "declareAttackers": {
      const o = f(["attackers"]);
      return {
        type: "declareAttackers",
        attackers: list(o.attackers, "attackers", (v) => {
          const a = obj(v, ["card", "target"], "attacker");
          return { card: id(a.card, "card"), target: attackTarget(a.target) };
        }),
        ...c,
      };
    }
    case "declareBlockers": {
      const o = f(["blockers"]);
      return {
        type: "declareBlockers",
        blockers: list(o.blockers, "blockers", (v) => {
          const b = obj(v, ["card", "attackers"], "blocker");
          return {
            card: id(b.card, "card"),
            attackers: list(b.attackers, "attackers", (a) => id(a, "attacker"), 20),
          };
        }),
        ...c,
      };
    }
    case "assignCombatDamage": {
      const o = f(["assignments"]);
      return { type: "assignCombatDamage", assignments: assignments(o.assignments), ...c };
    }
    case "answerDecision": {
      const o = f(["decision", "answer"]);
      if (typeof o.decision !== "string" || !/^d\d{1,9}$/.test(o.decision)) bad("decision id");
      return { type: "answerDecision", decision: o.decision as string, answer: answer(o.answer), ...c };
    }
    case "manual": {
      const o = f(["action"]);
      return { type: "manual", action: tableAction(o.action), ...c };
    }
    case "animate": {
      const o = f(["card", "power", "toughness", "haste", "counters", "until", "returns"]);
      if (o.until !== undefined && o.until !== "leaves" && o.until !== "turn")
        bad("until must be leaves or turn");
      // CR 701.66a: Earthbend's return lasts until the permanent leaves; it can't end with the turn (T-193).
      if (o.until === "turn" && o.returns === true) bad("returns needs until leaves");
      return {
        type: "animate",
        card: id(o.card, "card"),
        power: int(o.power, 0, MAX_ANIMATE_PT, "power"),
        toughness: int(o.toughness, 0, MAX_ANIMATE_PT, "toughness"),
        ...(o.haste !== undefined ? { haste: bool(o.haste, "haste") } : {}),
        ...(o.counters !== undefined
          ? { counters: int(o.counters, 0, MAX_ANIMATE_COUNTERS, "counters") }
          : {}),
        ...(o.until !== undefined ? { until: o.until as "leaves" | "turn" } : {}),
        ...(o.returns !== undefined ? { returns: bool(o.returns, "returns") } : {}),
        ...c,
      };
    }
    case "requestManual": {
      const o = f(["reason"]);
      if (o.reason !== undefined && (typeof o.reason !== "string" || o.reason.length > 200)) bad("reason");
      return { type: "requestManual", ...(typeof o.reason === "string" ? { reason: o.reason } : {}), ...c };
    }
    case "answerUndo": {
      const o = f(["accept"]);
      return { type: "answerUndo", accept: bool(o.accept, "accept"), ...c };
    }
    case "setAutoPass": {
      const o = f(["on", "stops"]);
      const stops = opt(o.stops, (v) => {
        const s = obj(v, STOP_KEYS, "stops");
        const out: Record<string, boolean> = {};
        for (const k of Object.keys(s)) out[k] = bool(s[k], k);
        return out as Partial<AutoPassStops>;
      });
      return { type: "setAutoPass", on: bool(o.on, "on"), ...(stops ? { stops } : {}), ...c };
    }
    case "cancelUndo":
    case "holdPriority":
      f([]);
      return { type: raw.type, ...c };
    case "abstainUndo": {
      const o = f(["seat"]);
      return { type: "abstainUndo", seat: int(o.seat, 0, 15, "seat"), ...c };
    }
    default:
      return bad("unknown intent type");
  }
}

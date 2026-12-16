/**
 * References and amounts in effect text: "target creature an opponent controls", "each opponent", "it",
 * "its controller", "X", "the number of Elves you control". A ParseCtx carries the target slot counter and the
 * antecedents ("it", "that player") across the sentences of one ability.
 */
import { parseFilter } from "./filter.ts";
import { COLOUR_WORDS, parseNumber } from "./text.ts";
import type { Amount, Filter, Ref, TargetSpec, Zone } from "./types.ts";

/** Mutable state while parsing one ability. */
export interface ParseCtx {
  nextSlot: number;
  /** What "it" / "that creature" / "them" refers to. */
  it: Ref | null;
  /** What "that player" / "they" refers to. */
  player: Ref | null;
  /** True while parsing an instant/sorcery (for "this spell"). */
  spell: boolean;
  /** What X means in this sentence ("…, where X is the number of Elves you control"); null: X is chosen. */
  x: Amount | null;
  /** The player subject of the last clause, carried into "…, then discards two cards" / "… and loses 2 life". */
  subject: Ref | null;
  /** Who an imperative clause addresses: "you" normally, "that player" inside "Its controller may …". */
  actor: Ref | null;
}

export function newCtx(it: Ref | null = null, player: Ref | null = null, spell = false): ParseCtx {
  return { nextSlot: 0, it, player, spell, x: null, subject: null, actor: null };
}

/** "any number of" targets. */
export const ANY_NUMBER = Number.MAX_SAFE_INTEGER;

const ANAPHORA =
  /^(?:it|them|they|that creature|that permanent|that card|that spell|those creatures|those cards|those permanents|that land|that artifact|that enchantment|that planeswalker|the token|that token|those tokens|the tokens|the creature|that Aura|that Equipment|the exiled card|the chosen creature|that object)$/;

const ATTACHED =
  /^(?:enchanted|equipped|fortified) (?:creature|permanent|land|artifact|enchantment|planeswalker)$/;

const ANY_TARGET_FILTER: Filter = {
  zone: "battlefield",
  anyTypes: ["Creature", "Planeswalker", "Battle"],
  text: "creature, planeswalker or battle",
};

function target(ctx: ParseCtx, min: number, max: number, spec: TargetSpec, text: string): Ref {
  const ref: Ref = { kind: "Target", slot: ctx.nextSlot, min, max, spec, text };
  ctx.nextSlot += 1;
  return ref;
}

function countRange(prefix: string | undefined): { min: number; max: number } | null {
  if (prefix === undefined) return { min: 1, max: 1 };
  const p = prefix.trim();
  if (p === "any number of") return { min: 0, max: ANY_NUMBER };
  const upTo = /^up to (\w+)$/.exec(p);
  if (upTo) {
    const n = parseNumber(upTo[1] as string);
    return n === undefined ? null : { min: 0, max: n };
  }
  const n = parseNumber(p);
  return n === undefined ? null : { min: n, max: n };
}

const TARGET_RE =
  /^(?:(up to \w+|any number of|one|two|three|four|five) )?(another |other |any other )?target (.+)$/;

/** Parses a target phrase ("target creature", "up to two target players"). Players allowed. */
function parseTarget(phrase: string, ctx: ParseCtx, zone: Zone, setIt: boolean): Ref | null {
  const m = TARGET_RE.exec(phrase);
  if (!m) return null;
  const range = countRange(m[1]);
  if (range === null) return null;
  const desc = m[3] as string;
  const other = m[2] !== undefined;
  let spec: TargetSpec | null = null;
  if (/^(?:player|players)$/.test(desc)) spec = { players: "any" };
  else if (/^(?:opponent|opponents)$/.test(desc)) spec = { players: "opponent" };
  else if (desc === "player or planeswalker")
    spec = { players: "any", filter: { zone: "battlefield", types: ["Planeswalker"], text: "planeswalker" } };
  else if (desc === "opponent or planeswalker")
    spec = {
      players: "opponent",
      filter: { zone: "battlefield", types: ["Planeswalker"], text: "planeswalker" },
    };
  else if (desc === "creature or player")
    spec = { players: "any", filter: { zone: "battlefield", types: ["Creature"], text: "creature" } };
  else {
    const f = parseFilter(desc, zone);
    if (f === null) return null;
    spec = { filter: other ? { ...f, other: true } : f };
  }
  const ref = target(ctx, range.min, range.max, spec, phrase);
  if (spec.filter !== undefined && setIt) ctx.it = ref;
  if (spec.players !== undefined && spec.filter === undefined) ctx.player = ref;
  return ref;
}

/**
 * Parses a phrase naming objects (and, for damage, players): "~", "it", "target creature",
 * "each creature you control", "any target", "enchanted creature". Sets ctx.it to the new referent.
 */
export function parseObjectRef(phrase: string, ctx: ParseCtx, zone: Zone = "battlefield"): Ref | null {
  const p = phrase.trim();
  if (p === "~" || p === "~ from your graveyard" || p === "~ from your hand") {
    // "Put a +1/+1 counter on ~. It can't be blocked this turn": "it" is now this object
    ctx.it = { kind: "Self" };
    return { kind: "Self" };
  }
  if (ANAPHORA.test(p)) return ctx.it;
  if (ATTACHED.test(p)) return { kind: "Attached" };
  if (p === "any target" || p === "any other target") {
    const ref = target(ctx, 1, 1, { players: "any", filter: ANY_TARGET_FILTER }, p);
    return ref;
  }
  const anyN = /^(one|two|three|up to one|up to two|up to three) targets$/.exec(p);
  if (anyN) {
    const range = countRange(anyN[1]);
    if (range === null) return null;
    return target(ctx, range.min, range.max, { players: "any", filter: ANY_TARGET_FILTER }, p);
  }
  const t = parseTarget(p, ctx, zone, true);
  if (t !== null) return t;
  const eachOf = /^each of (up to \w+|\w+) target (.+)$/.exec(p);
  if (eachOf) return parseTarget(`${eachOf[1]} target ${eachOf[2]}`, ctx, zone, true);
  const top = /^the top (card|\w+ cards) of (your|target player's|each player's|that player's) library$/.exec(
    p,
  );
  if (top) {
    const count = top[1] === "card" ? 1 : parseAmount((top[1] as string).replace(/ cards$/, ""), ctx);
    const owner = top[2] as string;
    const player: Ref | null =
      owner === "your"
        ? { kind: "You" }
        : owner === "each player's"
          ? { kind: "Players", who: "each" }
          : owner === "that player's"
            ? ctx.player
            : parsePlayerRef("target player", ctx);
    if (count !== null && player !== null) {
      const ref: Ref = { kind: "TopOfLibrary", player, count };
      ctx.it = { kind: "Previous" };
      return ref;
    }
  }
  const each = /^(?:each|all) (other )?(.+)$/.exec(p);
  if (each) {
    const desc = each[2] as string;
    if (/^(?:player|players)$/.test(desc)) {
      // "each other player" after a player-trigger may mean other than that player: unparsed
      if (each[1] && ctx.player !== null) return null;
      return { kind: "Players", who: each[1] ? "others" : "each" };
    }
    // "each other opponent" excludes some opponent the text has in mind: not modelled, so unparsed
    if (/^(?:opponent|opponents)$/.test(desc)) return each[1] ? null : { kind: "Players", who: "opponents" };
    const f = parseFilter(desc, zone);
    if (f === null) return null;
    const ref: Ref = { kind: "All", filter: each[1] ? { ...f, other: true } : f };
    ctx.it = ref;
    return ref;
  }
  if (
    / (?:you control|your opponents control|you don't control)$/.test(p) &&
    !/^(?:a|an|one|two|another) /.test(p)
  ) {
    const f = parseFilter(p, zone);
    if (f === null) return null;
    const ref: Ref = { kind: "All", filter: f };
    ctx.it = ref;
    return ref;
  }
  return null;
}

/** Parses a phrase naming players: "you", "target opponent", "each player", "that player", "its controller". */
export function parsePlayerRef(phrase: string, ctx: ParseCtx): Ref | null {
  const p = phrase.trim().replace(/^[Tt]he /, "");
  switch (p) {
    case "you":
    case "You":
      return { kind: "You" };
    case "each player":
    case "Each player":
      return { kind: "Players", who: "each" };
    case "each opponent":
    case "Each opponent":
    case "each of your opponents":
    case "your opponents":
      return { kind: "Players", who: "opponents" };
    case "each other player":
      // other than you, unless a trigger has named another player ("a player casts …, each other player …")
      return ctx.player !== null ? null : { kind: "Players", who: "others" };
    case "that player":
    case "they":
    case "That player":
      return ctx.player;
    case "defending player":
      return { kind: "DefendingPlayer" };
    case "its controller":
    case "their controller":
    case "that creature's controller":
    case "that spell's controller":
    case "that permanent's controller":
    case "its controllers":
    case "their controllers":
      return ctx.it === null ? null : { kind: "ControllerOf", of: ctx.it };
    case "its owner":
    case "their owner":
    case "that card's owner":
      return ctx.it === null ? null : { kind: "OwnerOf", of: ctx.it };
    case "~'s controller":
      return { kind: "ControllerOf", of: { kind: "Self" } };
    default: {
      const lower = p.charAt(0).toLowerCase() + p.slice(1);
      const t = parseTarget(lower, ctx, "battlefield", false);
      if (t !== null && t.kind === "Target" && t.spec.players !== undefined && t.spec.filter === undefined)
        return t;
      return null;
    }
  }
}

/** Parses an amount: "3", "two", "X", "that much", "equal to …" forms. */
export function parseAmount(text: string, ctx: ParseCtx): Amount | null {
  const t = text.trim();
  if (t === "X") return ctx.x ?? { kind: "X" };
  const n = parseNumber(t);
  if (n !== undefined) return n;
  if (t === "that much" || t === "that many") return { kind: "PreviousResult" };
  return parseEqualTo(t.replace(/^equal to /, ""), ctx);
}

/** The object part of "its power", "~'s power", "that creature's power". */
function possessive(word: string, ctx: ParseCtx): Ref | null {
  if (word === "~'s") return { kind: "Self" };
  if (word === "its" || word === "that creature's" || word === "that card's" || word === "that spell's")
    return ctx.it;
  return null;
}

/** The "equal to …" tail: "its power", "the number of creatures you control", "the life lost this way". */
export function parseEqualTo(text: string, ctx: ParseCtx): Amount | null {
  const t = text.trim();
  let m: RegExpExecArray | null;
  m = /^(~'s|its|that creature's|that card's|that spell's) (power|toughness|mana value)$/.exec(t);
  if (m) {
    const of = possessive(m[1] as string, ctx);
    if (of === null) return null;
    if (m[2] === "power") return { kind: "PowerOf", of };
    if (m[2] === "toughness") return { kind: "ToughnessOf", of };
    return { kind: "ManaValueOf", of };
  }
  if (/^(?:the )?(?:life lost|damage dealt|amount of life (?:lost|gained)|life gained) this way$/.test(t))
    return { kind: "PreviousResult" };
  m = /^your devotion to (white|blue|black|red|green)(?: and (white|blue|black|red|green))?$/.exec(t);
  if (m) {
    return {
      kind: "Devotion",
      colours: (COLOUR_WORDS[m[1] as string] ?? "") + (m[2] ? (COLOUR_WORDS[m[2]] ?? "") : ""),
    };
  }
  m = /^the total (power|mana value) of (.+)$/.exec(t);
  if (m) {
    const f = parseFilter(m[2] as string);
    return f === null ? null : { kind: "Total", stat: m[1] === "power" ? "power" : "manaValue", filter: f };
  }
  m = /^the greatest power among (.+)$/.exec(t);
  if (m) {
    const f = parseFilter(m[1] as string);
    return f === null ? null : { kind: "GreatestPower", filter: f };
  }
  m = /^the sacrificed (?:creature|artifact|permanent)'s (power|toughness|mana value)$/.exec(t);
  if (m)
    return {
      kind: "Sacrificed",
      stat: m[1] === "mana value" ? "manaValue" : (m[1] as "power" | "toughness"),
    };
  // T-193: player counters, counters over a group, mana spent to cast the source (CR 601.2h).
  m = /^the number of (\S+) counters you have$/.exec(t);
  if (m) return { kind: "CountersOn", what: { kind: "You" }, counter: m[1] as string };
  if (/^the amount of mana spent to cast (?:~|her|him|it|this spell)$/.test(t)) return { kind: "ManaSpent" };
  m = /^the number of (\S+) counters on (.+? you control)$/.exec(t);
  if (m) {
    const f = parseFilter(m[2] as string, "battlefield");
    if (f !== null && f.zone === "battlefield")
      return { kind: "CountersAmong", filter: f, counter: m[1] as string };
  }
  m = /^the number of (\S+) counters on (~|it|that creature)$/.exec(t);
  if (m) {
    const what = m[2] === "~" ? ({ kind: "Self" } as Ref) : ctx.it;
    return what === null ? null : { kind: "CountersOn", what, counter: m[1] as string };
  }
  m = /^the number of (.+)$/.exec(t);
  if (m) {
    const f = parseFilter(m[1] as string, "battlefield");
    return f === null ? null : { kind: "Count", filter: f };
  }
  return null;
}

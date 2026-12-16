/**
 * Effect text → Effect. Sentences are parsed one at a time against a closed set of templates; a sentence
 * that matches none becomes Manual. Templates must consume the whole clause, so an unexpected word never
 * produces a wrong parse (a false positive is worse than Manual).
 */
import { parseCopyExcept } from "./copy.ts";
import { parseCost } from "./cost.ts";
import { parseFilter, subtypeOf } from "./filter.ts";
import { type ParseCtx, parseAmount, parseEqualTo, parseObjectRef, parsePlayerRef } from "./refs.ts";
import { COLOUR_WORDS, parseKeywordList, parseNumber, splitOutsideQuotes, splitSentences } from "./text.ts";
import type { Amount, CardType, Condition, Effect, Filter, ManaProduction, Ref, TokenSpec } from "./types.ts";

const manual = (text: string): Effect => ({ kind: "Manual", text });

/** Third-person verb → base form, for "target player draws" and "you draw" alike. */
const BASE: Readonly<Record<string, string>> = {
  draws: "draw",
  discards: "discard",
  gains: "gain",
  loses: "lose",
  mills: "mill",
  sacrifices: "sacrifice",
  creates: "create",
  scries: "scry",
  surveils: "surveil",
  searches: "search",
  puts: "put",
  shuffles: "shuffle",
  returns: "return",
  exiles: "exile",
  reveals: "reveal",
  untaps: "untap",
  taps: "tap",
  adds: "add",
  pays: "pay",
  investigates: "investigate",
  proliferates: "proliferate",
  destroys: "destroy",
  looks: "look",
  takes: "take",
};

const PLAYER_SUBJECTS = [
  "each of your opponents",
  "that creature's controller",
  "that spell's controller",
  "that permanent's controller",
  "target opponent",
  "target player",
  "each opponent",
  "each other player",
  "each player",
  "that player",
  "its controller",
  "its owner",
  "defending player",
  "your opponents",
  "~'s controller",
  "you",
  "they",
];

// ---------------------------------------------------------------- tokens

const PREDEFINED_TOKENS: Readonly<Record<string, { types: CardType[]; ability: string }>> = {
  Treasure: { types: ["Artifact"], ability: "{T}, Sacrifice this token: Add one mana of any color." },
  Food: { types: ["Artifact"], ability: "{2}, {T}, Sacrifice this token: You gain 3 life." },
  Gold: { types: ["Artifact"], ability: "Sacrifice this token: Add one mana of any color." },
  Clue: { types: ["Artifact"], ability: "{2}, Sacrifice this token: Draw a card." },
  Blood: { types: ["Artifact"], ability: "{1}, {T}, Discard a card, Sacrifice this token: Draw a card." },
  Powerstone: {
    types: ["Artifact"],
    ability: "{T}: Add {C}. This mana can't be spent to cast a nonartifact spell.",
  },
  Map: {
    types: ["Artifact"],
    ability:
      "{1}, {T}, Sacrifice this token: Target creature you control explores. Activate only as a sorcery.",
  },
  Junk: {
    types: ["Artifact"],
    ability:
      "{T}, Sacrifice this token: Exile the top card of your library. You may play that card this turn. Activate only as a sorcery.",
  },
  Shard: { types: ["Enchantment"], ability: "{2}, Sacrifice this token: Scry 1, then draw a card." },
  Lander: {
    types: ["Artifact"],
    ability:
      "{2}, {T}, Sacrifice this token: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.",
  },
  Mutagen: {
    types: ["Artifact"],
    ability:
      "{1}, {T}, Sacrifice this token: Put a +1/+1 counter on target creature. Activate only as a sorcery.",
  },
};

/** CR 111.10: predefined tokens ("a Treasure token"). */
export function predefinedToken(name: string): TokenSpec | null {
  const p = PREDEFINED_TOKENS[name];
  if (p === undefined) return null;
  return {
    name,
    colours: "",
    types: p.types,
    subtypes: [name],
    supertypes: [],
    keywords: [],
    abilities: [p.ability],
  };
}

function parsePT(s: string, ctx: ParseCtx): number | "X" | null {
  if (s === "X") return ctx.x === null ? "X" : null;
  return /^\d+$/.test(s) ? Number(s) : null;
}

/** "with flying and haste", "with \"…\"": keywords and quoted abilities, or null. */
function parseTokenWith(text: string): { keywords: string[]; abilities: string[] } | null {
  const quoted = /^(?:(.+?) and )?"([^"]+)"$/.exec(text);
  if (quoted) {
    const kws = quoted[1] === undefined ? [] : parseKeywordList(quoted[1]);
    if (kws === null) return null;
    return { keywords: kws, abilities: [quoted[2] as string] };
  }
  const kws = parseKeywordList(text);
  return kws === null ? null : { keywords: kws, abilities: [] };
}

/** "1/1 white Soldier creature" → spec (without count). */
function parseCreatureTokenBody(body: string, ctx: ParseCtx): TokenSpec | null {
  const m =
    /^(\d+|X)\/(\d+|X) (.+?) ((?:legendary )?(?:artifact )?(?:enchantment )?(?:land )?creature)$/.exec(body);
  if (!m) return null;
  const power = parsePT(m[1] as string, ctx);
  const toughness = parsePT(m[2] as string, ctx);
  if (power === null || toughness === null) return null;
  const words = (m[3] as string).split(" ");
  let colours = "";
  const subtypes: string[] = [];
  let i = 0;
  if (words[0] === "colorless") i = 1;
  else {
    while (i < words.length) {
      const w = words[i] as string;
      const c = COLOUR_WORDS[w];
      if (c !== undefined) {
        colours += c;
        i++;
      } else if (w === "and" && colours.length > 0) i++;
      else break;
    }
    if (colours.length === 0) return null;
  }
  for (; i < words.length; i++) {
    const sub = subtypeOf(words[i] as string);
    if (sub === undefined) return null;
    subtypes.push(sub);
  }
  if (subtypes.length === 0) return null;
  const typeWords = (m[4] as string).split(" ");
  const types: CardType[] = [];
  const supertypes: string[] = [];
  for (const w of typeWords) {
    if (w === "legendary") supertypes.push("Legendary");
    else types.push((w.charAt(0).toUpperCase() + w.slice(1)) as CardType);
  }
  return {
    name: subtypes.join(" "),
    power,
    toughness,
    colours,
    types,
    subtypes,
    supertypes,
    keywords: [],
    abilities: [],
  };
}

/** The phrase after "create": "two 1/1 white Soldier creature tokens with flying", "a Treasure token". */
function parseCreate(text: string, controller: Ref, ctx: ParseCtx): Effect | null {
  // "a number of 1/1 colorless Gnome artifact creature tokens equal to its power"
  const numberOf = /^a number of (.+? tokens(?: with [^"]+?)?) equal to (.+)$/.exec(text);
  if (numberOf) {
    const count = parseEqualTo(numberOf[2] as string, ctx);
    if (count === null) return null;
    const one = parseCreateCounted(`a ${numberOf[1] as string}`, controller, ctx);
    return one === null || one.kind !== "CreateToken" ? null : { ...one, count };
  }
  return parseCreateCounted(text, controller, ctx);
}

function parseCreateCounted(text: string, controller: Ref, ctx: ParseCtx): Effect | null {
  const m =
    /^(.+?) tokens?(?: with (.+?))?(?: named ([A-Z][^,]+))?( that's tapped and attacking| that are tapped and attacking| tapped and attacking)?(?: for each (.+))?$/.exec(
      text,
    );
  if (!m) return null;
  let head = m[1] as string;
  const withText = m[2];
  const name = m[3];
  const attacking = m[4] !== undefined;
  const forEach = m[5];
  let count: Amount | null = null;
  const numberOf = /^a number of (.+)$/.exec(head);
  if (numberOf) return null;
  const c = /^(a|an|one|two|three|four|five|six|seven|eight|nine|ten|X|that many) (.+)$/.exec(head);
  if (!c) return null;
  count = parseAmount(c[1] as string, ctx);
  head = c[2] as string;
  if (count === null) return null;
  let tapped = attacking;
  const tm = /^tapped (.+)$/.exec(head);
  if (tm) {
    tapped = true;
    head = tm[1] as string;
  }
  let spec = predefinedToken(head) ?? parseCreatureTokenBody(head, ctx);
  if (spec === null) return null;
  if (withText !== undefined) {
    const w = parseTokenWith(withText);
    if (w === null) return null;
    spec = {
      ...spec,
      keywords: [...spec.keywords, ...w.keywords],
      abilities: [...spec.abilities, ...w.abilities],
    };
  }
  if (name !== undefined) spec = { ...spec, name };
  const perCounter = forEach === undefined ? null : /^(\S+) counter on ~$/.exec(forEach);
  if (perCounter) {
    if (count !== 1) return null;
    count = { kind: "CountersOn", what: { kind: "Self" }, counter: perCounter[1] as string };
  } else if (forEach !== undefined) {
    if (count !== 1) return null;
    const f = parseFilter(forEach);
    if (f === null) return null;
    count = { kind: "Count", filter: f };
  }
  const out: {
    -readonly [K in keyof Extract<Effect, { kind: "CreateToken" }>]: Extract<
      Effect,
      { kind: "CreateToken" }
    >[K];
  } = {
    kind: "CreateToken",
    controller,
    count,
    token: spec,
  };
  if (tapped) out.tapped = true;
  if (attacking) out.attacking = true;
  ctx.it = { kind: "Previous" };
  return out;
}

// ---------------------------------------------------------------- mana

const SYMBOLS = "(?:\\{[WUBRGC]\\})+";

/** The phrase after "Add": "{G}", "{R} or {G}", "one mana of any color", "two mana in any combination of colors". */
export function parseMana(text: string, ctx: ParseCtx): ManaProduction | null {
  const t = text.trim();
  if (new RegExp(`^${SYMBOLS}$`).test(t)) return { kind: "Fixed", symbols: t };
  const each = new RegExp(`^(${SYMBOLS}) for each (.+)$`).exec(t);
  const eachCounter = each === null ? null : /^(\S+) counter on ~$/.exec(each[2] as string);
  if (each && eachCounter) {
    return {
      kind: "Fixed",
      symbols: each[1] as string,
      times: { kind: "CountersOn", what: { kind: "Self" }, counter: eachCounter[1] as string },
    };
  }
  if (each) {
    const f = parseFilter(each[2] as string);
    if (f !== null) return { kind: "Fixed", symbols: each[1] as string, times: { kind: "Count", filter: f } };
  }
  const list = new RegExp(`^(${SYMBOLS})((?:, ${SYMBOLS})*),? or (${SYMBOLS})$`).exec(t);
  if (list) {
    const options = [
      list[1] as string,
      ...(list[2] as string).split(", ").filter((s) => s.length > 0),
      list[3] as string,
    ];
    return { kind: "OneOf", options, count: 1 };
  }
  let m: RegExpExecArray | null;
  m = /^(one|two|three|four|five|X) mana of any (one )?colou?r$/.exec(t);
  if (m) {
    const count = parseAmount(m[1] as string, ctx);
    if (count === null) return null;
    return { kind: "AnyColour", count, sameColour: count === 1 || m[2] !== undefined };
  }
  m = new RegExp(
    `^(one|two|three|four|five) mana in any combination of (${SYMBOLS}(?:, ${SYMBOLS})*),? and/or (${SYMBOLS})$`,
  ).exec(t);
  if (m) {
    const count = parseNumber(m[1] as string) ?? 1;
    const options = [...(m[2] as string).split(", "), m[3] as string];
    if (options.every((o) => /^\{[WUBRGC]\}$/.test(o))) return { kind: "OneOf", options, count };
  }
  m = /^an amount of (\{[WUBRGC]\}) equal to (.+)$/.exec(t);
  if (m) {
    const times = parseEqualTo(m[2] as string, ctx);
    if (times !== null) return { kind: "Fixed", symbols: m[1] as string, times };
  }
  m = /^(one|two|three|four|five|X) mana in any combination of colou?rs$/.exec(t);
  if (m) {
    const count = parseAmount(m[1] as string, ctx);
    if (count === null) return null;
    return { kind: "AnyColour", count, sameColour: false };
  }
  m = new RegExp(`^(?:(${SYMBOLS}) or )?(one|two|three|four) mana of the chosen colou?r$`).exec(t);
  if (m) {
    const count = parseNumber(m[2] as string) ?? 1;
    return m[1] !== undefined
      ? { kind: "ChosenColour", count, plus: m[1] as string }
      : { kind: "ChosenColour", count };
  }
  m = /^(one|two) mana of any colou?r in your commander's colou?r identity$/.exec(t);
  if (m) {
    return { kind: "CommanderIdentity", count: parseNumber(m[1] as string) ?? 1 };
  }
  return null;
}

// ---------------------------------------------------------------- conditions

export function parseCondition(text: string, ctx: ParseCtx): Condition {
  const t = text.trim();
  let m: RegExpExecArray | null;
  if (/^it's your turn$/.test(t)) return { kind: "YourTurn" };
  if (/^it's not your turn$/.test(t)) return { kind: "NotYourTurn" };
  if (/^(?:~|it|this spell) was kicked$/.test(t)) return { kind: "Kicked" };
  m = /^it's (?:a|an) (.+)$/.exec(t);
  if (m && ctx.it !== null && ctx.it.kind === "Previous") {
    const f = parseFilter(m[1] as string, "library");
    if (f !== null) return { kind: "ItMatches", filter: f };
  }
  m = /^your opponents control (\w+) or more (.+)$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    const f = parseFilter(m[2] as string);
    if (n !== undefined && f !== null && f.zone === "battlefield" && f.controller === undefined)
      return { kind: "OpponentsControlAtLeast", filter: f, value: n };
  }
  m = /^you have (\w+) or more cards in your hand$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    if (n !== undefined) return { kind: "HandSizeAtLeast", value: n };
  }
  // T-193: "it" is the source (Earthbender Ascension: "put a quest counter on ~. When you do, if it has four …").
  m = /^it has (\w+) or more (\S+) counters on it$/.exec(t);
  if (m && ctx.it?.kind === "Self") {
    const n = parseNumber(m[1] as string);
    if (n !== undefined) return { kind: "SelfCountersAtLeast", counter: m[2] as string, value: n };
  }
  m = /^~ has (\w+) or more (\S+) counters on it$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    if (n !== undefined) return { kind: "SelfCountersAtLeast", counter: m[2] as string, value: n };
  }
  if (/^~ has (?:one or more )?counters on it$/.test(t)) return { kind: "HasCounters", of: "Self" };
  if (/^it had (?:one or more )?counters on it$/.test(t) && ctx.it?.kind === "TriggerObject")
    return { kind: "HasCounters", of: "TriggerLki" };
  if (t === "~ is in the command zone or on the battlefield")
    return { kind: "SelfInZones", zones: ["command", "battlefield"] };
  if (t === "~ is tapped") return { kind: "SelfTapped", tapped: true };
  if (t === "~ is untapped") return { kind: "SelfTapped", tapped: false };
  if (t === "you're the monarch" || t === "you are the monarch") return { kind: "YouAreMonarch" };
  if (t === "you control your commander") {
    return {
      kind: "YouControl",
      filter: { zone: "battlefield", commander: true, text: "your commander" },
      count: { op: ">=", value: 1 },
    };
  }
  m = /^you have (\d+) or more life$/.exec(t);
  if (m) return { kind: "LifeAtLeast", value: Number(m[1]) };
  m = /^you have (\w+) or more (.+? cards) in your graveyard$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    const f = parseFilter(`${m[2] as string} in your graveyard`);
    if (n !== undefined && f !== null && f.zone === "graveyard")
      return { kind: "CardsInGraveyardAtLeast", value: n, filter: f };
  }
  m = /^there are (\w+) or more cards in your graveyard$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    if (n !== undefined) return { kind: "CardsInGraveyardAtLeast", value: n };
  }
  m = /^you control (a|an|another|(\w+) or (more|fewer)) (.+)$/.exec(t);
  if (m) {
    const n = m[2] !== undefined ? parseNumber(m[2]) : 1;
    const f = parseFilter(
      (m[1] === "another" ? "other " : "") + (m[4] as string).replace(/ or an? /g, " or "),
    );
    if (n !== undefined && f !== null) {
      return { kind: "YouControl", filter: f, count: { op: m[3] === "fewer" ? "<=" : ">=", value: n } };
    }
  }
  m = /^you control no (.+)$/.exec(t);
  if (m) {
    const f = parseFilter(m[1] as string);
    if (f !== null) return { kind: "YouControl", filter: f, count: { op: "==", value: 0 } };
  }
  m = /^you gained (?:(\w+) or more )?life this turn$/.exec(t);
  if (m) {
    const n = m[1] === undefined ? 1 : parseNumber(m[1]);
    if (n !== undefined) return { kind: "ThisTurn", what: "lifeGained", atLeast: n };
  }
  if (t === "you attacked this turn") return { kind: "ThisTurn", what: "attacked", atLeast: 1 };
  if (t === "a creature died this turn") return { kind: "ThisTurn", what: "creatureDied", atLeast: 1 };
  if (t === "you created a token this turn") return { kind: "ThisTurn", what: "tokenCreated", atLeast: 1 };
  if (t === "an opponent controls more lands than you") return { kind: "OpponentMoreLands" };
  if (t === "you have the city's blessing") return { kind: "CityBlessing" };
  if (t === "it's the first combat phase of the turn") return { kind: "FirstCombatPhase" };
  m = /^it was an? (creature|artifact|enchantment|land)$/.exec(t);
  // the source's last known information (CR 603.10a), so only when "it" is the source
  if (m && ctx.it?.kind === "Self") {
    const type = (m[1] as string).charAt(0).toUpperCase() + (m[1] as string).slice(1);
    return { kind: "SourceWas", type: type as CardType };
  }
  if (t === "the gift was promised") return { kind: "GiftPromised", promised: true };
  if (t === "the gift wasn't promised") return { kind: "GiftPromised", promised: false };
  m = /^X is (\w+) or more$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    if (n !== undefined) return { kind: "XAtLeast", value: n };
  }
  m = /^there are (\w+) or more card types among cards in your graveyard$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    if (n !== undefined) return { kind: "CardTypesInGraveyardAtLeast", value: n };
  }
  m = /^you have (\w+) or more opponents$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    if (n !== undefined) return { kind: "OpponentsAtLeast", value: n };
  }
  // T-183a: the conditions of lands that enter tapped (CR 614.1c).
  m = /^an? player has (\w+) or less life$/.exec(t);
  if (m) {
    const n = parseNumber(m[1] as string);
    if (n !== undefined) return { kind: "AnyPlayerLifeAtMost", value: n };
  }
  if (t === "you were the starting player") return { kind: "StartingPlayer" };
  m =
    /^it's your ((?:first|second|third|fourth|fifth)(?:,? (?:or )?(?:first|second|third|fourth|fifth))*) turn of the game$/.exec(
      t,
    );
  if (m) {
    const order = ["first", "second", "third", "fourth", "fifth"];
    const said = (m[1] as string).split(/,? (?:or )?/).map((w) => order.indexOf(w) + 1);
    // Only a run from the first turn ("first, second, or third") is "at most N".
    if (said.every((n, i) => n === i + 1)) return { kind: "YourTurnNumberAtMost", value: said.length };
  }
  void ctx;
  return { kind: "Manual", text: t };
}

// ---------------------------------------------------------------- clauses

function parseCount(word: string, ctx: ParseCtx): Amount | null {
  if (word === "a card" || word === "an additional card") return 1;
  if (word === "that many cards") return { kind: "PreviousResult" };
  const m = /^(\w+) cards?$/.exec(word);
  if (!m) return null;
  return parseAmount(m[1] as string, ctx);
}

/** Damage recipients: "any target", "each opponent", "target creature and each other creature", "each creature and each player". */
function parseRecipients(text: string, ctx: ParseCtx): Ref | null {
  const single = parseObjectRef(text, ctx) ?? parsePlayerRef(text, ctx);
  if (single !== null) return single;
  const parts = text.split(/, and |, | and /);
  if (parts.length < 2) return null;
  const refs: Ref[] = [];
  // "each opponent and each creature they control": "they" are the opponents
  if (parts[0] === "each opponent")
    for (let i = 1; i < parts.length; i++)
      parts[i] = (parts[i] as string).replace(/ they control$/, " your opponents control");
  for (const p of parts) {
    const fixed = /^each (\w+)$/.test(p) || /^(?:target|any|each|all|up to|~|you)/.test(p) ? p : null;
    if (fixed === null) return null;
    const r = parseObjectRef(fixed, ctx) ?? parsePlayerRef(fixed, ctx);
    if (r === null) return null;
    refs.push(r);
  }
  return { kind: "Union", refs };
}

function signed(s: string, ctx: ParseCtx): { value: Amount; negative: boolean } | null {
  const m = /^([+-])(\d+|X)$/.exec(s);
  if (!m) return null;
  const negative = m[1] === "-";
  if (m[2] === "X") return { value: ctx.x ?? { kind: "X" }, negative };
  const n = Number(m[2]);
  return { value: negative && n !== 0 ? -n : n, negative };
}

/** "+2/+2", "-X/-X", "+1/+0" → pump numbers. */
function parsePump(
  pt: string,
  ctx: ParseCtx,
): { power: Amount; toughness: Amount; negative: boolean } | null {
  const m = /^([+-](?:\d+|X))\/([+-](?:\d+|X))$/.exec(pt);
  if (!m) return null;
  const p = signed(m[1] as string, ctx);
  const t = signed(m[2] as string, ctx);
  if (p === null || t === null) return null;
  const hasX = typeof p.value !== "number" || typeof t.value !== "number";
  if (hasX && p.negative !== t.negative && p.value !== 0 && t.value !== 0) return null;
  return { power: p.value, toughness: t.value, negative: hasX && (p.negative || t.negative) };
}

function duration(text: string | undefined): "EndOfTurn" | "UntilYourNextTurn" | null {
  if (text === " until end of turn") return "EndOfTurn";
  if (text === " until your next turn") return "UntilYourNextTurn";
  return null;
}

/** Clauses whose subject is an object: damage, pumps, fights. */
function parseObjectClause(s: string, ctx: ParseCtx): Effect | null {
  let m: RegExpExecArray | null;
  m = /^(.+?) deals? (\d+|X|that much) damage to (.+)$/.exec(s);
  if (m) {
    const saved = ctx.it;
    const source = parseObjectRef(m[1] as string, ctx);
    const amount = parseAmount(m[2] as string, ctx);
    if (source !== null && amount !== null) {
      ctx.it = saved;
      const divided = /^(.+) divided as you choose among (.+)$/.exec(m[3] as string);
      if (divided) return null;
      const to = parseRecipients(m[3] as string, ctx);
      if (to !== null) return { kind: "DealDamage", source, amount, to };
    }
    ctx.it = saved;
  }
  m =
    /^(.+?) deals? (\d+|X) damage divided as you choose among (one or two|one, two, or three|any number of) targets$/.exec(
      s,
    );
  if (m) {
    const source = parseObjectRef(m[1] as string, ctx);
    const amount = parseAmount(m[2] as string, ctx);
    if (source !== null && amount !== null) {
      const max = m[3] === "one or two" ? 2 : m[3] === "one, two, or three" ? 3 : Number.MAX_SAFE_INTEGER;
      const to: Ref = {
        kind: "Target",
        slot: ctx.nextSlot,
        min: 1,
        max,
        spec: {
          players: "any",
          filter: {
            zone: "battlefield",
            anyTypes: ["Creature", "Planeswalker", "Battle"],
            text: "creature, planeswalker or battle",
          },
        },
        text: `${m[3]} targets`,
      };
      ctx.nextSlot += 1;
      return { kind: "DealDamage", source, amount, to, divided: true };
    }
  }
  m = /^(.+?) deals? damage equal to (.+) to (.+)$/.exec(s);
  if (m) {
    const source = parseObjectRef(m[1] as string, ctx);
    if (source !== null) {
      const rest = `${m[2] as string} to ${m[3] as string}`;
      const parts = rest.split(" to ");
      // "~ deals damage equal to its power": "its" is the source of the damage
      const savedIt = ctx.it;
      for (let i = 1; i < parts.length; i++) {
        ctx.it = source;
        const amount = parseEqualTo(parts.slice(0, i).join(" to "), ctx);
        ctx.it = savedIt;
        if (amount === null) continue;
        const to = parseRecipients(parts.slice(i).join(" to "), ctx);
        if (to !== null) return { kind: "DealDamage", source, amount, to };
      }
    }
  }
  m =
    /^(.+?) gets? ([+-][\dX]+\/[+-][\dX]+)(?: and gains? (.+?))?( until end of turn| until your next turn)$/.exec(
      s,
    );
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    const pump = parsePump(m[2] as string, ctx);
    const kws = m[3] === undefined ? [] : parseKeywordList(m[3]);
    const dur = duration(m[4]);
    if (what !== null && pump !== null && kws !== null && dur !== null) {
      const out: Effect = {
        kind: "Pump",
        what,
        power: pump.power,
        toughness: pump.toughness,
        keywords: kws,
        duration: dur,
      };
      return pump.negative ? { ...out, negative: true } : out;
    }
  }
  m =
    /^(.+?) gains? ([a-z ,]+?) and gets? ([+-][\dX]+\/[+-][\dX]+)( until end of turn| until your next turn)$/.exec(
      s,
    );
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    const pump = parsePump(m[3] as string, ctx);
    const kws = parseKeywordList(m[2] as string);
    const dur = duration(m[4]);
    if (what !== null && pump !== null && kws !== null && dur !== null) {
      const out: Effect = {
        kind: "Pump",
        what,
        power: pump.power,
        toughness: pump.toughness,
        keywords: kws,
        duration: dur,
      };
      return pump.negative ? { ...out, negative: true } : out;
    }
  }
  m = /^(.+?) gains? (.+?)( until end of turn| until your next turn)$/.exec(s);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    const kws = parseKeywordList(m[2] as string);
    const dur = duration(m[3]);
    if (what !== null && kws !== null && dur !== null)
      return { kind: "Pump", what, power: 0, toughness: 0, keywords: kws, duration: dur };
  }
  m = /^(.+?) gains? ([a-z ,]+)$/.exec(s);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    const kws = parseKeywordList(m[2] as string);
    if (what !== null && kws !== null && what.kind !== "Target" && what.kind !== "All") {
      return { kind: "Pump", what, power: 0, toughness: 0, keywords: kws, duration: "Permanent" };
    }
  }
  // CR 701.10d: "double its power" gives +X/+0 where X is its power; only for a single object
  m = /^double (~'s|its|target creature's) power( and toughness)? until end of turn$/.exec(s);
  const dbl =
    m ??
    /^double the power( and toughness)? of (target creature|target creature you control|~) until end of turn$/.exec(
      s,
    );
  if (dbl) {
    const whoText = m
      ? m[1] === "~'s"
        ? "~"
        : m[1] === "its"
          ? "it"
          : "target creature"
      : (dbl[2] as string);
    const what = parseObjectRef(whoText, ctx);
    const both = (m ? m[2] : dbl[1]) !== undefined;
    if (what !== null && (what.kind === "Self" || what.kind === "Target" || what.kind === "TriggerObject")) {
      return {
        kind: "Pump",
        what,
        power: { kind: "PowerOf", of: what },
        toughness: both ? { kind: "ToughnessOf", of: what } : 0,
        keywords: [],
        duration: "EndOfTurn",
      };
    }
  }
  m = /^(.+?) phases? out$/.exec(s);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (
      what !== null &&
      (what.kind === "Target" ||
        what.kind === "Self" ||
        what.kind === "Previous" ||
        what.kind === "TriggerObject")
    )
      return { kind: "PhaseOut", what };
  }
  // "Target creature gets -1/-1 until end of turn for each Swamp you control"
  m = /^(.+?) gets? ([+-])1\/([+-])1 until end of turn for each (.+)$/.exec(s);
  if (m && m[2] === m[3]) {
    const what = parseObjectRef(m[1] as string, ctx);
    const f = parseFilter(m[4] as string);
    if (what !== null && f !== null) {
      const per: Amount = { kind: "Count", filter: f };
      const out: Effect = {
        kind: "Pump",
        what,
        power: per,
        toughness: per,
        keywords: [],
        duration: "EndOfTurn",
      };
      return m[2] === "-" ? { ...out, negative: true } : out;
    }
  }
  m = /^(.+?) can't (be blocked|block) this turn$/.exec(s);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null)
      return {
        kind: "CombatRestriction",
        what,
        restriction: m[2] === "block" ? "CantBlock" : "CantBeBlocked",
        duration: "EndOfTurn",
      };
  }
  m = /^(.+?) fights? (.+)$/.exec(s);
  if (m) {
    const a = parseObjectRef(m[1] as string, ctx);
    const saved = ctx.it;
    const b = parseObjectRef(m[2] as string, ctx);
    ctx.it = saved;
    if (a !== null && b !== null) return { kind: "Fight", a, b };
  }
  return null;
}

function searchDestination(
  text: string,
): { to: "hand" | "battlefield" | "top" | "graveyard"; tapped: boolean } | null {
  switch (text) {
    case "into your hand":
    case "into their hand":
      return { to: "hand", tapped: false };
    case "onto the battlefield":
      return { to: "battlefield", tapped: false };
    case "onto the battlefield tapped":
      return { to: "battlefield", tapped: true };
    case "on top of your library":
    case "on top of their library":
      return { to: "top", tapped: false };
    case "into your graveyard":
      return { to: "graveyard", tapped: false };
    default:
      return null;
  }
}

/** "search your library for up to two basic land cards, reveal them, put them into your hand, then shuffle" */
function parseSearch(vp: string, player: Ref): Effect | null {
  const tutor =
    /^search your library for (a|an) (.+?)(, reveal it)?, then shuffle and put (?:that|the) card on top$/.exec(
      vp,
    );
  if (tutor) {
    const filter = parseFilter(tutor[2] as string, "library");
    if (filter === null || filter.zone !== "library") return null;
    return {
      kind: "SearchLibrary",
      player,
      filter,
      count: 1,
      to: "top",
      tapped: false,
      reveal: tutor[3] !== undefined,
      shuffle: true,
    };
  }
  const split =
    /^search your library for up to two basic land cards, reveal those cards, put one onto the battlefield tapped and the other into your hand, then shuffle$/.test(
      vp,
    );
  if (split) {
    const filter = parseFilter("basic land cards", "library");
    if (filter === null) return null;
    return {
      kind: "SearchLibrary",
      player,
      filter,
      count: 2,
      to: "split",
      tapped: true,
      reveal: true,
      shuffle: true,
    };
  }
  const m =
    /^search (?:your|their) library for (.+?), (?:reveal (?:it|them|that card|those cards), )?(?:and )?put (?:it|them|that card|those cards) (into (?:your|their) hand|onto the battlefield(?: tapped)?|on top of (?:your|their) library|into your graveyard)(, then shuffle| and shuffle|)$/.exec(
      vp,
    );
  if (!m) return null;
  const dest = searchDestination((m[2] as string).replace("their hand", "your hand"));
  if (dest === null) return null;
  const what = /^(a|an|up to (\w+)|(\w+)) (.+)$/.exec(m[1] as string);
  if (!what) return null;
  const count = what[1] === "a" || what[1] === "an" ? 1 : parseNumber((what[2] ?? what[3]) as string);
  if (count === undefined) return null;
  const filter = parseFilter(what[4] as string, "library");
  if (filter === null || filter.zone !== "library") return null;
  const reveal = /, reveal /.test(vp);
  return {
    kind: "SearchLibrary",
    player,
    filter,
    count,
    to: dest.to,
    tapped: dest.tapped,
    reveal,
    shuffle: m[3] !== "",
  };
}

/** T-183b: "burden counter on ~" after "for each" (The One Ring): the source's counters of that kind. */
function countersOnSelf(text: string): Amount | null {
  const m = /^([+\-\w/]+) counter on ~$/.exec(text);
  return m ? { kind: "CountersOn", what: { kind: "Self" }, counter: m[1] as string } : null;
}

/** A verb phrase in base form ("draw two cards") with its player subject. */
function parseVerbPhrase(vp: string, player: Ref, ctx: ParseCtx, imperative = false): Effect | null {
  let m: RegExpExecArray | null;
  const verb = vp.split(" ")[0] as string;
  // "discards two cards" with no subject is a continuation, not an order to you
  if (imperative && BASE[verb] !== undefined) return null;
  const base = BASE[verb] ?? verb;
  const v = base + vp.slice(verb.length);
  m = /^draw (a card|an additional card|that many cards|\w+ cards?)$/.exec(v);
  if (m) {
    const amount = parseCount(m[1] as string, ctx);
    if (amount !== null) return { kind: "Draw", player, amount };
  }
  m = /^draw cards equal to (.+)$/.exec(v);
  if (m) {
    const amount = parseEqualTo(m[1] as string, ctx);
    if (amount !== null) return { kind: "Draw", player, amount };
  }
  m = /^draw a card for each (.+)$/.exec(v);
  if (m) {
    const per = countersOnSelf(m[1] as string);
    if (per !== null) return { kind: "Draw", player, amount: per };
    const f = parseFilter(m[1] as string);
    if (f !== null) return { kind: "Draw", player, amount: { kind: "Count", filter: f } };
  }
  m = /^discard (a card|\w+ cards)( at random)?$/.exec(v);
  if (m) {
    const amount = parseCount(m[1] as string, ctx);
    if (amount !== null) return { kind: "Discard", player, amount, mode: m[2] ? "random" : "choice" };
  }
  if (/^discard (?:their|your) hand$/.test(v)) return { kind: "Discard", player, amount: 0, mode: "hand" };
  m = /^(gain|lose) (\d+|X|that much) life$/.exec(v);
  if (m) {
    const amount = parseAmount(m[2] as string, ctx);
    if (amount !== null) return { kind: m[1] === "gain" ? "GainLife" : "LoseLife", player, amount };
  }
  m = /^(gain|lose) life equal to (.+)$/.exec(v);
  if (m) {
    const amount = parseEqualTo(m[2] as string, ctx);
    if (amount !== null) return { kind: m[1] === "gain" ? "GainLife" : "LoseLife", player, amount };
  }
  m = /^(gain|lose) 1 life for each (.+)$/.exec(v);
  if (m) {
    const per = countersOnSelf(m[2] as string);
    if (per !== null) return { kind: m[1] === "gain" ? "GainLife" : "LoseLife", player, amount: per };
    const f = parseFilter(m[2] as string);
    if (f !== null)
      return {
        kind: m[1] === "gain" ? "GainLife" : "LoseLife",
        player,
        amount: { kind: "Count", filter: f },
      };
  }
  m = /^(scry|surveil) (\d+|X)$/.exec(v);
  if (m) {
    const amount = parseAmount(m[2] as string, ctx);
    if (amount !== null) return { kind: m[1] === "scry" ? "Scry" : "Surveil", player, amount };
  }
  m = /^mill (a card|\w+ cards)$/.exec(v);
  if (m) {
    const amount = parseCount(m[1] as string, ctx);
    if (amount !== null) return { kind: "Mill", player, amount };
  }
  m = /^sacrifice (.+?)(?: of their choice)?$/.exec(v);
  if (m) {
    const obj = m[1] as string;
    if (obj === "~") return { kind: "Sacrifice", player, what: { kind: "Self" } };
    if (/^(?:it|that creature|that permanent|them)$/.test(obj) && ctx.it !== null)
      return { kind: "Sacrifice", player, what: ctx.it };
    const c = /^(a|an|one|two|three|four|five|X|another) (other )?(.+)$/.exec(obj);
    if (c) {
      const count = c[1] === "another" ? 1 : parseAmount(c[1] as string, ctx);
      const f = parseFilter(c[3] as string);
      if (count !== null && f !== null) {
        const other = c[1] === "another" || c[2] !== undefined;
        return {
          kind: "Sacrifice",
          player,
          what: { kind: "Choose", filter: other ? { ...f, other: true } : f, count },
        };
      }
    }
  }
  m = /^create (.+)$/.exec(v);
  if (m) {
    const copy = /^a token that's a copy of (.+?)(?:, except (.+))?$/.exec(m[1] as string);
    if (copy) {
      const what = parseObjectRef(copy[1] as string, ctx);
      const except = copy[2] === undefined ? undefined : parseCopyExcept(copy[2]);
      // the engine creates the token: later "it" / "that token" has no referent here (stays Manual)
      ctx.it = null;
      if (what !== null && except !== null) {
        const out: Effect = { kind: "Copy", what, object: "Permanent", newTargets: false };
        return except === undefined ? out : { ...out, except };
      }
    }
    const e = parseCreate(m[1] as string, player, ctx);
    if (e !== null) return e;
  }
  if (v === "investigate") {
    return { kind: "CreateToken", controller: player, count: 1, token: predefinedToken("Clue") as TokenSpec };
  }
  m = /^gets? (a|an|one|two|three|X|\d+) poison counters?$/.exec(v);
  if (m) {
    const amount = parseAmount(m[1] as string, ctx);
    if (amount !== null) return { kind: "AddCounters", what: player, counter: "poison", amount };
  }
  m = /^regenerate (.+)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "Regenerate", what };
  }
  m = /^put (a|an|one|two|three|four|five|six|X|\d+|that many) (\S+) counters? on (.+)$/.exec(v);
  if (m) {
    const amount = parseAmount(m[1] as string, ctx);
    const what = parseObjectRef(m[3] as string, ctx);
    if (amount !== null && what !== null)
      return { kind: "AddCounters", what, counter: m[2] as string, amount };
  }
  // T-183b: The Ozolith (CR 122.5 move, 122.8 put the same counters)
  m = /^put those counters on (.+)$/.exec(v);
  if (m && ctx.it?.kind === "TriggerObject") {
    const to = parseObjectRef(m[1] as string, ctx);
    if (to !== null) return { kind: "MoveCounters", from: "TriggerLki", to };
  }
  m = /^move all counters from ~ onto (.+)$/.exec(v);
  if (m) {
    const to = parseObjectRef(m[1] as string, ctx);
    if (to !== null) return { kind: "MoveCounters", from: "Self", to };
  }
  m = /^remove (a|an|one|two|three|X|\d+|all) (\S+) counters? from (.+)$/.exec(v);
  if (m) {
    const amount = m[1] === "all" ? "all" : parseAmount(m[1] as string, ctx);
    const what = parseObjectRef(m[3] as string, ctx);
    if (amount !== null && what !== null)
      return { kind: "RemoveCounters", what, counter: m[2] as string, amount };
  }
  m =
    /^put (a|an|up to one|up to two|one|two) (.+?) from (?:your|their) hand onto the battlefield( tapped)?$/.exec(
      v,
    );
  if (m) {
    const count = m[1]?.startsWith("up to")
      ? parseNumber((m[1] as string).slice(6))
      : parseNumber(m[1] as string);
    const f = parseFilter(`${m[2] as string} from your hand`, "hand");
    if (count !== undefined && f !== null)
      return { kind: "PutOntoBattlefield", player, filter: f, count, tapped: m[3] !== undefined };
  }
  m = /^put (.+?) on (top|the bottom) of (?:its owner's|their owners'|their owner's|your) library$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "PutIntoLibrary", what, position: m[2] === "top" ? "top" : "bottom" };
  }
  m =
    /^(?:put|return) (.+?) (?:from (?:your|a) graveyard )?onto the battlefield( tapped)?( under your control)?$/.exec(
      v,
    );
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx, "graveyard");
    if (what !== null && refZone(what) !== "battlefield") {
      const out: Effect = { kind: "ReturnFromGraveyard", what, to: "battlefield" };
      return { ...out, ...(m[2] ? { tapped: true } : {}), ...(m[3] ? { underYourControl: true } : {}) };
    }
  }
  m =
    /^return (.+?) to (?:the battlefield)( tapped)?( under (?:your|its owner's|their owner's|their owners') control)?$/.exec(
      v,
    );
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx, "graveyard");
    if (what !== null) {
      const out: Effect = { kind: "ReturnFromGraveyard", what, to: "battlefield" };
      return {
        ...out,
        ...(m[2] ? { tapped: true } : {}),
        ...(m[3]?.includes("your") ? { underYourControl: true } : {}),
      };
    }
  }
  m = /^return (a|an|one|two) (.+?) you control to (?:its owner's|their owner's) hand$/.exec(v);
  if (m) {
    const count = parseNumber(m[1] as string);
    const f = parseFilter(`${m[2] as string} you control`);
    if (count !== undefined && f !== null)
      return { kind: "Bounce", what: { kind: "Choose", filter: f, count } };
  }
  m = /^return (.+?) to (?:its owner's|their owners'|their owner's) hands?$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) {
      if (refZone(what) === "graveyard") return { kind: "ReturnFromGraveyard", what, to: "hand" };
      return { kind: "Bounce", what };
    }
  }
  m = /^return (.+?) to your hand$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx, "graveyard");
    if (what !== null) {
      const zone = refZone(what);
      if (zone === "graveyard" || what.kind === "Self")
        return { kind: "ReturnFromGraveyard", what, to: "hand" };
      if (zone === "battlefield") return { kind: "Bounce", what };
    }
  }
  if (/^shuffle (?:your|their) graveyard into (?:your|their) library$/.test(v))
    return {
      kind: "PutIntoLibrary",
      what: { kind: "ZoneOf", zone: "graveyard", player },
      position: "shuffle",
    };
  m = /^shuffle (?:your|their) library$/.exec(v);
  if (m || v === "shuffle") return { kind: "Shuffle", player };
  m = /^shuffle (.+?) into (?:its owner's|their owners'|your|their) library$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx, "graveyard");
    if (what !== null) return { kind: "PutIntoLibrary", what, position: "shuffle" };
  }
  // "Destroy target artifact, target creature, target enchantment, and target land": several targets
  m = /^destroy (target .+(?:, | and )target .+)$/.exec(v);
  if (m) {
    const parts = (m[1] as string).split(/, and |, | and /);
    if (parts.every((p) => /^target [a-z]+$/.test(p))) {
      const refs: Ref[] = [];
      for (const p of parts) {
        const r = parseObjectRef(p, ctx);
        if (r === null || r.kind !== "Target") return null;
        refs.push(r);
      }
      ctx.it = null;
      return { kind: "Destroy", what: { kind: "Union", refs } };
    }
  }
  m = /^destroy (.+)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "Destroy", what };
  }
  m = /^exile (.+) until ~ leaves the battlefield$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null && (what.kind === "Target" || what.kind === "All"))
      return { kind: "Exile", what, until: "SourceLeaves" };
  }
  // T-198: "exile a creature card from your graveyard", "exile two cards from your graveyard": the player chooses
  // (a cost before "If you do", CR 118.12)
  m =
    /^exile (a|an|one|two|three|four|five|six|seven|eight|another) (other )?(.+?) from your graveyard$/.exec(
      v,
    );
  if (m && !/^(?:this|that|~)/.test(m[3] as string)) {
    const count = m[1] === "another" ? 1 : parseNumber(m[1] as string);
    const f = parseFilter(`${m[3] as string} from your graveyard`, "graveyard");
    const other = m[1] === "another" || m[2] !== undefined;
    if (count !== undefined && f !== null && f.zone === "graveyard")
      return { kind: "Exile", what: { kind: "Choose", filter: other ? { ...f, other: true } : f, count } };
  }
  m = /^exile (.+)$/.exec(v);
  if (m && !/ until /.test(v)) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "Exile", what };
  }
  // "you may have that player lose 1 life": the player loses the life (no choice of theirs)
  m = /^have (that player|target player|target opponent|each opponent) lose (\d+) life$/.exec(v);
  if (m) {
    const who = parsePlayerRef(m[1] as string, ctx);
    if (who !== null) return { kind: "LoseLife", player: who, amount: Number(m[2]) };
  }
  m = /^have (~ deal \d+ damage to .+)$/.exec(v);
  if (m) {
    const dmg = parseObjectClause(m[1] as string, ctx);
    if (dmg !== null && dmg.kind === "DealDamage") return dmg;
  }
  // T-198: "tap two untapped creatures you control": the player chooses which (a cost before "If you do")
  m = /^tap (an|one|two|three|four|five) untapped (.+?) you control$/.exec(v);
  if (m) {
    const count = parseNumber(m[1] as string);
    const f = parseFilter(`${m[2] as string} you control`);
    if (count !== undefined && f !== null)
      return { kind: "Tap", what: { kind: "Choose", filter: { ...f, tapped: false }, count } };
  }
  m = /^tap (.+)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "Tap", what };
  }
  m = /^untap up to (one|two|three|four|five) (.+)$/.exec(v);
  if (m && !/target/.test(v)) {
    const count = parseNumber(m[1] as string);
    const f = parseFilter(m[2] as string);
    // "Untap up to three lands": any lands, not only yours (CR 701.26b)
    if (count !== undefined && f !== null)
      return { kind: "Untap", what: { kind: "Choose", filter: f, count, upTo: true } };
  }
  m = /^double the number of (\S+) counters on (~|it|target creature|each creature you control)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[2] as string, ctx);
    if (what !== null)
      return {
        kind: "AddCounters",
        what,
        counter: m[1] as string,
        amount: { kind: "CountersOn", what, counter: m[1] as string },
      };
  }
  m = /^untap (.+)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "Untap", what };
  }
  m = /^counter (.+)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx, "stack");
    if (what !== null && (refZone(what) === "stack" || what.kind === "TriggerObject"))
      return { kind: "Counter", what };
  }
  m = /^gain control of (.+?)( until end of turn)?$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "GainControl", what, duration: m[2] ? "EndOfTurn" : "Permanent" };
  }
  m = /^add (.+)$/.exec(v);
  if (m) {
    const mana = parseMana(m[1] as string, ctx);
    if (mana !== null) return { kind: "AddMana", mana };
  }
  if (v === "proliferate") return { kind: "Proliferate" };
  if (v === "populate") return { kind: "Populate" };
  // CR 605.1b: "Its controller adds an additional {G}" / "Add an additional {B}" in a mana trigger
  m = /^adds? an additional (.+)$/.exec(v);
  if (m) {
    const mana = parseMana(m[1] as string, ctx);
    if (mana !== null)
      return player.kind === "You" ? { kind: "AddMana", mana } : { kind: "AddMana", mana, player };
  }
  m = /^look at (target player's|target opponent's) hand$/.exec(v);
  if (m) {
    const who = parsePlayerRef((m[1] as string).replace(/'s$/, ""), ctx);
    if (who !== null)
      return { kind: "Reveal", what: { kind: "ZoneOf", zone: "hand", player: who }, private: true };
  }
  m = /^discover (\d+|X)$/.exec(v);
  if (m) {
    const amount = parseAmount(m[1] as string, ctx);
    if (amount !== null) return { kind: "Discover", player, amount };
  }
  // T-193: "You get an experience counter" (CR 122.1: counters on a player).
  m = /^get (an?|one|two|three|\d+) (\S+) counters?$/.exec(v);
  if (m && !/^\{/.test(m[2] as string)) {
    const amount = parseNumber(m[1] as string);
    if (amount !== undefined) return { kind: "AddCounters", what: player, counter: m[2] as string, amount };
  }
  m = /^adapt (\d+)$/.exec(v);
  if (m && imperative) return { kind: "Adapt", amount: Number(m[1]) };
  // T-193, CR 701.66a: "Earthbend N" = "Target land you control becomes a 0/0 land creature with haste in
  // addition to its other types. Put N +1/+1 counters on it. When that land dies or is put into exile, return
  // it to the battlefield tapped under your control." "That land" afterwards is the earthbended land.
  // T-193, CR 701.65a: "airbend up to one other target nonland permanent".
  m = /^airbend (.+)$/.exec(v);
  if (m && player.kind === "You") {
    const what = parseObjectRef(m[1] as string, ctx) ?? creatureOrSpell(m[1] as string, ctx);
    if (what !== null) return { kind: "Airbend", what };
  }
  m = /^earthbend (\d+|X)$/.exec(v);
  if (m && player.kind === "You") {
    const amount = parseAmount(m[1] as string, ctx);
    const what = parseObjectRef("target land you control", ctx);
    if (amount !== null && what !== null) {
      ctx.it = what;
      return { kind: "Earthbend", what, amount };
    }
  }
  m = /^(reveal|look at) the top card of your library$/.exec(v);
  if (m) {
    const what: Ref = { kind: "TopOfLibrary", player, count: 1 };
    ctx.it = { kind: "Previous" };
    return { kind: "Reveal", what, private: m[1] === "look at" };
  }
  m = /^put (it|that card|them|those cards) into (?:your|its owner's|their owner's) hand$/.exec(v);
  if (m && ctx.it !== null) return { kind: "ReturnFromGraveyard", what: ctx.it, to: "hand" };
  if (v === "play an additional land this turn") return { kind: "AdditionalLandPlay", player, count: 1 };
  if (v === "win the game" || v === "lose the game")
    return { kind: "GameResult", player, result: v === "win the game" ? "win" : "lose" };
  m = /^transform (.+)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "Transform", what };
  }
  if (v === "become the monarch") return { kind: "BecomeMonarch", player };
  if (v === "take an extra turn after this one") return { kind: "ExtraTurn", player };
  if (v === "prevent all combat damage that would be dealt this turn") return { kind: "PreventCombatDamage" };
  m = /^exile (target player's|each opponent's|your|their|that player's) graveyard$/.exec(v);
  if (m) {
    const owner = m[1] as string;
    const who: Ref | null =
      owner === "target player's"
        ? parsePlayerRef("target player", ctx)
        : owner === "each opponent's"
          ? { kind: "Players", who: "opponents" }
          : owner === "your"
            ? { kind: "You" }
            : ctx.player;
    if (who !== null) return { kind: "Exile", what: { kind: "ZoneOf", zone: "graveyard", player: who } };
  }
  if (v === "exile all graveyards" || v === "exile all cards from all graveyards") {
    return {
      kind: "Exile",
      what: { kind: "ZoneOf", zone: "graveyard", player: { kind: "Players", who: "each" } },
    };
  }
  m = /^attach (it|~|that Equipment|that Aura) to (.+)$/.exec(v);
  if (m) {
    const what = m[1] === "~" ? ({ kind: "Self" } as Ref) : parseObjectRef(m[1] as string, ctx);
    const to = parseObjectRef(m[2] as string, ctx);
    if (what !== null && to !== null && to.kind === "Target") return { kind: "Attach", what, to };
  }
  m = /^goad (.+)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx);
    if (what !== null) return { kind: "Goad", what };
  }
  m = /^copy (.+)$/.exec(v);
  if (m) {
    const what = parseObjectRef(m[1] as string, ctx, "stack");
    if (what !== null && (refZone(what) === "stack" || what.kind === "TriggerObject"))
      return { kind: "Copy", what, object: "Spell", newTargets: false };
  }
  m = /^pay (\{[^ ]+\}|\d+ life)$/.exec(v);
  if (m) {
    const cost = /life$/.test(m[1] as string)
      ? parseCost(`Pay ${m[1]}`, ctx)
      : parseCost(m[1] as string, ctx);
    return { kind: "Pay", player, cost };
  }
  const search = parseSearch(v, player);
  if (search !== null) return search;
  return null;
}

/** The zone a reference's filter names, if any. */
function refZone(ref: Ref): string | undefined {
  if (ref.kind === "Target") return ref.spec.filter?.zone;
  if (ref.kind === "All") return ref.filter.zone;
  return undefined;
}

/** Splits "<player subject> <verb phrase>" (or imperative, subject you). */
function splitSubject(s: string, ctx: ParseCtx): { player: Ref; vp: string } | null {
  const lower = s.charAt(0).toLowerCase() + s.slice(1);
  for (const subj of PLAYER_SUBJECTS) {
    if (lower.startsWith(`${subj} `)) {
      const player = parsePlayerRef(subj, ctx);
      if (player === null) return null;
      return { player, vp: lower.slice(subj.length + 1) };
    }
  }
  return null;
}

const MOVES: ReadonlySet<Effect["kind"]> = new Set([
  "Exile",
  "Destroy",
  "Bounce",
  "PutIntoLibrary",
  "ReturnFromGraveyard",
  "Sacrifice",
  "Mill",
  "CreateToken",
]);

/** Runs a parse attempt; on failure the context (slots, antecedents) is restored. */
function attempt<T>(ctx: ParseCtx, f: () => T | null): T | null {
  const snapshot = { ...ctx };
  const r = f();
  if (r === null) Object.assign(ctx, snapshot);
  return r;
}

/** One clause: object-subject templates, then player-subject or imperative verb phrases. */
export function parseClause(s: string, ctx: ParseCtx, subject?: Ref): Effect | null {
  const e = attempt(ctx, () => parseClauseInner(s, ctx, subject));
  // after a zone change, "it" / "those cards" are the moved objects (CR 400.7), found via the interpreter's memory
  if (e !== null && MOVES.has(e.kind)) ctx.it = { kind: "Previous" };
  return e;
}

function parseClauseInner(s: string, ctx: ParseCtx, subject?: Ref): Effect | null {
  const lower = s.charAt(0).toLowerCase() + s.slice(1);
  if (subject !== undefined) {
    ctx.subject = subject;
    return parseVerbPhrase(lower, subject, ctx);
  }
  if (
    /^After this (?:phase|main phase), there is an additional combat phase(?: followed by an additional main phase)?$/.test(
      s,
    )
  ) {
    return { kind: "ExtraCombat", untap: false };
  }
  const obj = attempt(ctx, () => parseObjectClause(lower, ctx));
  if (obj !== null) return obj;
  // "Elves you control get +2/+2 …": a subtype subject keeps its capital
  const firstWord = s.split(" ")[0] as string;
  if (subtypeOf(firstWord) !== undefined) {
    const objCap = attempt(ctx, () => parseObjectClause(s, ctx));
    if (objCap !== null) return objCap;
  }
  const viaSubject = attempt(ctx, () => {
    const split = splitSubject(s, ctx);
    if (split === null) return null;
    ctx.subject = split.player;
    return parseVerbPhrase(split.vp, split.player, ctx);
  });
  if (viaSubject !== null) return viaSubject;
  const actor: Ref = ctx.actor ?? { kind: "You" };
  ctx.subject = actor;
  return attempt(ctx, () => parseVerbPhrase(lower, actor, ctx, true));
}

/** A continuation clause ("discards two cards"): its own subject, else the previous clause's subject. */
function parseContinuation(s: string, ctx: ParseCtx): Effect | null {
  const own = parseClause(s, ctx);
  if (own !== null) return own;
  return ctx.subject === null ? null : parseClause(s, ctx, ctx.subject);
}

/** A sentence body: one clause, or clauses joined by ", then" / " and " / ", and". */
function parseBody(s: string, ctx: ParseCtx): Effect {
  const whole = parseClause(s, ctx);
  if (whole !== null) return whole;
  for (const sep of [", then ", " and then "]) {
    const parts = splitOutsideQuotes(s, sep);
    if (parts.length < 2) continue;
    const seq = attempt(ctx, () => {
      const steps: Effect[] = [];
      for (const [i, p] of parts.entries()) {
        const e = i === 0 ? parseClause(p.trim(), ctx) : parseContinuation(p.trim(), ctx);
        if (e === null) return null;
        steps.push(e);
      }
      return steps;
    });
    if (seq !== null) return { kind: "Sequence", steps: seq };
  }
  const andParts = splitOutsideQuotes(s, " and ");
  for (let i = 1; i < andParts.length; i++) {
    const left = andParts.slice(0, i).join(" and ").replace(/,$/, "");
    const right = andParts.slice(i).join(" and ");
    const pair = attempt(ctx, () => {
      const l = parseClause(left, ctx);
      if (l === null) return null;
      const r = parseContinuation(right, ctx);
      return r === null ? null : [l, r];
    });
    if (pair !== null) return { kind: "Sequence", steps: pair };
  }
  return manual(s);
}

const MAY =
  /^(you|target player|target opponent|each player|each opponent|that player|its controller|they|defending player) may (.+)$/i;

function lastStep(steps: Effect[]): Effect | undefined {
  return steps[steps.length - 1];
}

/** Applies a sentence to the step list (handles "If you do", "instead", "Otherwise", "unless"). */
/**
 * T-193: "[up to one] [other] target creature or spell" (Aang, Swift Savior): one target slot that is a creature on
 * the battlefield or a spell on the stack.
 */
function creatureOrSpell(text: string, ctx: ParseCtx): Ref | null {
  const m = /^(up to one )?(other |another )?target creature or spell$/.exec(text);
  if (!m) return null;
  const slot = ctx.nextSlot;
  ctx.nextSlot += 1;
  const min = m[1] ? 0 : 1;
  const other = m[2] ? { other: true } : {};
  const ref = (filter: Filter): Ref => ({ kind: "Target", slot, min, max: 1, spec: { filter }, text });
  const it: Ref = {
    kind: "Union",
    refs: [
      ref({ zone: "battlefield", types: ["Creature"], text: "creature", ...other }),
      ref({ zone: "stack", text: "spell", ...other }),
    ],
  };
  ctx.it = it;
  return it;
}

/** A reflexive trigger's text (CR 603.12), with its own intervening "if" ("When you do, if it has four or more …"). */
function reflexiveBody(text: string, ctx: ParseCtx): Effect {
  const m = /^if (.+?), (.+)$/.exec(text);
  if (m) {
    const condition = parseCondition(m[1] as string, ctx);
    if (condition.kind !== "Manual")
      return { kind: "Conditional", condition, ifTrue: parseSentence(m[2] as string, ctx) };
  }
  return parseSentence(text, ctx);
}

function addSentence(sentence: string, steps: Effect[], ctx: ParseCtx): void {
  let s = sentence.trim().replace(/^Then,? /, "");
  let m: RegExpExecArray | null;
  const prev = lastStep(steps);
  m = /^If you do, (.+)$/.exec(s);
  if (m && prev?.kind === "Optional" && prev.ifDone === undefined) {
    steps[steps.length - 1] = { ...prev, ifDone: parseSentence(m[1] as string, ctx) };
    return;
  }
  m =
    /^Spend this mana only to cast (?:a |an )?(.+? spells?)( of the chosen type)? or activate (?:abilities|an ability) of (?:a |an )?(.+)$/.exec(
      s,
    );
  if (m && prev?.kind === "AddMana" && prev.spendOnly === undefined) {
    const f = parseFilter(`${m[1] as string}${m[2] ?? ""}`, "stack");
    // "creature sources" are creatures; "a creature source of the chosen type" is a creature of that type
    const src = (m[3] as string).replace(/ sources\b/, "s").replace(/ source\b/, "");
    const g = parseFilter(src);
    if (f !== null && f.zone === "stack" && g !== null && g.zone === "battlefield") {
      steps[steps.length - 1] = { ...prev, spendOnly: f, spendOnlyAbilities: g };
      return;
    }
  }
  m =
    /^Spend this mana only to cast (?:a |an )?(.+? spells?)( of the chosen type)?(, and that spell can't be countered)?$/.exec(
      s,
    );
  if (m && prev?.kind === "AddMana" && prev.spendOnly === undefined) {
    const f = parseFilter(`${m[1] as string}${m[2] ?? ""}`, "stack");
    if (f !== null && f.zone === "stack") {
      steps[steps.length - 1] = {
        ...prev,
        spendOnly: f,
        ...(m[3] !== undefined ? { uncounterable: true } : {}),
      };
      return;
    }
  }
  m = /^When you do, (.+)$/.exec(s);
  if (m && prev?.kind === "Optional" && prev.ifDone === undefined) {
    steps[steps.length - 1] = {
      ...prev,
      ifDone: { kind: "Reflexive", effect: reflexiveBody(m[1] as string, ctx) },
    };
    return;
  }
  m = /^When you do, (.+)$/.exec(s);
  if (m && prev !== undefined && prev.kind !== "Optional" && prev.kind !== "Conditional") {
    // CR 603.12: a reflexive trigger after a step that may not happen (a sacrifice of a permanent that left)
    steps.push({
      kind: "Conditional",
      condition: { kind: "DidPrevious" },
      ifTrue: { kind: "Reflexive", effect: reflexiveBody(m[1] as string, ctx) },
    });
    return;
  }
  // T-193: "It gains trample until end of turn." / "That creature gains trample …" right after a reflexive
  // trigger's "… target creature …" is part of that reflexive trigger (CR 603.12: Earthbender Ascension, under its
  // intervening "if"; Inti, Spined Tyrranax after "you may …"), never a step of the parent.
  const reflexive =
    prev?.kind === "Conditional" ? prev.ifTrue : prev?.kind === "Optional" ? prev.ifDone : undefined;
  if (/^(?:It|That creature) /.test(s) && reflexive?.kind === "Reflexive" && ctx.it?.kind === "Target") {
    const more = parseSentence(s, ctx);
    if (more.kind !== "Manual") {
      const inner = reflexive.effect;
      const joined: Effect =
        inner.kind === "Conditional" && inner.otherwise === undefined
          ? { ...inner, ifTrue: { kind: "Sequence", steps: [inner.ifTrue, more] } }
          : { kind: "Sequence", steps: [inner, more] };
      const r: Effect = { kind: "Reflexive", effect: joined };
      if (prev?.kind === "Conditional") steps[steps.length - 1] = { ...prev, ifTrue: r };
      else if (prev?.kind === "Optional") steps[steps.length - 1] = { ...prev, ifDone: r };
      return;
    }
  }
  m = /^If you do, (.+)$/.exec(s);
  if (m && prev !== undefined && prev.kind !== "Optional") {
    steps.push({
      kind: "Conditional",
      condition: { kind: "DidPrevious" },
      ifTrue: parseSentence(m[1] as string, ctx),
    });
    return;
  }
  m = /^If you don't, (.+)$/.exec(s);
  if (m && prev?.kind === "Optional" && prev.ifNotDone === undefined) {
    steps[steps.length - 1] = { ...prev, ifNotDone: parseSentence(m[1] as string, ctx) };
    return;
  }
  m = /^(?:If (?:they|that player) do(?:es)?(?: not|n't)), (.+)$/.exec(s);
  if (m && prev?.kind === "Optional" && prev.ifNotDone === undefined) {
    steps[steps.length - 1] = { ...prev, ifNotDone: parseSentence(m[1] as string, ctx) };
    return;
  }
  m = /^Otherwise, (.+)$/.exec(s);
  if (m && prev?.kind === "Conditional" && prev.otherwise === undefined) {
    steps[steps.length - 1] = { ...prev, otherwise: parseSentence(m[1] as string, ctx) };
    return;
  }
  m = /^If (.+?), (.+) instead$/.exec(s);
  if (m && prev !== undefined) {
    const condition = parseCondition(m[1] as string, ctx);
    steps[steps.length - 1] = {
      kind: "Conditional",
      condition,
      ifTrue: parseSentence(m[2] as string, ctx),
      otherwise: prev,
    };
    return;
  }
  m = /^(?:It has|They have|Those tokens have|The tokens have) "([^"]+)"$/.exec(s);
  const tokenStep =
    prev?.kind === "CreateToken"
      ? prev
      : prev?.kind === "Optional" &&
          prev.effect.kind === "CreateToken" &&
          prev.ifDone === undefined &&
          prev.ifNotDone === undefined
        ? prev.effect
        : null;
  if (m && tokenStep !== null && prev !== undefined) {
    // "It has \"Sacrifice this token: Add {C}.\"": the created tokens have the quoted ability (CR 111.4)
    const created: Effect = {
      ...tokenStep,
      token: { ...tokenStep.token, abilities: [...tokenStep.token.abilities, m[1] as string] },
    };
    steps[steps.length - 1] = prev.kind === "Optional" ? { ...prev, effect: created } : created;
    return;
  }
  m = /^It's an? (enchantment|artifact)$/.exec(s);
  if (m && prev?.kind === "ReturnFromGraveyard" && prev.to === "battlefield" && prev.types === undefined) {
    const type = (m[1] as string).charAt(0).toUpperCase() + (m[1] as string).slice(1);
    steps[steps.length - 1] = { ...prev, types: [type as CardType] };
    return;
  }
  m = /^If (.+?), instead (.+)$/.exec(s);
  if (m && prev !== undefined) {
    const condition = parseCondition(m[1] as string, ctx);
    steps[steps.length - 1] = {
      kind: "Conditional",
      condition,
      ifTrue: parseSentence((m[2] as string).charAt(0).toUpperCase() + (m[2] as string).slice(1), ctx),
      otherwise: prev,
    };
    return;
  }
  m = /^(You gain 1 life|Draw a card|You draw a card) for each creature destroyed this way$/.exec(s);
  if (
    m &&
    prev?.kind === "Destroy" &&
    prev.what.kind === "All" &&
    JSON.stringify(prev.what.filter.types) === '["Creature"]' &&
    prev.what.filter.anyTypes === undefined
  ) {
    // the previous step's count: every object it destroyed is a creature
    const amount: Amount = { kind: "PreviousResult" };
    steps.push(
      /life/.test(m[1] as string)
        ? { kind: "GainLife", player: { kind: "You" }, amount }
        : { kind: "Draw", player: { kind: "You" }, amount },
    );
    return;
  }
  m = /^(?:It|They|A creature destroyed this way|Creatures destroyed this way) can't be regenerated$/.exec(s);
  if (m && prev?.kind === "Destroy") {
    steps[steps.length - 1] = { ...prev, noRegenerate: true };
    return;
  }
  if (/^You may choose new targets for the cop(?:y|ies)$/.test(s) && prev?.kind === "Copy") {
    steps[steps.length - 1] = { ...prev, newTargets: true };
    return;
  }
  m = /^If (.+?), (.+)$/.exec(s);
  if (m) {
    const condition = parseCondition(m[1] as string, ctx);
    steps.push({ kind: "Conditional", condition, ifTrue: parseSentence(m[2] as string, ctx) });
    return;
  }
  s = s.replace(/^Then /, "");
  steps.push(parseSentence(s, ctx));
}

/** One sentence: "you may", "unless … pays", or a plain body. */
const DELAYED =
  /^(.+?) at the beginning of (the next end step|the next turn's upkeep|your next upkeep|the next upkeep)$/;

function parseSentence(sentence: string, ctx: ParseCtx): Effect {
  let m: RegExpExecArray | null;
  let s = sentence;
  const delayed =
    DELAYED.exec(s) ??
    /^At the beginning of (the next end step|your next upkeep|the next turn's upkeep), (.+)$/.exec(s);
  if (delayed) {
    const leading = s.startsWith("At the beginning");
    const when = (leading ? delayed[1] : delayed[2]) as string;
    const body = (leading ? delayed[2] : delayed[1]) as string;
    const effect = parseSentence(body.charAt(0).toUpperCase() + body.slice(1), ctx);
    const step = when.includes("end step") ? "End" : "Upkeep";
    return { kind: "Delayed", step, whose: when.startsWith("your") ? "yourNext" : "next", effect };
  }
  const trailingIf = /^(.+) if (.+)$/.exec(s);
  if (trailingIf && !/^If /.test(s)) {
    const condition = parseCondition(trailingIf[2] as string, ctx);
    if (condition.kind !== "Manual") {
      const then = parseSentence(trailingIf[1] as string, ctx);
      if (then.kind !== "Manual") return { kind: "Conditional", condition, ifTrue: then };
    }
  }
  const where = /^(.+), where X is (.+)$/.exec(s);
  if (where) {
    const x = parseEqualTo(where[2] as string, ctx);
    if (x === null) return manual(sentence);
    const saved = ctx.x;
    ctx.x = x;
    const e = parseSentence(where[1] as string, ctx);
    ctx.x = saved;
    // a filter comparing with X ("toughness X or less") would read the chosen X, not this X: unparsed
    if (JSON.stringify(e).includes('"value":"X"')) return manual(sentence);
    return e;
  }
  const untilEot = /^Until end of turn, (.+?) (gains?|gets?) (.+)$/.exec(s);
  if (untilEot && !/ until /.test(s.slice(19)))
    s = `${untilEot[1]} ${untilEot[2]} ${untilEot[3]} until end of turn`;
  m = /^(.+) unless (.+?) pays? (\{[^ ]+\}|\d+ life)$/.exec(s);
  if (m) {
    const effect = parseSentence(m[1] as string, ctx);
    const payer = parsePlayerRef(m[2] as string, ctx);
    if (payer !== null) {
      const costText = m[3] as string;
      const cost = parseCost(/life$/.test(costText) ? `Pay ${costText}` : costText, ctx);
      if (cost.mana.includes("{X}")) {
        // X in an "unless" cost must be defined by the text ("where X is …"); never a chosen X
        if (ctx.x === null) return manual(s);
        return { kind: "UnlessPays", payer, cost, effect, x: ctx.x };
      }
      return { kind: "UnlessPays", payer, cost, effect };
    }
    return manual(s);
  }
  if (s === "Your opponents can't cast spells this turn")
    return { kind: "CantCastThisTurn", who: "opponents" };
  m = /^Your opponents can't cast (\w+) spells this turn$/.exec(s);
  if (m) {
    const f = parseFilter(`${m[1] as string} spells`, "stack");
    if (f !== null && f.zone === "stack") return { kind: "CantCastThisTurn", who: "opponents", spells: f };
  }
  m = /^You get an emblem with "([^"]+)"$/.exec(s);
  if (m) return { kind: "CreateEmblem", player: { kind: "You" }, abilities: [m[1] as string] };
  m = /^You and (target opponent|target player) each (draw (?:a card|\w+ cards))$/.exec(s);
  if (m) {
    const other = parsePlayerRef(m[1] as string, ctx);
    const you = parseVerbPhrase(m[2] as string, { kind: "You" }, ctx);
    const them = other === null ? null : parseVerbPhrase(m[2] as string, other, ctx);
    if (you !== null && them !== null) return { kind: "Sequence", steps: [you, them] };
  }
  // "search …, then shuffle and you gain 1 life" (the bridge lands)
  m = /^(.+, then shuffle) and (you gain \d+ life)$/.exec(s);
  if (m) {
    const first = parseBody(m[1] as string, ctx);
    const second = parseBody(m[2] as string, ctx);
    if (first.kind !== "Manual" && second.kind !== "Manual")
      return { kind: "Sequence", steps: [first, second] };
  }
  m = /^You may cast (?:(.+?) )?spells this turn as though they had flash$/.exec(s);
  if (m) {
    const f = parseFilter(`${m[1] === undefined ? "" : `${m[1]} `}spells`, "stack");
    if (f !== null && f.zone === "stack")
      return { kind: "FlashThisTurn", player: { kind: "You" }, spells: f };
  }
  m = MAY.exec(s);
  if (m) {
    const who = parsePlayerRef((m[1] as string).toLowerCase(), ctx);
    const body = (m[2] as string).trim();
    // "each player may …" asks every player: not modelled, so Manual
    if (who === null || who.kind === "Players") return manual(s);
    if (who.kind === "You") return { kind: "Optional", who, effect: parseBody(body, ctx) };
    // "Its controller may search their library …": the imperative addresses that player; "you" would be ambiguous
    if (/\b(?:you|your)\b/i.test(body)) return manual(s);
    const saved = ctx.actor;
    ctx.actor = who;
    const effect = parseBody(body, ctx);
    ctx.actor = saved;
    return { kind: "Optional", who, effect };
  }
  return parseBody(s, ctx);
}

const MODAL =
  /^[Cc]hoose (one or both|one or more|any number|up to one|up to two|up to three|one|two|three) —\s*\n?((?:•[^\n]*\n?)+)$/;

function modalRange(word: string): { min: number; max: number } {
  switch (word) {
    case "one":
      return { min: 1, max: 1 };
    case "two":
      return { min: 2, max: 2 };
    case "three":
      return { min: 3, max: 3 };
    case "one or both":
      return { min: 1, max: 2 };
    case "up to one":
      return { min: 0, max: 1 };
    case "up to two":
      return { min: 0, max: 2 };
    case "up to three":
      return { min: 0, max: 3 };
    case "any number":
      return { min: 0, max: Number.MAX_SAFE_INTEGER };
    default:
      // "one or more"
      return { min: 1, max: Number.MAX_SAFE_INTEGER };
  }
}

const REST =
  "(on the bottom of your library in (?:any|a random) order|into your graveyard|on the bottom of your library|back in any order)";

function restOf(text: string): "bottom" | "graveyard" | "top" {
  if (text.startsWith("into your graveyard")) return "graveyard";
  if (text.startsWith("back")) return "top";
  return "bottom";
}

/**
 * Dig (look at / reveal the top N, take some, the rest go somewhere). Reads sentences from index i and returns
 * the effect plus how many sentences it consumed, or null.
 */
function parseDig(
  sentences: readonly string[],
  i: number,
  ctx: ParseCtx,
): { effect: Effect; used: number } | null {
  const s = sentences[i] as string;
  const one = /^(Look at|Reveal) the top card of your library and put (?:it|that card) into your hand$/.exec(
    s,
  );
  if (one) {
    ctx.it = { kind: "Previous" };
    const effect: Effect = {
      kind: "Dig",
      player: { kind: "You" },
      look: 1,
      take: 1,
      to: "hand",
      rest: "top",
      reveal: one[1] === "Reveal",
      upTo: false,
    };
    return { effect, used: 1 };
  }
  const back = /^Look at the top (\w+) cards of your library, then put them back in any order$/.exec(s);
  if (back) {
    const n = parseAmount(back[1] as string, ctx);
    if (n === null) return null;
    return {
      effect: {
        kind: "Dig",
        player: { kind: "You" },
        look: n,
        take: 0,
        to: "hand",
        rest: "top",
        reveal: false,
        upTo: true,
      },
      used: 1,
    };
  }
  const lw = /^(.+), where X is (.+)$/.exec(s);
  const lookText = lw ? (lw[1] as string) : s;
  const xDef = lw ? parseEqualTo(lw[2] as string, ctx) : null;
  if (lw && xDef === null) return null;
  const l = /^(Look at|Reveal) the top (\w+) cards of your library$/.exec(lookText);
  if (!l) return null;
  const look = l[2] === "X" && xDef !== null ? xDef : parseAmount(l[2] as string, ctx);
  if (look === null) return null;
  const reveal = l[1] === "Reveal";
  const next = sentences[i + 1];
  if (next === undefined) return null;
  let m = new RegExp(
    "^Put (one|two|three|up to one|up to two|up to three|any number) of them into your hand and the rest " +
      REST +
      "$",
  ).exec(next);
  if (m) {
    const w = m[1] as string;
    const upTo = w.startsWith("up to") || w === "any number";
    const take = w === "any number" ? look : parseNumber(w.replace("up to ", ""));
    if (take === undefined) return null;
    ctx.it = { kind: "Previous" };
    return {
      effect: {
        kind: "Dig",
        player: { kind: "You" },
        look,
        take,
        to: "hand",
        rest: restOf(m[2] as string),
        reveal,
        upTo,
      },
      used: 2,
    };
  }
  m =
    /^You may (?:reveal|put) (a|an|up to one|up to two|any number of) (.+?) from among them (and put (?:it|them|that card|those cards) into your hand|into your hand|onto the battlefield(?: tapped)?)$/.exec(
      next,
    );
  const after = sentences[i + 2];
  if (m && after !== undefined) {
    const r = new RegExp(`^Put the rest ${REST}$`).exec(after);
    if (!r) return null;
    const w = m[1] as string;
    const take: Amount | undefined =
      w === "any number of" ? look : w.startsWith("up to") ? parseNumber(w.slice(6)) : 1;
    const f = parseFilter(m[2] as string, "library");
    if (take === undefined || f === null) return null;
    const dest = m[3] as string;
    const to = dest.startsWith("onto the battlefield") ? "battlefield" : "hand";
    const effect: Effect = {
      kind: "Dig",
      player: { kind: "You" },
      look,
      take,
      takeFilter: f,
      to,
      ...(dest.endsWith("tapped") ? { tapped: true } : {}),
      rest: restOf(r[1] as string),
      reveal: reveal || /^You may reveal/.test(next),
      upTo: true,
    };
    ctx.it = { kind: "Previous" };
    return { effect, used: 3 };
  }
  return null;
}

/** "Exile the top N cards of your library." + "You may play them this turn." / "Until the end of your next turn, …". */
function parseImpulse(first: string, second: string, ctx: ParseCtx): Effect | null {
  const e = /^Exile the top (card|\w+ cards) of your library$/.exec(first);
  if (!e) return null;
  const amount = e[1] === "card" ? 1 : parseAmount((e[1] as string).replace(/ cards$/, ""), ctx);
  if (amount === null) return null;
  const p =
    /^(?:(Until the end of your next turn|Until end of turn), )?[Yy]ou may play (?:that card|those cards|them|it)( this turn| until the end of your next turn)?$/.exec(
      second,
    );
  if (!p) return null;
  const when = (p[1] ?? p[2] ?? "").trim().toLowerCase();
  if (when === "") return null;
  const until = when.includes("next turn") ? "NextTurn" : "EndOfTurn";
  ctx.it = { kind: "Previous" };
  return { kind: "ImpulseDraw", player: { kind: "You" }, amount, until };
}

/**
 * Parses effect text (one or more sentences, or a "Choose one —" list) into an Effect. Never throws; what it
 * cannot read becomes Manual.
 */
export function parseEffect(text: string, ctx: ParseCtx): Effect {
  const t = text.trim();
  const modal = MODAL.exec(t);
  if (modal) {
    const { min, max } = modalRange(modal[1] as string);
    const texts = (modal[2] as string)
      .split("•")
      .map((x) => x.trim())
      .filter((x) => x.length > 0);
    const modes = texts.map((x) => {
      const saved = { it: ctx.it, player: ctx.player };
      const e = parseEffect(x, ctx);
      ctx.it = saved.it;
      ctx.player = saved.player;
      return e;
    });
    return { kind: "Modal", min, max: Math.min(max, modes.length), modes, texts };
  }
  const sentences = splitSentences(t);
  const steps: Effect[] = [];
  // T-193: "After this phase, there is an additional combat phase. Only land creatures can attack during that
  // combat phase." (Bumi, Unleashed): the restriction belongs to that combat phase.
  const onlyLand = /^Only land creatures can attack during that combat phase\.?$/;
  for (let i = 0; i < sentences.length; i++) {
    const s = sentences[i] as string;
    const next = sentences[i + 1];
    const impulse = next === undefined ? null : parseImpulse(s, next, ctx);
    if (impulse !== null) {
      steps.push(impulse);
      i += 1;
      continue;
    }
    const dig = parseDig(sentences, i, ctx);
    if (dig !== null) {
      steps.push(dig.effect);
      i += dig.used - 1;
      continue;
    }
    const extra = steps.at(-1);
    if (onlyLand.test(s.trim()) && extra?.kind === "ExtraCombat") {
      steps[steps.length - 1] = { ...extra, onlyLandCreatures: true };
      continue;
    }
    addSentence(s, steps, ctx);
  }
  if (steps.length === 1) return steps[0] as Effect;
  if (steps.length === 0) return manual(t);
  return { kind: "Sequence", steps };
}

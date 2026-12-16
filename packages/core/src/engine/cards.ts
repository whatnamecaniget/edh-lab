/**
 * Card facts the engine reads from real card data (CompactCard), memoised per oracle id and face: the parsers
 * of the rules modules are pure, so their results can be shared. Tokens made by hand have no card data: their
 * name is read for power/toughness ("Goblin 1/1") and the predefined mana tokens (Treasure, CR 111.10).
 */
import type { CardFace, CompactCard } from "../card.ts";
import { cardFaces, parseTypeLine, rulesLines, type TypeLine } from "../card-helpers.ts";
import * as combat from "../rules/combat/index.ts";
import * as mana from "../rules/mana/index.ts";
import * as sba from "../rules/sba/index.ts";
import * as targeting from "../rules/targeting/index.ts";
import * as turn from "../rules/turn/index.ts";
import type { TableCard } from "../table/types.ts";
import type { Animation, GameState } from "./types.ts";

/**
 * Parsed facts per card object: keyed by the card data's identity (not its oracle id), so a new card
 * version is parsed afresh, and released with the card data when a game is dropped.
 */
const memo = new WeakMap<CompactCard, Map<string, unknown>>();

function cached<T>(card: CompactCard, key: string, make: () => T): T {
  let per = memo.get(card);
  if (!per) {
    per = new Map();
    memo.set(card, per);
  }
  const hit = per.get(key);
  if (hit !== undefined) return hit as T;
  const value = make();
  per.set(key, value);
  return value;
}

/** The card data behind a table card, or null for a token without data. */
export function cardData(g: GameState, c: TableCard): CompactCard | null {
  const id = c.face.oracleId;
  return Object.hasOwn(g.cards, id) ? (g.cards[id] as CompactCard) : null;
}

export function faceOf(card: CompactCard, face: number): CardFace {
  const faces = cardFaces(card);
  return (faces[face] ?? faces[0]) as CardFace;
}

export function faceCount(card: CompactCard): number {
  return cardFaces(card).length;
}

/** Type line of the face that is up. */
export function typesOf(card: CompactCard, face: number): TypeLine {
  return cached(card, `types#${face}`, () => parseTypeLine(faceOf(card, face).type));
}

export function textOf(card: CompactCard, face: number): string {
  return faceOf(card, face).text;
}

export function linesOf(card: CompactCard, face: number): string[] {
  return cached(card, `lines#${face}`, () => rulesLines(faceOf(card, face).text));
}

export function manaProfile(card: CompactCard, face: number): mana.ManaSourceProfile {
  return cached(card, `mana#${face}`, () => mana.parseManaSource(card, { face }));
}

export function combatProfile(card: CompactCard): combat.CombatProfile {
  return cached(card, `combat`, () => combat.combatProfileFromCard(card));
}

export function sbaTraits(card: CompactCard, face: number): sba.SbaCardTraits {
  return cached(card, `sba#${face}`, () => sba.sbaTraitsFromCard(card, face));
}

export function castSpeeds(card: CompactCard): readonly turn.FaceSpeed[] {
  return cached(card, `speeds`, () => turn.castSpeedsOf(card));
}

export function parsedTargets(card: CompactCard): targeting.ParsedCardTargets {
  return cached(card, `targets`, () => targeting.parseCardTargets(card));
}

/** The parsed abilities of one face (by face name; the parser numbers faces in card order). */
export function faceAbilities(card: CompactCard, face: number): readonly targeting.ParsedAbility[] {
  const parsed = parsedTargets(card);
  return (parsed.faces[face] ?? parsed.faces[0])?.abilities ?? [];
}

/** The spell ability of a face (instants, sorceries, Auras' enchant target), if it has targets or modes. */
export function spellAbility(card: CompactCard, face: number): targeting.ParsedAbility | null {
  const abilities = faceAbilities(card, face);
  const typeLine = typesOf(card, face);
  const permanent = !typeLine.types.includes("Instant") && !typeLine.types.includes("Sorcery");
  if (permanent) {
    // CR 303.4a: an Aura spell targets what its enchant ability allows.
    return abilities.find((a) => a.targets.some((t) => t.fromEnchant)) ?? null;
  }
  // A spell's first paragraph may be a rule about the spell itself ("This spell can't be countered.", "Split
  // second", an alternative cost): its targets and modes are in the paragraph that has them (CR 601.2c).
  const spells = abilities.filter((a) => a.kind === "spell");
  return (
    spells.find((a) => a.targets.length > 0 || a.modes !== undefined || a.unparsed.length > 0) ??
    spells[0] ??
    null
  );
}

export function costsOf(card: CompactCard, face: number, x: number): mana.CardCosts {
  if (x === 0) return cached(card, `costs#${face}`, () => mana.cardCosts(card, { face, x: 0 }));
  return mana.cardCosts(card, { face, x });
}

export function isPermanentFace(card: CompactCard, face: number): boolean {
  const t = typesOf(card, face).types;
  return !t.includes("Instant") && !t.includes("Sorcery");
}

/**
 * Power/toughness change and granted keywords from continuous effects (an effect runtime's mods, T-172), and the
 * keywords an animation effect gave it (T-193: Earthbend's haste).
 */
export function modsOf(
  g: GameState,
  id: number,
): { readonly power: number; readonly toughness: number; readonly keywords: readonly string[] } {
  const key = String(id);
  const pt = g.mods && Object.hasOwn(g.mods.pt, key) ? g.mods.pt[key] : undefined;
  const kw = g.mods && Object.hasOwn(g.mods.keywords, key) ? g.mods.keywords[key] : undefined;
  const anim = animationOf(g, id);
  const keywords = anim && anim.keywords.length > 0 ? [...new Set([...(kw ?? []), ...anim.keywords])] : kw;
  return { power: pt?.power ?? 0, toughness: pt?.toughness ?? 0, keywords: keywords ?? [] };
}

/** T-193: the animation effects on a permanent that apply now (an "until end of turn" one only in its turn). */
export function animationsOf(g: GameState, id: number): readonly Animation[] {
  const key = String(id);
  const list = Object.hasOwn(g.permanents, key) ? g.permanents[key]?.animations : undefined;
  if (!list || list.length === 0) return [];
  const now = animationTurn(g);
  return list.filter((a) => a.until === "leaves" || a.turn === now);
}

/** The turn number animation durations count in (with the rules off, the table's own turn counter). */
export function animationTurn(g: GameState): number {
  return g.ruleMode === "off" ? g.table.turn : (g.turn?.turn.number ?? 0);
}

/**
 * T-193: what the animation effects on a permanent add up to (CR 613): card types added (layer 4, 613.1d),
 * keywords gained (layer 6), the base power and toughness of the latest one that sets them (layer 7b, 613.4b,
 * timestamps 613.7). Null: none.
 */
export function animationOf(
  g: GameState,
  id: number,
): {
  readonly types: readonly string[];
  readonly power?: number;
  readonly toughness?: number;
  readonly keywords: readonly string[];
} | null {
  const list = animationsOf(g, id);
  if (list.length === 0) return null;
  const ordered = [...list].sort((a, b) => a.tick - b.tick);
  const types: string[] = [];
  const keywords: string[] = [];
  let power: number | undefined;
  let toughness: number | undefined;
  for (const a of ordered) {
    for (const t of a.types) if (!types.includes(t)) types.push(t);
    for (const k of a.keywords) if (!keywords.includes(k)) keywords.push(k);
    if (a.power !== undefined) power = a.power;
    if (a.toughness !== undefined) toughness = a.toughness;
  }
  return {
    types,
    keywords,
    ...(power !== undefined ? { power } : {}),
    ...(toughness !== undefined ? { toughness } : {}),
  };
}

/**
 * A permanent's characteristics with the animation effects on it applied (T-193; CR 613.1d, 613.4b): an
 * earthbended Forest is a "Land Creature — Forest" 0/0. A face-down permanent keeps its 2/2 (CR 708.2).
 */
export function liveCharacteristics(g: GameState, c: TableCard, face?: number): Characteristics {
  const f = face ?? (Object.hasOwn(g.permanents, String(c.id)) ? (g.permanents[String(c.id)]?.face ?? 0) : 0);
  const ch = characteristics(cardData(g, c), c, f);
  if (c.faceDown) return ch;
  const key = String(c.id);
  const added = g.mods?.types && Object.hasOwn(g.mods.types, key) ? (g.mods.types[key] ?? []) : [];
  const a = animationOf(g, c.id);
  if (!a && added.length === 0) return ch;
  const extra = [...added, ...(a?.types ?? [])];
  if (!a)
    return {
      ...ch,
      types: [...ch.types, ...extra.filter((t, i) => !ch.types.includes(t) && extra.indexOf(t) === i)],
    };
  return {
    ...ch,
    types: [...ch.types, ...extra.filter((t, i) => !ch.types.includes(t) && extra.indexOf(t) === i)],
    power: a.power ?? ch.power,
    toughness: a.toughness ?? ch.toughness,
  };
}

const TOKEN_PT = /(\d+)\s*\/\s*(\d+)/;

/** Characteristics the engine uses for a permanent: from card data, or read from a token's name. */
export interface Characteristics {
  readonly name: string;
  readonly types: readonly string[];
  readonly subtypes: readonly string[];
  readonly supertypes: readonly string[];
  readonly colours: string;
  readonly power: number | undefined;
  readonly toughness: number | undefined;
  readonly loyalty: number | undefined;
  readonly manaValue: number;
  readonly lines: readonly string[];
}

const int = (s: string | undefined): number | undefined => {
  if (s === undefined) return undefined;
  const n = Number.parseInt(s, 10);
  return Number.isFinite(n) ? n : undefined;
};

function tokenCharacteristics(c: TableCard): Characteristics {
  const pt = TOKEN_PT.exec(c.face.name);
  const known = mana.TOKEN_MANA_TEXT[c.face.name];
  const types = pt ? ["Creature"] : known ? ["Artifact"] : [];
  return {
    name: c.face.name,
    types,
    subtypes: known ? [c.face.name] : [],
    supertypes: [],
    colours: "",
    power: pt ? Number(pt[1]) : undefined,
    toughness: pt ? Number(pt[2]) : undefined,
    loyalty: undefined,
    manaValue: 0,
    lines: [],
  };
}

export function characteristics(card: CompactCard | null, c: TableCard, face: number): Characteristics {
  if (!card) return tokenCharacteristics(c);
  return cached(card, `chars#${face}`, () => {
    const f = faceOf(card, face) as CardFace & { pow?: string; tou?: string; loy?: string };
    const t = typesOf(card, face);
    const front = face === 0;
    return {
      name: f.name,
      types: t.types,
      subtypes: t.subtypes,
      supertypes: t.supertypes,
      colours: f.colors ?? (front ? card.colors : ""),
      power: int(f.pow ?? (front ? card.pow : undefined)),
      toughness: int(f.tou ?? (front ? card.tou : undefined)),
      loyalty: int(f.loy ?? (front ? card.loy : undefined)),
      manaValue: card.mv,
      lines: linesOf(card, face),
    };
  });
}

/** Lines with the card's own name replaced by "~" (for self-referential templates). */
export function selfLines(card: CompactCard, face: number): readonly string[] {
  return cached(card, `self#${face}`, () => {
    const f = faceOf(card, face);
    const legendary = typesOf(card, face).supertypes.includes("Legendary");
    return rulesLines(targeting.normaliseNames(f.text, f.name, legendary));
  });
}

/** How a permanent enters (CR 614.1c-d): tapped always, or a choice/condition the players resolve. */
export function entersTapped(card: CompactCard, face: number): "always" | "maybe" | "no" {
  return cached(card, `etb#${face}`, () => {
    const lines = selfLines(card, face).map((l) => l.toLowerCase());
    let out: "always" | "maybe" | "no" = "no";
    for (const l of lines) {
      if (!/\benters (?:the battlefield )?tapped\b/.test(l)) continue;
      if (
        !/^(?:~|this [a-z]+(?: [a-z]+)?) enters (?:the battlefield )?tapped/.test(l) &&
        !/^as (?:~|this)/.test(l)
      )
        continue;
      out = /\bunless\b|\bif\b|\bmay\b|\bor\b/.test(l) ? "maybe" : "always";
      if (out === "maybe") break;
    }
    if (out === "no") {
      const profile = manaProfile(card, face);
      if (profile.entersTapped) out = profile.entersTapped;
    }
    return out;
  });
}

/** Replacement or choice text on entering that the engine leaves to the players (CR 614.1c, 614.12). */
export function entersWithChoice(card: CompactCard, face: number): string | null {
  return cached(card, `etbchoice#${face}`, () => {
    const line = selfLines(card, face).find(
      (l) =>
        /^(?:~|this [a-z]+(?: [a-z]+)?) enters with\b/i.test(l) ||
        /^as (?:~|this [a-z]+(?: [a-z]+)?) enters\b/i.test(l) ||
        /^(?:~|this [a-z]+(?: [a-z]+)?) enters as a copy\b/i.test(l) ||
        // T-180: Clone ("You may have ~ enter as a copy of …") and Auras that steal ("You control enchanted
        // creature.", CR 613.1b) are left to the players instead of a silent 0/0 or no control change.
        /\benters? as a copy of\b/i.test(l) ||
        /^you control enchanted\b/i.test(l),
    );
    return line ?? null;
  });
}

// ------------------------------------------------------------------------------------------ alternative costs

/** An alternative cost the engine can pay (T-182b, CR 118.9): mana, life and cards exiled from the hand. */
export interface AltCost {
  readonly kind: "evoke" | "overload" | "alternative" | "free";
  /** The card's line, without reminder text. */
  readonly text: string;
  /** Mana symbols to pay instead of the mana cost; "" is {0} (CR 118.9: "without paying its mana cost"). */
  readonly mana: string;
  readonly life: number;
  /** Cards to exile from the hand: how many, of which colours (WUBRG letters, "" = any), as worded. */
  readonly exile: { readonly count: number; readonly colours: string; readonly what: string } | null;
  /** "If you control a commander" (CR 903.3d), "If you control a Swamp". */
  readonly condition:
    | { readonly kind: "commander" }
    | { readonly kind: "control"; readonly subtype: string }
    | null;
}

const COLOUR_WORD: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
};
const COUNT_WORD: Readonly<Record<string, number>> = {
  a: 1,
  an: 1,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
};
const MANA_SYMBOLS = /^(?:\{[^}]+\})+$/;

/** One part of an alternative cost ("pay 1 life", "exile a blue card from your hand", "pay {R}{R}"). */
function altPart(part: string, into: { mana: string; life: number; exile: AltCost["exile"] }): boolean {
  const p = part.trim().replace(/\.$/, "");
  let m = /^pay (\d+|one|two|three|four|five) life$/i.exec(p);
  if (m) {
    const n = /^\d+$/.test(m[1] ?? "") ? Number(m[1]) : (COUNT_WORD[(m[1] ?? "").toLowerCase()] ?? 0);
    into.life += n;
    return n > 0;
  }
  m = /^pay ((?:\{[^}]+\})+)$/i.exec(p);
  if (m && !/\{X\}/i.test(m[1] ?? "")) {
    into.mana += m[1] ?? "";
    return true;
  }
  m = /^exile (a|an|one|two|three) (?:(white|blue|black|red|green) )?cards? from your hand$/i.exec(p);
  if (m && into.exile === null) {
    const count = COUNT_WORD[(m[1] ?? "").toLowerCase()] ?? 0;
    const colours = m[2] ? (COLOUR_WORD[m[2].toLowerCase()] ?? "") : "";
    into.exile = { count, colours, what: p.replace(/^exile /i, "") };
    return count > 0;
  }
  return false;
}

function altCondition(text: string | undefined): AltCost["condition"] | undefined {
  if (text === undefined) return null;
  if (/^you control a commander$/i.test(text)) return { kind: "commander" };
  const m = /^you control an? (Plains|Island|Swamp|Mountain|Forest)$/i.exec(text);
  if (m) return { kind: "control", subtype: (m[1] ?? "").replace(/^./, (ch) => ch.toUpperCase()) };
  return undefined;
}

/**
 * The alternative costs of a face the engine can pay itself (T-182b): evoke (CR 702.74a), overload (702.96a),
 * "[If …,] you may [pay …] [and exile … from your hand] rather than pay this spell's mana cost" and "If you
 * control a commander, you may cast this spell without paying its mana cost" (CR 118.9). Anything else (return
 * Islands, sacrifice Mountains, discards, other conditions) is left to the players.
 */
export function alternativeCosts(card: CompactCard, face: number): readonly AltCost[] {
  return cached(card, `alt#${face}`, () => {
    const out: AltCost[] = [];
    for (const raw of selfLines(card, face)) {
      const line = raw.replace(/\s*\([^)]*\)/g, "").trim();
      let m = /^(Evoke|Overload) ((?:\{[^}]+\})+)$/.exec(line);
      if (m) {
        out.push({
          kind: m[1] === "Evoke" ? "evoke" : "overload",
          text: line,
          mana: m[2] ?? "",
          life: 0,
          exile: null,
          condition: null,
        });
        continue;
      }
      m = /^Evoke—(.+)$/.exec(line);
      if (m) {
        const into = { mana: "", life: 0, exile: null as AltCost["exile"] };
        if ((m[1] ?? "").split(/,? and |, /).every((p) => altPart(p, into)))
          out.push({ kind: "evoke", text: line, ...into, condition: null });
        continue;
      }
      m = /^(?:If (.+?), )?you may (.+?) rather than pay (?:~'s|this spell's) mana cost\.?$/i.exec(line);
      if (m) {
        const condition = altCondition(m[1]);
        const into = { mana: "", life: 0, exile: null as AltCost["exile"] };
        if (condition !== undefined && (m[2] ?? "").split(/,? and |, /).every((p) => altPart(p, into)))
          out.push({ kind: "alternative", text: line, ...into, condition });
        continue;
      }
      m = /^If (.+?), you may cast (?:~|this spell) without paying its mana cost\.?$/i.exec(line);
      if (m) {
        const condition = altCondition(m[1]);
        if (condition) out.push({ kind: "free", text: line, mana: "", life: 0, exile: null, condition });
      }
    }
    return out.filter((a) => a.mana === "" || MANA_SYMBOLS.test(a.mana));
  });
}

/**
 * CR 702.96a: an overloaded spell's text, every "target" replaced with "each" (the overload line itself and
 * reminder text dropped).
 */
export function overloadText(text: string): string {
  return text
    .split("\n")
    .filter((l) => !/^Overload\b/.test(l))
    .map((l) =>
      l
        .replace(/\s*\([^)]*\)/g, "")
        .replace(/\btarget\b/g, "each")
        .replace(/\bTarget\b/g, "Each"),
    )
    .join("\n");
}

/** A copy of the card data with its text changed (overload, CR 612): parsed apart, cached per card object. */
export function rewrittenCard(
  card: CompactCard,
  key: string,
  rewrite: (text: string) => string,
): CompactCard {
  return cached(card, `rewrite#${key}`, () => {
    const faces = card.faces?.map((f) => ({ ...f, text: rewrite(f.text) }));
    return { ...card, text: rewrite(card.text), ...(faces ? { faces } : {}) };
  });
}

/** CR 502.3 exception: "~ doesn't untap during your untap step" on the permanent itself. */
export function noUntap(card: CompactCard, face: number): boolean {
  return cached(card, `nountap#${face}`, () =>
    selfLines(card, face).some((l) =>
      /^(?:~|this [a-z]+(?: [a-z]+)?) doesn't untap during (?:your|its controller's) untap step\.?$/i.test(l),
    ),
  );
}

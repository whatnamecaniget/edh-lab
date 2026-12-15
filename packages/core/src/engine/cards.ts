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
import type { GameState } from "./types.ts";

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

/** Power/toughness change and granted keywords from continuous effects (an effect runtime's mods, T-172). */
export function modsOf(
  g: GameState,
  id: number,
): { readonly power: number; readonly toughness: number; readonly keywords: readonly string[] } {
  const key = String(id);
  const pt = g.mods && Object.hasOwn(g.mods.pt, key) ? g.mods.pt[key] : undefined;
  const kw = g.mods && Object.hasOwn(g.mods.keywords, key) ? g.mods.keywords[key] : undefined;
  return { power: pt?.power ?? 0, toughness: pt?.toughness ?? 0, keywords: kw ?? [] };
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

/** CR 502.3 exception: "~ doesn't untap during your untap step" on the permanent itself. */
export function noUntap(card: CompactCard, face: number): boolean {
  return cached(card, `nountap#${face}`, () =>
    selfLines(card, face).some((l) =>
      /^(?:~|this [a-z]+(?: [a-z]+)?) doesn't untap during (?:your|its controller's) untap step\.?$/i.test(l),
    ),
  );
}

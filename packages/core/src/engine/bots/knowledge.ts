/**
 * What a bot reads from public card data (oracle text, types, power): roles (land, ramp, removal, sweeper,
 * counterspell), the colours a mana source makes, and how big a permanent is. Pure and cached by oracle id.
 */
import type { CompactCard } from "../../card.ts";
import { basicLandTypeColours, cardFaces, isBasicLand, parseTypeLine } from "../../card-helpers.ts";
import type { CardView } from "../../table/types.ts";

export interface CardRead {
  readonly land: boolean;
  readonly basic: boolean;
  readonly creature: boolean;
  readonly planeswalker: boolean;
  readonly mv: number;
  /** Colours (WUBRG, C) the card's mana abilities make; "" when none. */
  readonly produces: string;
  /** Puts extra mana or lands into play (CR 106: a mana ability on a nonland, or a land search). */
  readonly ramp: boolean;
  /** Removes or damages one opposing permanent. */
  readonly removal: boolean;
  /** Removes many permanents at once. */
  readonly sweeper: boolean;
  readonly counterspell: boolean;
  /** Its targets are meant for opponents (removal, damage, discard, "target opponent"). */
  readonly harmful: boolean;
  /** Mana symbols in the cost, by colour. */
  readonly pips: string;
  readonly keywords: ReadonlySet<string>;
  readonly power: number;
  readonly toughness: number;
}

const cache = new Map<string, CardRead>();

const intOf = (s: string | undefined): number => {
  const n = Number.parseInt(s ?? "", 10);
  return Number.isFinite(n) ? n : 0;
};

const ADD_CLAUSE = /\badd ([^.]*)/gi;

function producedColours(text: string, card: CompactCard): string {
  let out = basicLandTypeColours(card);
  for (const m of text.matchAll(ADD_CLAUSE)) {
    const clause = m[1] ?? "";
    if (/any colou?r|any one colou?r|any combination of colou?rs/i.test(clause)) out += "WUBRG";
    for (const s of clause.matchAll(/\{([WUBRGC])\}/g)) out += s[1];
  }
  return [...new Set(out)].join("");
}

const REMOVAL =
  /\b(?:destroy|exile) (?:up to one )?target (?:[a-z-]+ )?(?:creature|permanent|artifact|enchantment|planeswalker|nonland permanent)|\bdeals? (?:\d+|x) damage to (?:target|any target|up to one target)|\breturn target (?:[a-z-]+ )?(?:creature|permanent|nonland permanent) to its owner's hand|\btarget creature (?:an opponent controls )?gets -\d+\/-\d+/;
const SWEEPER =
  /\b(?:destroy|exile) all (?:other )?(?:creatures|nonland permanents|permanents|artifacts|enchantments)|\beach creature gets -|\bdeals? \d+ damage to each creature/;
const COUNTER = /\bcounter target (?:[a-z-]+ )?(?:spell|ability)/;
const HARMFUL =
  /\b(?:destroy|exile|tap|counter) (?:up to one )?target|\bdamage to (?:target|any target|up to one target)|target (?:opponent|player) (?:sacrifices|discards|loses|mills)|\breturn target (?:[a-z-]+ )?(?:creature|permanent|nonland permanent) to its owner's hand|\btarget creature (?:an opponent controls )?gets -|\bfights? (?:up to one )?target|\bgain control of target/;

/** Whether a piece of rules text points its targets at opponents (removal, damage, discard, …). */
export function isHarmfulText(text: string): boolean {
  return HARMFUL.test(text.toLowerCase());
}

/** Colours a face of a card makes as a mana source (for MDFC land backs too). */
export function faceColours(card: CompactCard, face: number): string {
  const f = cardFaces(card)[face];
  if (!f) return "";
  let out = "";
  for (const sub of parseTypeLine(f.type).subtypes) out += BASIC_COLOUR[sub] ?? "";
  return [...new Set(out + producedColours(f.text, { ...card, faces: [f], type: f.type }))].join("");
}

const BASIC_COLOUR: Readonly<Record<string, string>> = {
  Plains: "W",
  Island: "U",
  Swamp: "B",
  Mountain: "R",
  Forest: "G",
};

export function readCard(card: CompactCard): CardRead {
  const hit = cache.get(card.oid);
  if (hit) return hit;
  const front = cardFaces(card)[0];
  const type = parseTypeLine(front?.type ?? card.type);
  const text = (front?.text ?? card.text).toLowerCase();
  const all = card.text.toLowerCase();
  const land = type.types.includes("Land");
  const produces = producedColours(front?.text ?? card.text, card);
  const searchLand =
    /search your library for [^.]*\bland\b[^.]*\bonto the battlefield|put (?:a|up to \w+) land cards? [^.]*onto the battlefield/.test(
      all,
    );
  const r: CardRead = {
    land,
    basic: isBasicLand(card),
    creature: type.types.includes("Creature"),
    planeswalker: type.types.includes("Planeswalker"),
    mv: card.mv,
    produces,
    ramp: (!land && produces.length > 0 && /\{t\}[^:]*: add/.test(text)) || searchLand,
    removal: REMOVAL.test(all),
    sweeper: SWEEPER.test(all),
    counterspell: COUNTER.test(all),
    harmful: HARMFUL.test(all),
    pips: [...(card.mc ?? "").matchAll(/\{([WUBRG])(?:\/[WUBRGP])?\}/g)].map((m) => m[1]).join(""),
    keywords: new Set(card.kw.map((k) => k.toLowerCase())),
    power: intOf(card.pow),
    toughness: intOf(card.tou),
  };
  cache.set(card.oid, r);
  return r;
}

const TOKEN_PT = /(\d+)\s*\/\s*(\d+)/;

/** A creature or other permanent as the bot sizes it up (public information only). */
export interface Body {
  readonly id: number;
  readonly controller: number;
  readonly power: number;
  readonly toughness: number;
  readonly keywords: ReadonlySet<string>;
  readonly creature: boolean;
  readonly planeswalker: boolean;
  readonly land: boolean;
  readonly commander: boolean;
  readonly tapped: boolean;
  readonly mv: number;
  readonly loyalty: number;
}

export type CardLookup = (oracleId: string) => CompactCard | null;

export function bodyOf(cv: CardView, card: CardLookup): Body {
  const plus = (cv.counters["+1/+1"] ?? 0) - (cv.counters["-1/-1"] ?? 0);
  const base = {
    id: cv.id,
    controller: cv.controller,
    commander: cv.commander !== null,
    tapped: cv.tapped,
    loyalty: cv.counters.loyalty ?? 0,
  };
  const data = cv.face ? card(cv.face.oracleId) : null;
  if (!cv.face || cv.faceDown) {
    // CR 708.2a: a face-down permanent is a 2/2 creature with no name or abilities.
    return {
      ...base,
      power: 2 + plus,
      toughness: 2 + plus,
      keywords: new Set(),
      creature: true,
      planeswalker: false,
      land: false,
      mv: 0,
    };
  }
  if (!data) {
    const pt = TOKEN_PT.exec(cv.face.name);
    const kw = new Set(cv.face.name.toLowerCase().split(/[\s,]+/));
    return {
      ...base,
      power: (pt ? Number(pt[1]) : 0) + plus,
      toughness: (pt ? Number(pt[2]) : 0) + plus,
      keywords: kw,
      creature: pt !== null,
      planeswalker: false,
      land: false,
      mv: 0,
    };
  }
  const r = readCard(data);
  return {
    ...base,
    power: r.power + plus,
    toughness: r.toughness + plus,
    keywords: r.keywords,
    creature: r.creature,
    planeswalker: r.planeswalker,
    land: r.land,
    mv: r.mv,
  };
}

/** How much a permanent matters to the table: the bigger, the sooner a bot removes or blocks it. */
export function threatOf(b: Body): number {
  if (b.planeswalker) return 6 + b.loyalty;
  if (b.creature) {
    let k = 0;
    for (const w of [
      "flying",
      "trample",
      "deathtouch",
      "lifelink",
      "double strike",
      "first strike",
      "menace",
      "hexproof",
      "indestructible",
    ])
      if (b.keywords.has(w)) k += w === "double strike" ? b.power : 1;
    return b.power * 1.5 + b.toughness * 0.5 + b.mv * 0.5 + k + (b.commander ? 4 : 0);
  }
  if (b.land) return 0;
  return b.mv * 0.7 + (b.commander ? 4 : 0);
}

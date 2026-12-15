/**
 * What an object's or player's abilities say about targeting: hexproof (CR 702.11), shroud (702.18),
 * protection (702.16), ward (702.21), "can't be the target of ..." restrictions and plain keywords.
 * Also the four protection checks (DEBT: damage, enchant/equip, block, target) other rules modules use.
 */
import type { ColourString } from "../../card.ts";
import { parseTargetNoun } from "./phrase.ts";
import type { NumberFilter, ObjectFilter, TargetOption } from "./types.ts";
import {
  CARD_TYPES,
  COLOUR_WORDS,
  escapeRegExp,
  SUPERTYPE_WORDS,
  singularSubtype,
  tokenize,
} from "./words.ts";

/** A quality protection or hexproof can name (CR 702.16a). */
export type Quality =
  | { readonly kind: "colour"; readonly colour: string }
  | { readonly kind: "colourless" }
  | { readonly kind: "multicoloured" }
  | { readonly kind: "monocoloured" }
  | { readonly kind: "type"; readonly type: string }
  | { readonly kind: "subtype"; readonly subtype: string }
  | { readonly kind: "everything" }
  /** "hexproof from activated and triggered abilities" */
  | { readonly kind: "abilities"; readonly abilityKinds: readonly ("activated" | "triggered")[] }
  /** "protection from mana value 3 or greater" */
  | { readonly kind: "manaValue"; readonly op: NumberFilter["op"]; readonly value: number }
  /** "non-Spirit creatures", "legendary creatures", "snow", "instant spells" */
  | { readonly kind: "filter"; readonly filter: ObjectFilter; readonly spellsOnly?: boolean }
  /** Not understood: treated as applying (fail safe) and reported in TargetingProfile.unparsed. */
  | { readonly kind: "unknown"; readonly text: string };

/** "pay {2}", "pay 3 life", "discard a card", or any other cost kept as text for the players. */
export type WardCost =
  | { readonly kind: "mana"; readonly mana: string }
  | { readonly kind: "life"; readonly amount: number }
  | { readonly kind: "discard"; readonly count: number; readonly what?: string }
  | { readonly kind: "multiple"; readonly parts: readonly WardCost[] }
  | { readonly kind: "other"; readonly text: string };

/** Which spells/abilities a "can't be the target of ..." line forbids. */
export interface QualitySelector {
  /** Absent: every spell (or ability source). */
  readonly quality?: Quality;
  /** "nongreen spells": the source must NOT have the quality to be forbidden. */
  readonly negate?: boolean;
}

export interface TargetRestriction {
  /** null: spells are not restricted by this line. */
  readonly spells: QualitySelector | null;
  /** null: abilities are not restricted by this line. */
  readonly abilities: QualitySelector | null;
  /** "your opponents control": only opponents' spells and abilities are forbidden. */
  readonly opponentsOnly: boolean;
  /** The line was not understood: it forbids everything (fail safe) and the engine offers "resolve manually". */
  readonly unknown?: string;
}

export interface TargetingProfile {
  readonly hexproof: boolean;
  readonly hexproofFrom: readonly Quality[];
  readonly shroud: boolean;
  readonly protections: readonly Quality[];
  readonly wards: readonly WardCost[];
  readonly restrictions: readonly TargetRestriction[];
  /** Keyword names in lower case ("flying", "first strike", "changeling"). */
  readonly keywords: readonly string[];
  /** Protection/hexproof qualities or "can't be the target" lines that were not understood. */
  readonly unparsed: readonly string[];
}

/** The characteristics of a source that protection and hexproof compare against. */
export interface QualitySource {
  readonly colours: ColourString;
  readonly types: readonly string[];
  readonly subtypes?: readonly string[];
  readonly supertypes?: readonly string[];
  readonly manaValue?: number;
  /** What is targeting: a spell or an ability (for "hexproof from activated abilities", "protection from spells"). */
  readonly kind?: "spell" | "activated" | "triggered";
}

/** First words that start a keyword ability; a line whose pieces don't all start with one is not a keyword line. */
const KEYWORD_STARTS = new Set(
  (
    "flying reach trample deathtouch lifelink vigilance haste defender first double menace hexproof indestructible " +
    "shroud flash infect horsemanship shadow fear intimidate flanking bushido ward changeling prowess toxic wither " +
    "persist undying islandwalk swampwalk forestwalk mountainwalk plainswalk protection banding rampage " +
    "exalted annihilator battle cascade convoke delve devoid emerge enchant equip evolve exploit extort fabricate " +
    "flashback foretell kicker landwalk modular mutate ninjutsu partner riot skulk storm suspend training unearth " +
    "afflict afterlife amplify ascend backup bloodthirst boast bestow blitz casualty champion cipher companion " +
    "crew dash decayed demonstrate disturb dredge echo embalm encore enlist entwine escalate escape eternalize " +
    "evoke fading fortify frenzy fuse graft haunt hideaway improvise living madness megamorph melee mentor " +
    "miracle morph myriad offering outlast overload poisonous provoke prototype ravenous read rebound reconfigure " +
    "recover reinforce renown replicate retrace scavenge soulbond soulshift spectacle splice split squad sunburst " +
    "surge totem transfigure transmute tribute undaunted unleash vanishing cumulative daybound nightbound " +
    "disguise plot saddle offspring impending gift spree"
  ).split(" "),
);

function compareNum(a: number, op: NumberFilter["op"], b: number): boolean {
  return op === ">=" ? a >= b : op === "<=" ? a <= b : op === "<" ? a < b : op === ">" ? a > b : a === b;
}

/** One quality ("red", "creatures", "non-Spirit creatures", "mana value 3 or greater", ...). */
function parseQualityText(text: string): Quality[] {
  const t = text.trim().replace(/\.$/, "");
  const lower = t.toLowerCase();
  if (lower === "everything") return [{ kind: "everything" }];
  if (/^(all|each|every) colou?rs?$/.test(lower))
    return ["W", "U", "B", "R", "G"].map((colour) => ({ kind: "colour", colour }));
  if (lower === "colorless" || lower === "colourless") return [{ kind: "colourless" }];
  if (lower === "multicolored" || lower === "multicoloured") return [{ kind: "multicoloured" }];
  if (lower === "monocolored" || lower === "monocoloured") return [{ kind: "monocoloured" }];
  if (COLOUR_WORDS[lower]) return [{ kind: "colour", colour: COLOUR_WORDS[lower] as string }];
  if (CARD_TYPES[lower]) return [{ kind: "type", type: CARD_TYPES[lower] as string }];
  if (SUPERTYPE_WORDS[lower])
    return [{ kind: "filter", filter: { supertypes: [SUPERTYPE_WORDS[lower] as string] } }];
  const ab = /^(activated|triggered)(?: and (activated|triggered))? abilities$/.exec(lower);
  if (ab) {
    const kinds = [ab[1], ab[2]].filter((k): k is "activated" | "triggered" => k !== undefined);
    return [{ kind: "abilities", abilityKinds: kinds }];
  }
  if (lower === "abilities") return [{ kind: "abilities", abilityKinds: ["activated", "triggered"] }];
  const mv = /^(?:everything with )?mana value (\d+) or (greater|less)$/.exec(lower);
  if (mv) return [{ kind: "manaValue", op: mv[2] === "greater" ? ">=" : "<=", value: Number(mv[1]) }];
  if (/^[A-Z][a-z'-]+$/.test(t) && !CARD_TYPES[lower])
    return [{ kind: "subtype", subtype: singularSubtype(t) }];
  // general noun phrase: "non-Spirit creatures", "God creatures", "legendary creatures", "instant spells"
  const tokens = tokenize(t);
  const r = parseTargetNoun(tokens, 0, { nextSpecId: "q" });
  if (r.ok && r.length === tokens.length && r.options.length === 1) {
    const o = r.options[0] as TargetOption;
    if (o.kind === "permanent" || o.kind === "card") return [{ kind: "filter", filter: o.filter }];
    if (o.kind === "spell") return [{ kind: "filter", filter: o.filter, spellsOnly: true }];
  }
  return [{ kind: "unknown", text: t }];
}

/**
 * The qualities after "protection from" / "hexproof from": "white and from blue" (CR 702.16g),
 * "artifacts, creatures, and enchantments", "Vampires, Werewolves, and Zombies".
 */
export function parseQualities(rest: string): Quality[] {
  const r = rest.trim().replace(/\.$/, "");
  const whole = parseQualityText(r);
  if (whole[0]?.kind !== "unknown") return whole;
  return r
    .replace(/\bfrom\s+/gi, "")
    .split(/\s*,\s*(?:and\s+|or\s+)?|\s+and\s+/i)
    .filter((p) => p.trim().length > 0)
    .flatMap(parseQualityText);
}

const DISCARD_COUNT: Readonly<Record<string, number>> = { a: 1, an: 1, one: 1, two: 2, three: 3 };

function parseOneCost(rest: string): WardCost | undefined {
  if (/^(\{[^}]+\})+$/.test(rest)) return { kind: "mana", mana: rest };
  const life = /^pay (\d+) life$/i.exec(rest);
  if (life) return { kind: "life", amount: Number(life[1]) };
  const discard = /^discard (a|an|one|two|three|\d+) (?:(.+?) )?cards?$/i.exec(rest);
  if (discard) {
    const word = (discard[1] ?? "a").toLowerCase();
    const count = DISCARD_COUNT[word] ?? Number(word);
    return discard[2] ? { kind: "discard", count, what: discard[2] } : { kind: "discard", count };
  }
  return undefined;
}

/** "Ward {2}", "Ward—Pay 3 life.", "Ward—{2}, Pay 2 life.", "Ward—Discard an enchantment, instant, or sorcery card." */
function parseWard(piece: string): WardCost | undefined {
  const m = /^ward\s*(?:—|-)?\s*(.*)$/i.exec(piece.trim());
  if (!m) return undefined;
  const rest = (m[1] ?? "").replace(/\.$/, "").trim();
  const one = parseOneCost(rest);
  if (one) return one;
  const parts = rest.split(/\s*,\s*/).map(parseOneCost);
  if (parts.length > 1 && parts.every((p) => p !== undefined))
    return { kind: "multiple", parts: parts as WardCost[] };
  return { kind: "other", text: rest };
}

function selector(text: string): QualitySelector | undefined {
  const t = text.trim();
  if (t === "") return {};
  const non = /^non-?(.+)$/i.exec(t);
  if (non) {
    const q = parseQualityText(non[1] ?? "");
    return q.length === 1 && q[0]?.kind !== "unknown"
      ? { quality: q[0] as Quality, negate: true }
      : undefined;
  }
  const q = parseQualityText(t);
  return q.length === 1 && q[0]?.kind !== "unknown" ? { quality: q[0] as Quality } : undefined;
}

/** "~ can't be the target of nongreen spells or abilities from nongreen sources your opponents control." */
function parseRestriction(line: string): TargetRestriction | undefined {
  const m = /^(?:~|you) can't be the targets? of (.+?)\.?$/i.exec(line.trim());
  if (!m) return undefined;
  let rest = (m[1] ?? "").trim();
  let opponentsOnly = false;
  const opp = /\s+(?:your opponents control|an opponent controls)$/i;
  if (opp.test(rest)) {
    opponentsOnly = true;
    rest = rest.replace(opp, "");
  }
  const unknown: TargetRestriction = {
    spells: {},
    abilities: {},
    opponentsOnly: false,
    unknown: line.trim(),
  };
  // "<sel> spells or abilities from <sel> sources" | "<sel> spells or abilities" | "<sel> spells" | "abilities ..."
  let s = /^(.*?)\s*spells or abilities from (.*?)\s*sources$/i.exec(rest);
  if (s) {
    const a = selector(s[1] ?? "");
    const b = selector(s[2] ?? "");
    return a && b ? { spells: a, abilities: b, opponentsOnly } : unknown;
  }
  s = /^(.*?)\s*spells or abilities$/i.exec(rest);
  if (s) {
    const a = selector(s[1] ?? "");
    return a ? { spells: a, abilities: a, opponentsOnly } : unknown;
  }
  s = /^(.*?)\s*spells$/i.exec(rest);
  if (s) {
    const a = selector(s[1] ?? "");
    return a ? { spells: a, abilities: null, opponentsOnly } : unknown;
  }
  s = /^abilities(?: from (.*?) sources)?$/i.exec(rest);
  if (s) {
    const a = selector(s[1] ?? "");
    return a ? { spells: null, abilities: a, opponentsOnly } : unknown;
  }
  return unknown;
}

/** The card's own name, its short name (before the first comma) and its first word, longest first. */
function selfNames(name: string | undefined): string[] {
  if (!name) return [];
  const out = new Set<string>();
  for (const n of name.split(" // ")) {
    out.add(n);
    const short = n.split(", ")[0];
    if (short) out.add(short);
    const first = n.split(" ")[0]?.replace(/,$/, "");
    if (first && first.length > 2) out.add(first);
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/**
 * Reads an object's or player's ability lines. Only lines about itself count: "Flying, hexproof",
 * "Protection from red", "Ward—Pay 3 life.", "Sigarda can't be the target of ...", "You have hexproof."
 * Lines that grant abilities to others ("Creatures you control have hexproof") are ignored. Qualities and
 * "can't be the target" lines that are not understood are kept as "unknown" and listed in `unparsed`: they
 * count as applying (fail safe) and the engine should offer "resolve manually".
 */
export function targetingProfile(abilities: readonly string[] = [], name?: string): TargetingProfile {
  const out = {
    hexproof: false,
    hexproofFrom: [] as Quality[],
    shroud: false,
    protections: [] as Quality[],
    wards: [] as WardCost[],
    restrictions: [] as TargetRestriction[],
    keywords: [] as string[],
    unparsed: [] as string[],
  };
  const names = selfNames(name);
  for (const raw of abilities) {
    // drop reminder text and an ability word ("Void Shields — Protection from ...", CR 207.2c)
    let line = raw
      .replace(/\([^()]*\)/g, "")
      .trim()
      .replace(/^[A-Z][A-Za-z'’ -]{0,30} — /, "");
    for (const n of names) {
      const re = new RegExp(`^${escapeRegExp(n)}(?= can't\\b)`);
      if (re.test(line)) {
        line = line.replace(re, "~");
        break;
      }
    }
    line = line.replace(/^(this (creature|permanent|artifact|enchantment|land|planeswalker))\b/i, "~");
    const youHave = /^you have (.+?)\.?$/i.exec(line);
    if (youHave) line = youHave[1] ?? line;
    const r = parseRestriction(line);
    if (r) {
      out.restrictions.push(r);
      if (r.unknown) out.unparsed.push(r.unknown);
      continue;
    }
    const body = line.replace(/\.$/, "");
    if (/[.:]/.test(body)) continue;
    const firstWord = (p: string) => (p.split(/[\s—{]/)[0] ?? "").toLowerCase();
    // keyword pieces; a list after "protection from"/"hexproof from" continues ("artifacts, creatures, and
    // enchantments"); ward takes the rest of the line ("Ward—{2}, Pay 2 life.")
    const pieces: string[] = [];
    let inWard = false;
    for (const p of body.split(/[,;]\s*/)) {
      const t = p.trim();
      if (!t) continue;
      const last = pieces[pieces.length - 1];
      const inList = last !== undefined && /^(protection|hexproof) from\b/i.test(last);
      if (
        last !== undefined &&
        (inWard || (inList && (!KEYWORD_STARTS.has(firstWord(t)) || /^(and|or|from)\b/i.test(t))))
      ) {
        pieces[pieces.length - 1] = `${last}, ${t}`;
        continue;
      }
      pieces.push(t);
      if (/^ward\b/i.test(t)) inWard = true;
    }
    if (pieces.length === 0 || !pieces.every((p) => KEYWORD_STARTS.has(firstWord(p)))) continue;
    for (const p of pieces) {
      const lower = p.toLowerCase();
      if (lower === "hexproof") {
        out.hexproof = true;
        out.keywords.push("hexproof");
      } else if (lower.startsWith("hexproof from ")) {
        const qs = parseQualities(p.slice("hexproof from ".length));
        out.hexproofFrom.push(...qs);
        for (const x of qs) if (x.kind === "unknown") out.unparsed.push(`hexproof from ${x.text}`);
        out.keywords.push("hexproof");
      } else if (lower === "shroud") {
        out.shroud = true;
        out.keywords.push("shroud");
      } else if (lower.startsWith("protection from ")) {
        const qs = parseQualities(p.slice("protection from ".length));
        out.protections.push(...qs);
        for (const x of qs) if (x.kind === "unknown") out.unparsed.push(`protection from ${x.text}`);
        out.keywords.push("protection");
      } else if (lower.startsWith("ward")) {
        const w = parseWard(p);
        if (w) out.wards.push(w);
        out.keywords.push("ward");
      } else {
        const two = lower.split(/\s+/).slice(0, 2).join(" ");
        out.keywords.push(two === "first strike" || two === "double strike" ? two : firstWord(p));
      }
    }
  }
  return out;
}

function filterMatchesSource(f: ObjectFilter, s: QualitySource): boolean {
  const subs = s.subtypes ?? [];
  const sups = s.supertypes ?? [];
  if ((f.types ?? []).some((t) => !s.types.includes(t))) return false;
  if ((f.notTypes ?? []).some((t) => s.types.includes(t))) return false;
  if ((f.subtypes ?? []).some((t) => !subs.includes(t))) return false;
  if ((f.notSubtypes ?? []).some((t) => subs.includes(t))) return false;
  if ((f.supertypes ?? []).some((t) => !sups.includes(t))) return false;
  if ((f.notSupertypes ?? []).some((t) => sups.includes(t))) return false;
  const c = f.colours;
  if (c) {
    if (c.anyOf && ![...c.anyOf].some((x) => s.colours.includes(x))) return false;
    if (c.noneOf && [...c.noneOf].some((x) => s.colours.includes(x))) return false;
    if (c.colourless === true && s.colours.length > 0) return false;
    if (c.colourless === false && s.colours.length === 0) return false;
    if (c.multicoloured && s.colours.length < 2) return false;
    if (c.monocoloured && s.colours.length !== 1) return false;
  }
  if (f.manaValue && typeof f.manaValue.value === "number") {
    if (s.manaValue === undefined || !compareNum(s.manaValue, f.manaValue.op, f.manaValue.value))
      return false;
  }
  return true;
}

/** Whether a source has the quality (CR 702.16a, 105.2, 205). */
export function sourceHasQuality(source: QualitySource, q: Quality): boolean {
  switch (q.kind) {
    case "everything":
      return true;
    case "colour":
      return source.colours.includes(q.colour);
    case "colourless":
      return source.colours.length === 0;
    case "multicoloured":
      return source.colours.length >= 2;
    case "monocoloured":
      return source.colours.length === 1;
    case "type":
      return source.types.includes(q.type);
    case "subtype":
      return (source.subtypes ?? []).includes(q.subtype);
    case "abilities":
      return source.kind !== undefined && source.kind !== "spell" && q.abilityKinds.includes(source.kind);
    case "manaValue":
      return source.manaValue !== undefined && compareNum(source.manaValue, q.op, q.value);
    case "filter":
      return (!q.spellsOnly || source.kind === "spell") && filterMatchesSource(q.filter, source);
    case "unknown":
      // fail safe: an ability we can't read is assumed to apply (the engine offers "resolve manually")
      return true;
  }
}

/** CR 702.16: the profile has protection from this source. */
export function hasProtectionFrom(profile: TargetingProfile, source: QualitySource): boolean {
  return profile.protections.some((q) => sourceHasQuality(source, q));
}

/** CR 702.16e: damage from this source to a permanent or player with these abilities is prevented. */
export function isDamagePrevented(recipientAbilities: readonly string[], source: QualitySource): boolean {
  return hasProtectionFrom(targetingProfile(recipientAbilities), source);
}

/**
 * CR 702.16c/d: whether an Aura, Equipment or Fortification can be attached to a permanent (or an Aura to a
 * player) with these abilities. Protection stops it; so does the state-based action in CR 704.5m/704.5n.
 */
export function canAttachTo(hostAbilities: readonly string[], attachment: QualitySource): boolean {
  return !hasProtectionFrom(targetingProfile(hostAbilities), attachment);
}

/** CR 702.16f: whether a creature with these characteristics can block an attacker with these abilities. */
export function canBlockAttacker(attackerAbilities: readonly string[], blocker: QualitySource): boolean {
  return !hasProtectionFrom(targetingProfile(attackerAbilities), blocker);
}

/** Whether a restriction line forbids this spell or ability. */
export function restrictionForbids(
  r: TargetRestriction,
  source: QualitySource,
  isSpell: boolean,
  byOpponent: boolean,
): boolean {
  if (r.unknown) return true;
  if (r.opponentsOnly && !byOpponent) return false;
  const sel = isSpell ? r.spells : r.abilities;
  if (sel === null) return false;
  if (!sel.quality) return true;
  const has = sourceHasQuality(source, sel.quality);
  return sel.negate ? !has : has;
}

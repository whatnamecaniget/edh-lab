/**
 * What an object's or player's abilities say about targeting: hexproof (CR 702.11), shroud (702.18),
 * protection (702.16), ward (702.21), "can't be the target of ..." restrictions and plain keywords.
 * Also the four protection checks (DEBT: damage, enchant/equip, block, target) other rules modules use.
 */
import type { ColourString } from "../../card.ts";
import { CARD_TYPES, COLOUR_WORDS, escapeRegExp, singularSubtype } from "./words.ts";

/** A quality protection or hexproof can name (CR 702.16a). */
export type Quality =
  | { readonly kind: "colour"; readonly colour: string }
  | { readonly kind: "colourless" }
  | { readonly kind: "multicoloured" }
  | { readonly kind: "monocoloured" }
  | { readonly kind: "type"; readonly type: string }
  | { readonly kind: "subtype"; readonly subtype: string }
  | { readonly kind: "everything" };

/** "pay {2}", "pay 3 life", "discard a card", or any other cost kept as text for the players. */
export type WardCost =
  | { readonly kind: "mana"; readonly mana: string }
  | { readonly kind: "life"; readonly amount: number }
  | { readonly kind: "discard"; readonly count: number }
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
}

/** The characteristics of a source that protection and hexproof compare against. */
export interface QualitySource {
  readonly colours: ColourString;
  readonly types: readonly string[];
  readonly subtypes?: readonly string[];
}

/** First words that start a keyword ability; a line whose pieces don't all start with one is not a keyword line. */
const KEYWORD_STARTS = new Set(
  (
    "flying reach trample deathtouch lifelink vigilance haste defender first double menace hexproof indestructible " +
    "shroud flash infect horsemanship shadow fear intimidate flanking bushido ward changeling prowess toxic wither " +
    "persist undying islandwalk swampwalk forestwalk mountainwalk plainswalk protection from and banding rampage " +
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
  if (/^[A-Z][a-z'-]+$/.test(t)) return [{ kind: "subtype", subtype: singularSubtype(t) }];
  return [];
}

/** "protection from white and from blue" -> qualities (CR 702.16g). */
function qualitiesAfterFrom(rest: string): Quality[] {
  return rest
    .split(/\s*,?\s*(?:and\s+)?from\s+/i)
    .filter((p) => p.trim().length > 0)
    .flatMap(parseQualityText);
}

function parseWard(piece: string): WardCost | undefined {
  const m = /^ward\s*(?:—|-)?\s*(.*)$/i.exec(piece.trim());
  if (!m) return undefined;
  const rest = (m[1] ?? "").replace(/\.$/, "").trim();
  if (/^(\{[^}]+\})+$/.test(rest)) return { kind: "mana", mana: rest };
  const life = /^pay (\d+) life$/i.exec(rest);
  if (life) return { kind: "life", amount: Number(life[1]) };
  const discard = /^discard (a|one|two|\d+) cards?$/i.exec(rest);
  if (discard) {
    const n = discard[1] === "a" || discard[1] === "one" ? 1 : discard[1] === "two" ? 2 : Number(discard[1]);
    return { kind: "discard", count: n };
  }
  return { kind: "other", text: rest };
}

function selector(text: string): QualitySelector | undefined {
  const t = text.trim();
  if (t === "") return {};
  const non = /^non-?(.+)$/i.exec(t);
  if (non) {
    const q = parseQualityText(non[1] ?? "");
    return q.length === 1 ? { quality: q[0] as Quality, negate: true } : undefined;
  }
  const q = parseQualityText(t);
  return q.length === 1 ? { quality: q[0] as Quality } : undefined;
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
  // "<sel> spells or abilities from <sel> sources" | "<sel> spells or abilities" | "<sel> spells" | "abilities ..."
  let s = /^(.*?)\s*spells or abilities from (.*?)\s*sources$/i.exec(rest);
  if (s) {
    const a = selector(s[1] ?? "");
    const b = selector(s[2] ?? "");
    return a && b ? { spells: a, abilities: b, opponentsOnly } : undefined;
  }
  s = /^(.*?)\s*spells or abilities$/i.exec(rest);
  if (s) {
    const a = selector(s[1] ?? "");
    return a ? { spells: a, abilities: a, opponentsOnly } : undefined;
  }
  s = /^(.*?)\s*spells$/i.exec(rest);
  if (s) {
    const a = selector(s[1] ?? "");
    return a ? { spells: a, abilities: null, opponentsOnly } : undefined;
  }
  s = /^abilities(?: from (.*?) sources)?$/i.exec(rest);
  if (s) {
    const a = selector(s[1] ?? "");
    return a ? { spells: null, abilities: a, opponentsOnly } : undefined;
  }
  return undefined;
}

/**
 * Reads an object's or player's ability lines. Only lines about itself count: "Flying, hexproof",
 * "Protection from red", "Ward—Pay 3 life.", "This creature can't be the target of ...", "You have hexproof."
 * Lines that grant abilities to others ("Creatures you control have hexproof") are ignored.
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
  };
  for (const raw of abilities) {
    let line = raw.replace(/\([^()]*\)/g, "").trim();
    if (name) line = line.replace(new RegExp(`\\b${escapeRegExp(name)}\\b`, "g"), "~");
    line = line.replace(/^(this (creature|permanent|artifact|enchantment|land|planeswalker))\b/i, "~");
    const youHave = /^you have (.+?)\.?$/i.exec(line);
    if (youHave) line = youHave[1] ?? line;
    const r = parseRestriction(line);
    if (r) {
      out.restrictions.push(r);
      continue;
    }
    const body = line.replace(/\.$/, "");
    if (/[.:]/.test(body)) continue;
    // split into keyword pieces; "from blue" / "and from black" continue the previous protection piece
    const pieces: string[] = [];
    for (const p of body.split(/[,;]\s*/)) {
      const t = p.trim();
      if (/^(and )?from\b/i.test(t) && pieces.length > 0) pieces[pieces.length - 1] += `, ${t}`;
      else if (t) pieces.push(t);
    }
    const firstWord = (p: string) => (p.split(/[\s—{]/)[0] ?? "").toLowerCase();
    if (pieces.length === 0 || !pieces.every((p) => KEYWORD_STARTS.has(firstWord(p)))) continue;
    for (const p of pieces) {
      const lower = p.toLowerCase();
      if (lower === "hexproof") {
        out.hexproof = true;
        out.keywords.push("hexproof");
      } else if (lower.startsWith("hexproof from ")) {
        out.hexproofFrom.push(...qualitiesAfterFrom(p.slice("hexproof from ".length)));
        out.keywords.push("hexproof");
      } else if (lower === "shroud") {
        out.shroud = true;
        out.keywords.push("shroud");
      } else if (lower.startsWith("protection from ")) {
        out.protections.push(...qualitiesAfterFrom(p.slice("protection from ".length)));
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
  if (r.opponentsOnly && !byOpponent) return false;
  const sel = isSpell ? r.spells : r.abilities;
  if (sel === null) return false;
  if (!sel.quality) return true;
  const has = sourceHasQuality(source, sel.quality);
  return sel.negate ? !has : has;
}

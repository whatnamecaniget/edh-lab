/**
 * Who can be a commander (CR 903.3), which two cards can share the command zone (CR 702.124) and what a
 * commander's own deck-construction abilities change (CR 903.5e).
 */
import type { ColourString, CompactCard } from "./card.ts";
import { cardRulesLines, frontType, hasType, isLegendary, parseTypeLine } from "./card-helpers.ts";
import { normaliseColours } from "./colour.ts";

export type PartnerAbility =
  | { kind: "partner" }
  | { kind: "partnerWith"; name: string }
  | { kind: "partnerText"; text: string }
  /** "Partner—Friends forever" (or the older printed "Friends forever"); one of the 702.124i abilities. */
  | { kind: "friendsForever" }
  | { kind: "chooseBackground" }
  | { kind: "doctorsCompanion" };

export type PairRoute =
  | "partner"
  | "partnerWith"
  | "partnerText"
  | "friendsForever"
  | "background"
  | "doctor";

export interface PairResult {
  ok: boolean;
  /** CR rule that allowed the pair, or the rule that it breaks. */
  rule: string;
  /** Which partner ability allowed the pair. */
  via?: PairRoute;
  message: string;
}

const norm = (s: string): string => s.trim().replace(/[’‘]/g, "'").toLowerCase();

/** "Tevesh Szat, Doom of Fools can be your commander." (CR 903.3a) */
function saysCanBeCommander(card: CompactCard): boolean {
  return cardRulesLines(card).some((l) => /\bcan be your commander\b/i.test(l));
}

/** Cards like Grist that are creatures in every zone but the battlefield ("…isn't on the battlefield, it's a … creature"). */
function isCreatureOffBattlefield(card: CompactCard): boolean {
  return cardRulesLines(card).some((l) => /isn't on the battlefield, it's a [^.]*\bcreature\b/i.test(l));
}

/**
 * CR 903.3 (rules of 2026-11-06): a legendary card that is (a) a creature card, (b) a Vehicle card, or
 * (c) a Spacecraft card with a power/toughness box; 903.3a: or a card whose text says it can be your
 * commander. Uses the front face (CR 712.6a: a double-faced card outside the battlefield and stack has only its front-face characteristics).
 */
export function canBeCommander(card: CompactCard): boolean {
  if (saysCanBeCommander(card)) return true;
  if (!isLegendary(card)) return false;
  const subtypes = parseTypeLine(frontType(card)).subtypes;
  return (
    hasType(card, "Creature") ||
    isCreatureOffBattlefield(card) ||
    subtypes.includes("Vehicle") ||
    (subtypes.includes("Spacecraft") && card.pow !== undefined)
  );
}

/** Partner abilities printed on a card (CR 702.124), read from rules text without reminder text. */
export function partnerAbilities(card: CompactCard): PartnerAbility[] {
  return cardRulesLines(card).flatMap((line) => {
    const a = parsePartnerLine(line);
    return a ? [a] : [];
  });
}

function parsePartnerLine(line: string): PartnerAbility | undefined {
  const l = line.replace(/[’‘]/g, "'");
  if (/^partner$/i.test(l)) return { kind: "partner" };
  const withName = /^partner with (.+?)\.?$/i.exec(l)?.[1];
  if (withName) return { kind: "partnerWith", name: withName.trim() };
  const dashText = /^partner\s*[—–-]\s*(.+?)\.?$/i.exec(l)?.[1]?.trim();
  if (dashText)
    return /^friends forever$/i.test(dashText)
      ? { kind: "friendsForever" }
      : { kind: "partnerText", text: dashText };
  if (/^friends forever$/i.test(l)) return { kind: "friendsForever" };
  if (/^choose a background$/i.test(l)) return { kind: "chooseBackground" };
  if (/^doctor's companion$/i.test(l)) return { kind: "doctorsCompanion" };
  return undefined;
}

/** A legendary enchantment with the Background subtype. */
export function isBackground(card: CompactCard): boolean {
  const t = parseTypeLine(frontType(card));
  return (
    t.supertypes.includes("Legendary") && t.types.includes("Enchantment") && t.subtypes.includes("Background")
  );
}

/** A legendary Time Lord Doctor creature card with no other creature types (CR 702.124m). */
export function isTimeLordDoctor(card: CompactCard): boolean {
  const t = parseTypeLine(frontType(card));
  const subtypes = [...t.subtypes].sort().join(" ");
  return isLegendary(card) && t.types.includes("Creature") && subtypes === "Doctor Lord Time";
}

const has = (abilities: PartnerAbility[], kind: PartnerAbility["kind"]): boolean =>
  abilities.some((a) => a.kind === kind);

const sameName = (a: CompactCard, b: CompactCard): boolean => norm(a.name) === norm(b.name);

function namesCard(abilities: PartnerAbility[], target: CompactCard): boolean {
  const names = [target.name, ...(target.faces?.map((f) => f.name) ?? [])].map(norm);
  return abilities.some((a) => a.kind === "partnerWith" && names.includes(norm(a.name)));
}

function ok(rule: string, via: PairRoute, message: string): PairResult {
  return { ok: true, rule, via, message };
}

function fail(rule: string, message: string): PairResult {
  return { ok: false, rule, message };
}

/** Background route, in one direction: `lead` has Choose a Background, `bg` is a Background. */
function backgroundPair(lead: CompactCard, bg: CompactCard): boolean {
  return has(partnerAbilities(lead), "chooseBackground") && canBeCommander(lead) && isBackground(bg);
}

function doctorPair(companion: CompactCard, doctor: CompactCard): boolean {
  return (
    has(partnerAbilities(companion), "doctorsCompanion") &&
    isLegendary(companion) &&
    hasType(companion, "Creature") &&
    isTimeLordDoctor(doctor)
  );
}

/**
 * Whether two cards can be designated together as your commander (CR 702.124). If a card has more than
 * one partner ability any one may be used (702.124g), but different abilities never combine (702.124f).
 */
export function validateCommanderPair(a: CompactCard, b: CompactCard): PairResult {
  const pair = `${a.name} and ${b.name}`;
  if (sameName(a, b)) return fail("903.5b", `${a.name} cannot be paired with itself.`);

  if (backgroundPair(a, b) || backgroundPair(b, a))
    return ok("702.124k", "background", `${pair}: Choose a Background.`);
  if (doctorPair(a, b) || doctorPair(b, a)) return ok("702.124m", "doctor", `${pair}: Doctor's companion.`);

  const pa = partnerAbilities(a);
  const pb = partnerAbilities(b);
  for (const c of [a, b]) {
    if (!canBeCommander(c)) return fail("903.3", `${c.name} cannot be a commander.`);
  }

  if (has(pa, "partner") && has(pb, "partner"))
    return ok("702.124h", "partner", `${pair}: both have partner.`);
  if (namesCard(pa, b) && namesCard(pb, a))
    return ok("702.124j", "partnerWith", `${pair}: partner with each other.`);
  if (has(pa, "friendsForever") && has(pb, "friendsForever"))
    return ok("702.124i", "friendsForever", `${pair}: both have friends forever.`);
  const textsB = new Set(pb.flatMap((x) => (x.kind === "partnerText" ? [norm(x.text)] : [])));
  if (pa.some((x) => x.kind === "partnerText" && textsB.has(norm(x.text))))
    return ok("702.124i", "partnerText", `${pair}: same partner ability.`);

  if (pa.length === 0 || pb.length === 0) {
    const lacking = pa.length === 0 ? a : b;
    return fail("702.124a", `${lacking.name} has no partner ability, so ${pair} cannot both be commanders.`);
  }
  const withA = pa.find((x) => x.kind === "partnerWith");
  const withB = pb.find((x) => x.kind === "partnerWith");
  if (withA && withB)
    return fail("702.124j", `"Partner with" must name the other card: ${pair} do not name each other.`);
  return fail("702.124f", `${pair} have different partner abilities, which cannot be combined.`);
}

/**
 * CR 903.4b: "If X is your commander, choose a color before the game begins. X is the chosen color."
 * (Clara Oswald, The Prismatic Piper, Faceless One.) Scryfall gives these cards an empty `ci`.
 */
export function choosesColour(card: CompactCard): boolean {
  return cardRulesLines(card).some((l) =>
    /\bis your commander, choose a colou?r before the game begins\b/i.test(l),
  );
}

/** A choice that is exactly one colour letter (W, U, B, R or G), or "" if it is not. */
export function singleColour(choice: string | undefined): ColourString {
  return choice !== undefined && /^[WUBRG]$/i.test(choice.trim()) ? normaliseColours(choice) : "";
}

/**
 * Colour identity of the commanders with the colours chosen under CR 903.4b added (`choices` maps a commander's
 * name to its colour). The choice applies during deck construction (903.4b); a missing or invalid choice adds
 * nothing, so callers should check `choosesColour` for a commander that needs one.
 */
export function commanderColourIdentity(
  commanders: readonly CompactCard[],
  choices: Readonly<Record<string, string>> = {},
): ColourString {
  const chosen = commanders
    .filter(choosesColour)
    .map((c) => singleColour(choices[c.name]))
    .join("");
  return normaliseColours(commanders.map((c) => c.ci).join("") + chosen);
}

/** Combined colour identity of one or two commanders (CR 702.124c), from Scryfall `ci`. */
export function combinedColourIdentity(commanders: readonly CompactCard[]): ColourString {
  return normaliseColours(commanders.map((c) => c.ci).join(""));
}

/** A predicate over cards with a short description for messages. */
export interface CardClass {
  describe: string;
  test: (card: CompactCard) => boolean;
}

/**
 * What a commander's deck-construction abilities change (CR 903.5e, 113.6n, 903.3a): abilities such as
 * "Rulebreaker — A deck with this commander can have Angel cards of any color identity and any basic land
 * cards." They apply only while the card is designated as a commander and work before the game begins.
 * They never change legality (113.6n): the banned list still applies.
 */
export interface DeckConstruction {
  /** Every card may have any colour identity (The Paradise Bird). */
  anyColourIdentity: boolean;
  /** Basic land cards are allowed whatever colours they produce (CR 903.5d lifted). */
  anyBasicLand: boolean;
  /** Any land card is allowed (Grizzlegom, Hurloon Hero). */
  anyLand: boolean;
  /** Cards allowed whatever their colour identity (Angels for Seluma, Aura cards, Food makers…). */
  anyIdentityCards: CardClass[];
  /** Instant and sorcery cards may add one colour of the player's choice (Tolabow, Loch Rascal). */
  spellExtraColour: boolean;
  /** The deck has a minimum of 100 cards but no maximum (Whtz, The Covert Blue Mage). */
  noMaximumSize: boolean;
  /** Deck-construction abilities that were recognised but cannot be checked from card data. */
  unchecked: { card: string; text: string }[];
}

export const NO_DECK_CONSTRUCTION: DeckConstruction = Object.freeze({
  anyColourIdentity: false,
  anyBasicLand: false,
  anyLand: false,
  anyIdentityCards: [],
  spellExtraColour: false,
  noMaximumSize: false,
  unchecked: [],
});

/** Copy limits ("A deck can have any number of cards named…") are the card's own rule, see copyLimit. */
const COPY_LIMIT_LINE = /^(?:DCI ruling\s*[—–-]\s*)?a deck can have (?:any number of|up to|only one)\b/i;

const DECK_CONSTRUCTION_LINE =
  /\b(?:a|your) (?:starting )?deck (?:with this commander (?:or companion )?)?(?:can|may|has) (?:have|contain|include|no maximum)\b|\bduring deck construction\b/i;

/** Front-face type words (card types, supertypes and subtypes), lower case. */
function typeWords(card: CompactCard): string[] {
  const t = parseTypeLine(frontType(card));
  return [...t.supertypes, ...t.types, ...t.subtypes].map((w) => w.toLowerCase());
}

/** "Angel", "artifact creature and Equipment", with an optional mana value floor. */
function cardClassFromNoun(noun: string, minMv: number | undefined): CardClass {
  const alternatives = noun.split(/\s+and\s+/i).map((alt) => alt.trim().toLowerCase().split(/\s+/));
  return {
    describe: `${noun} cards${minMv === undefined ? "" : ` with mana value ${minMv} or greater`}`,
    test: (card) => {
      if (minMv !== undefined && card.mv < minMv) return false;
      const words = typeWords(card);
      return alternatives.some((alt) => alt.every((w) => words.includes(w)));
    },
  };
}

const FOOD_MAKER: CardClass = {
  describe: "cards that can create Food tokens",
  test: (card) => cardRulesLines(card).some((l) => /\bcreates?\b[^.]*\bFood\b/i.test(l)),
};

/** Reads one rules line; returns false if it is a deck-construction ability it cannot interpret. */
function readConstructionLine(line: string, out: DeckConstruction): boolean {
  const text = line
    .replace(/[’‘]/g, "'")
    .replace(/^Rulebreaker(?: companion)?\s*[—–-]\s*/i, "")
    .trim();

  if (
    /^if .+ is your commander, your starting deck can contain any number of cards beyond the maximum deck size/i.test(
      text,
    )
  ) {
    out.noMaximumSize = true;
    return true;
  }
  if (/^if .+ is your commander, your deck can include cards of any colou?r identity\.?$/i.test(text)) {
    out.anyColourIdentity = true;
    return true;
  }
  if (
    /^if .+ is your commander, the colou?r identity of instant and sorcery cards in your deck can include one colou?r of your choice not in your commander's colou?r identity/i.test(
      text,
    )
  ) {
    out.spellExtraColour = true;
    if (/your deck can have any basic land cards\.?$/i.test(text)) out.anyBasicLand = true;
    return true;
  }
  if (
    /\bif it is, your deck can contain any basic land cards and cards of any colou?r identity that can create food tokens\.?$/i.test(
      text,
    )
  ) {
    out.anyBasicLand = true;
    out.anyIdentityCards.push(FOOD_MAKER);
    return true;
  }
  if (/^a deck with this commander has no maximum deck size\.?$/i.test(text)) {
    out.noMaximumSize = true;
    return true;
  }
  const body = /^a deck with this commander can have (.+?)\.?$/i.exec(text)?.[1];
  if (body === undefined) return false;
  let rest = body;
  const basics = /(?:^|\s+and\s+)any basic land cards$/i.exec(rest);
  if (basics) {
    out.anyBasicLand = true;
    rest = rest.slice(0, basics.index).trim();
    if (rest === "") return true;
  }
  if (/^any land cards$/i.test(rest)) {
    out.anyLand = true;
    return true;
  }
  const m = /^(.+?) cards(?: with mana value (\d+) or greater)? of any colou?r identity$/i.exec(rest);
  if (!m?.[1]) return false;
  out.anyIdentityCards.push(cardClassFromNoun(m[1], m[2] === undefined ? undefined : Number(m[2])));
  return true;
}

/**
 * Deck-construction abilities of the designated commanders (CR 903.5e). Unrecognised abilities that look like
 * deck-construction rules end up in `unchecked` so the validator can say it did not check them.
 */
export function deckConstruction(commanders: readonly CompactCard[]): DeckConstruction {
  const out: DeckConstruction = {
    anyColourIdentity: false,
    anyBasicLand: false,
    anyLand: false,
    anyIdentityCards: [],
    spellExtraColour: false,
    noMaximumSize: false,
    unchecked: [],
  };
  for (const commander of commanders) {
    for (const line of cardRulesLines(commander)) {
      if (COPY_LIMIT_LINE.test(line)) continue;
      const text = line.replace(/[’‘]/g, "'");
      if (!/^Rulebreaker\b/i.test(text) && !DECK_CONSTRUCTION_LINE.test(text)) continue;
      if (!readConstructionLine(line, out)) out.unchecked.push({ card: commander.name, text: line });
    }
  }
  return out;
}

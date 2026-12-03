/**
 * Who can be a commander (CR 903.3) and which two cards can share the command zone (CR 702.124).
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

/** Combined colour identity of one or two commanders (CR 702.124c), from Scryfall `ci`. */
export function combinedColourIdentity(commanders: readonly CompactCard[]): ColourString {
  return normaliseColours(commanders.map((c) => c.ci).join(""));
}

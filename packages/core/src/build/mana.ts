/**
 * What a card does for your mana (T-149), read first from the goldfish's own card profile (sim/profile.ts),
 * so the builder and the goldfish agree. Tagger's `ramp` tag also covers cards that make no lasting mana for
 * you; those are recognised by their Oracle text. The rule: a card keeps the ramp role unless it is known
 * not to make lasting mana. A card neither the profile nor these patterns can read keeps Tagger's tag.
 * - lasting: the profile reads a rock or a dork that taps for mana every turn, land ramp or extra land drops,
 *   or a permanent that makes a Treasure every turn by itself (T-152: Smothering Tithe, Tireless Provisioner
 *   and Black Market Connections, which the goldfish plays as one mana a turn, so builder and goldfish agree);
 * - burst: known not to make lasting mana (CR 605.1a mana abilities that use the card or another permanent
 *   up, CR 111.10a Treasure): mana once (rituals and other instants and sorceries that add mana, Lotus
 *   Petal, the Spirit Guides, Mana Vault and Grim and Basalt Monolith, which do not untap for free: paying to
 *   untap them makes no mana, though they keep the ramp role, see nonUntappingRock; mana when it enters), Treasure, Gold and Eldrazi Spawn or Scion made once or on
 *   events the deck must supply (Galazeth Prismari, Storm-Kiln Artist, Pitiless Plunderer; Bootleggers' Stash
 *   turns a land's mana into a Treasure, no mana more), sacrifice outlets that make mana (Ashnod's Altar, Skirk
 *   Prospector), and removal that gives the opponent a land (Path to Exile, Imprisoned in the Moon);
 * - unread: anything else: mana "for each Elf" (Priest of Titania), triggered or doubled mana (Lotus Cobra,
 *   Utopia Sprawl, Mana Reflection), activated land searches (Wayfarer's Bauble), counters (Everflowing
 *   Chalice, Runaway Steam-Kin), tapping creatures (Springleaf Drum). Lands are left to the land rules.
 * A card that also puts lands onto the battlefield (Gaea's Touch) is never burst.
 */
import type { CompactCard } from "../card.ts";
import { isLand, parseTypeLine, rulesLines } from "../card-helpers.ts";
import { profileCard } from "../sim/profile.ts";
import type { BuildRole } from "./types.ts";

export type ManaKind = "lasting" | "burst" | "unread";

/** Every colour: the profile's "any colour" mana is then never empty. */
const WUBRG = 31;
/** An effect that adds mana (CR 106.1): "Add {B}{B}{B}", "add an amount of {C}", "adds an additional {U}". */
const ADDS_MANA = /\badds?\b[^.]*(?:\{[WUBRGCS]\}|\bmana\b)/i;
/** Tokens that are mana spent once: Treasure (CR 111.10a), Gold, Eldrazi Spawn and Scion. */
const ONE_SHOT_TOKENS = /\bTreasures?\b|\bGold tokens?\b|\bEldrazi (?:Spawn|Scion)\b/;
/** An activated ability, "cost: effect" (CR 602.1), whose cost holds no quoted ability. */
const ACTIVATED = /^([^:"]+): (.+)$/;
/** The card itself as a cost: "Sacrifice this artifact", "Exile this card from your hand", "Sacrifice ~". */
const SELF = "(?:~|this (?:creature|artifact|enchantment|permanent|token|card))";
const USES_ITSELF = new RegExp(String.raw`\bSacrifice ${SELF}|\bExile ${SELF}`, "i");
/**
 * Another permanent as a cost: "Sacrifice a creature", "Sacrifice another Goblin", "Exile a creature you
 * control". Gilded Goose's Food is left out: it makes its own.
 */
const USES_ANOTHER =
  /\bSacrifice (?:a|an|another|two|three|X|one or more|any number of) (?!Food\b)|\bExile (?:a|an|another) [^,]*\byou control\b/i;
/** A repeatable mana ability: the effect adds mana and the cost uses nothing up. */
const USES_UP = /\b(?:Sacrifice|Exile|Discard|Remove)\b/i;
const ENTERS_ADD = new RegExp(String.raw`^When ${SELF} enters(?: the battlefield)?, (?:you may )?add\b`, "i");
/** Removal that gives the opponent a land: Path to Exile, Settle the Wreckage, Imprisoned in the Moon. */
const GIVES_LAND: readonly RegExp[] = [
  /\b(?:its|their) controller (?:may )?search(?:es)? (?:their|his or her) library for/i,
  /\bthat player (?:may )?search(?:es)? (?:their|his or her) library for[^.]*\bland/i,
  /^Enchanted (?:creature|permanent)\b[^.]* is a (?:colorless )?(?:\w+ )?land\b/i,
];
/**
 * Lands onto your battlefield or extra land drops (Gaea's Touch, Burgeoning, Splendid Reclamation): ramp
 * whatever else it does.
 */
const LAND_RAMP =
  /\bland cards?\b[^.]*\b(?:onto|to) the battlefield\b|\b(?:Forest|Plains|Island|Swamp|Mountain)s? cards?\b[^.]*\b(?:onto|to) the battlefield\b|\badditional lands?\b/i;

/**
 * Mana the text makes besides ADDS_MANA: "it produces twice as much of that mana" (Mana Reflection), "Untap
 * target Forest" (Arbor Elf), "untap all lands you control" (Sword of Feast and Famine).
 */
const PRODUCES_MANA =
  /\bproduces?\b[^.]*\bmana\b|\buntap (?:target|all|up to \w+ target) (?:\w+ )?(?:lands?|Forests?|Plains|Islands?|Swamps?|Mountains?)\b/i;

interface Reading {
  kind: ManaKind;
  /** The front face makes mana or puts lands onto the battlefield, by its text. */
  manaText: boolean;
}

const readings = new WeakMap<CompactCard, Reading>();

/** Rules lines of the front face (the one the goldfish reads, CR 712.8), the card's name written "~". */
function frontLines(card: CompactCard): string[] {
  const face = card.faces?.[0];
  const name = face?.name ?? card.name;
  const comma = name.indexOf(", ");
  const names = comma > 2 ? [name, name.slice(0, comma)] : [name];
  return rulesLines(face?.text ?? card.text).map((l) => names.reduce((s, n) => s.split(n).join("~"), l));
}

const frontTypes = (card: CompactCard): string[] =>
  parseTypeLine(card.faces?.[0]?.type ?? card.type.split(" // ")[0] ?? card.type).types;

/** An instant or sorcery (CR 304, 307): its mana, if any, is made once. */
function isSpell(card: CompactCard): boolean {
  const types = frontTypes(card);
  return (types.includes("Instant") || types.includes("Sorcery")) && !types.includes("Creature");
}

const givesLand = (line: string): boolean => GIVES_LAND.some((re) => re.test(line));

/** Mana made once, by the text: a spell that adds mana, mana on entering, a mana ability that uses up a card. */
function oneShotText(card: CompactCard, lines: readonly string[]): boolean {
  if (isSpell(card) && lines.some((l) => ADDS_MANA.test(l))) return true;
  if (lines.some((l) => ENTERS_ADD.test(l))) return true;
  for (const l of lines) {
    const m = ACTIVATED.exec(l);
    // Mana a granted ability makes ("Target land gains \"{T}: Add {C}{C}\"") is not this ability's.
    if (!m || !ADDS_MANA.test((m[2] ?? "").replace(/"[^"]*"/g, ""))) continue;
    const cost = m[1] ?? "";
    if (USES_ITSELF.test(cost) || USES_ANOTHER.test(cost)) return true;
  }
  return false;
}

/** Has a mana ability it can use again and again: "{T}: Add {R}." (Savvy Profiteer, Luck Bobblehead). */
function repeatableMana(lines: readonly string[]): boolean {
  return lines.some((l) => {
    const m = ACTIVATED.exec(l);
    return m !== null && /^Add\b/.test(m[2] ?? "") && !USES_UP.test(m[1] ?? "");
  });
}

function classify(card: CompactCard, lines: readonly string[]): ManaKind {
  if (isLand(card)) return "unread";
  const p = profileCard(card, WUBRG, []);
  if ((p.rampLands?.battlefield ?? 0) > 0 || (p.extraLandDrops ?? 0) > 0) return "lasting";
  // A Treasure is spent once, but a card the goldfish plays as mana every turn makes a new one each turn
  // (T-152): Smothering Tithe's and Tireless Provisioner's profiles give one mana a turn. Other Treasure makers
  // need something to make more: no lasting source. A card with its own "{T}: Add" (Savvy Profiteer) is one.
  if (p.mana && !p.mana.once) return "lasting";
  const tokens = !repeatableMana(lines) && lines.some((l) => ONE_SHOT_TOKENS.test(l));
  const gives = lines.filter(givesLand);
  if (lines.some((l) => !gives.includes(l) && LAND_RAMP.test(l))) return "unread";
  if (p.mana?.once || tokens || gives.length > 0 || oneShotText(card, lines)) return "burst";
  return "unread";
}

function reading(card: CompactCard): Reading {
  let r = readings.get(card);
  if (!r) {
    const lines = frontLines(card);
    r = {
      kind: classify(card, lines),
      manaText: lines.some((l) => ADDS_MANA.test(l) || PRODUCES_MANA.test(l) || LAND_RAMP.test(l)),
    };
    readings.set(card, r);
  }
  return r;
}

export const manaKind = (card: CompactCard): ManaKind => reading(card).kind;

/**
 * A permanent that taps for mana but "doesn't untap during your untap step" (Mana Vault, Grim and Basalt
 * Monolith): mana once (burst), yet a real turn of acceleration, so it keeps Tagger's ramp role (T-152).
 */
export function nonUntappingRock(card: CompactCard): boolean {
  if (isLand(card)) return false;
  const lines = frontLines(card);
  return lines.some((l) => /\bdoesn't untap during your untap step\b/i.test(l)) && repeatableMana(lines);
}

/**
 * How soon a mana source the goldfish plays (manaKind "lasting"; lands never) makes mana, as its profile reads
 * it: 2 the turn it enters (a Talisman, Nature's Lore's untapped Forest), 1 a turn later (a dork, a rock or a
 * land that enters tapped, extra land drops), 0 not a source the goldfish plays (a mox, Mana Echoes). In power
 * mode a card leaves only for one at least as quick (T-152), so the deck stays as fast as the goldfish
 * measured it.
 */
export function manaPace(card: CompactCard): 0 | 1 | 2 {
  if (isLand(card) || reading(card).kind !== "lasting") return 0;
  const p = profileCard(card, WUBRG, []);
  if (p.mana && !p.mana.once) return p.mana.sick ? 1 : 2;
  if (p.rampLands && p.rampLands.battlefield > 0) return p.rampLands.tapped ? 1 : 2;
  return 1;
}

/**
 * A lasting mana source, which in power mode leaves only for another one (upgrade/swaps.ts): what the goldfish
 * reads as lasting mana, or a card with the ramp role (`roles`, as cleaned by cleanRoles) the goldfish cannot
 * read whose text makes mana or puts lands onto the battlefield (Priest of Titania, Utopia Sprawl, Everflowing
 * Chalice, Wayfarer's Bauble). Tagger's ramp tag on recursion (Sun Titan, Carmen) keeps the role but is no
 * mana source. Lands never.
 */
export function lastingSource(card: CompactCard, roles: readonly BuildRole[]): boolean {
  if (isLand(card)) return false;
  const r = reading(card);
  return r.kind === "lasting" || (r.kind === "unread" && r.manaText && roles.includes("ramp"));
}

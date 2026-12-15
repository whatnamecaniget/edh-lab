/**
 * Characteristic matching shared by the checks: type names, enchant restrictions (CR 702.5) and
 * protection (CR 702.16c/d/j).
 */
import type { EnchantSpec, PermanentFilter, PlayerId, SbaPermanent, SbaPlayer } from "./types.ts";

const COLOUR_NAMES: Readonly<Record<string, string>> = {
  white: "W",
  blue: "U",
  black: "B",
  red: "R",
  green: "G",
};

/** All type names of a permanent (card types, subtypes, supertypes), lower-cased. */
export function typeNames(p: SbaPermanent): Set<string> {
  return new Set([...p.types, ...(p.subtypes ?? []), ...(p.supertypes ?? [])].map((t) => t.toLowerCase()));
}

export function hasType(p: SbaPermanent, type: string): boolean {
  const t = type.toLowerCase();
  return p.types.some((x) => x.toLowerCase() === t);
}

export function hasSubtype(p: SbaPermanent, subtype: string): boolean {
  const t = subtype.toLowerCase();
  return (p.subtypes ?? []).some((x) => x.toLowerCase() === t);
}

export function hasSupertype(p: SbaPermanent, supertype: string): boolean {
  const t = supertype.toLowerCase();
  return (p.supertypes ?? []).some((x) => x.toLowerCase() === t);
}

function colourLetters(colors: string | undefined): string {
  return (colors ?? "").toUpperCase().replace(/[^WUBRG]/g, "");
}

export function matchesFilter(p: SbaPermanent, filter: PermanentFilter): boolean {
  const names = typeNames(p);
  if (!filter.is.every((n) => names.has(n.toLowerCase()))) return false;
  if ((filter.not ?? []).some((n) => names.has(n.toLowerCase()))) return false;
  const colours = colourLetters(p.colors);
  if (filter.colorsAnyOf !== undefined && ![...filter.colorsAnyOf].some((c) => colours.includes(c)))
    return false;
  if (filter.colorsNoneOf !== undefined && [...filter.colorsNoneOf].some((c) => colours.includes(c)))
    return false;
  if (filter.tapped === true && p.tapped !== true) return false;
  return true;
}

function controllerOk(
  rule: "you" | "opponent" | "not-you" | undefined,
  auraController: PlayerId,
  other: PlayerId,
): boolean {
  if (rule === undefined) return true;
  if (rule === "you") return other === auraController;
  // Free-for-all multiplayer: every other player is an opponent (CR 102.3).
  return other !== auraController;
}

/** Whether every enchant ability of `aura` allows it to enchant permanent `target` (CR 702.5c). */
export function canEnchantPermanent(aura: SbaPermanent, target: SbaPermanent): boolean {
  return (aura.enchant ?? []).every(
    (spec: EnchantSpec) =>
      spec.target === "permanent" &&
      spec.alternatives.some((alt) => matchesFilter(target, alt)) &&
      controllerOk(spec.controller, aura.controller, target.controller),
  );
}

/** Whether `aura` may enchant `player` (CR 702.5d). With no known enchant spec only existence is checked. */
export function canEnchantPlayer(aura: SbaPermanent, player: PlayerId): boolean {
  return (aura.enchant ?? []).every(
    (spec) => spec.target === "player" && controllerOk(spec.controller, aura.controller, player),
  );
}

/**
 * Whether something with protection qualities `qualities` has protection from `source` (CR 702.16a/j).
 * Qualities: colour letters or names, "multicolored", "monocolored", "colorless", "everything",
 * "player:<id>" (sources controlled by that player), or any card type / subtype / supertype name.
 */
export function protectedFrom(qualities: readonly string[] | undefined, source: SbaPermanent): boolean {
  if (!qualities || qualities.length === 0) return false;
  const colours = colourLetters(source.colors);
  const names = typeNames(source);
  return qualities.some((raw) => {
    const q = raw.trim();
    const lower = q.toLowerCase();
    if (lower === "everything") return true;
    if (lower.startsWith("player:")) return source.controller === q.slice("player:".length);
    if (/^[WUBRG]$/.test(q)) return colours.includes(q);
    const named = COLOUR_NAMES[lower];
    if (named) return colours.includes(named);
    if (lower === "multicolored" || lower === "multicoloured") return colours.length > 1;
    if (lower === "monocolored" || lower === "monocoloured") return colours.length === 1;
    if (lower === "colorless" || lower === "colourless") return colours.length === 0;
    const singular = lower.endsWith("s") ? lower.slice(0, -1) : lower;
    return names.has(lower) || names.has(singular);
  });
}

export function playerProtectedFrom(player: SbaPlayer, source: SbaPermanent): boolean {
  return protectedFrom(player.protectionFrom, source);
}

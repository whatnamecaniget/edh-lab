/**
 * T-193: permanents an effect made a creature (Earthbend, Awaken, animate-land effects, or by hand), as the
 * engine's view reports them (`GameView.animated`): the table shows them as creatures, with their base power and
 * toughness plus counters, in the creatures row, and without the summoning-sickness hint when they have haste.
 * Pure helpers; no DOM.
 */
import type { CompactCard, engine } from "@edh-lab/core";
import type { CardView } from "./model";

export type AnimatedView = engine.AnimatedView;
export type Animated = Readonly<Record<string, AnimatedView>> | undefined;

const cap = (k: string): string => k.replace(/^./, (c) => c.toUpperCase());

/** "Basic Land — Forest" with "Creature" added (CR 205.2a: card types before the dash). */
function withTypes(line: string, types: readonly string[]): string {
  const [left = "", right] = line.split(" — ");
  const words = left.split(" ").filter(Boolean);
  for (const t of types) if (!words.includes(t)) words.push(t);
  return right === undefined ? words.join(" ") : `${words.join(" ")} — ${right}`;
}

/**
 * The card data as the table shows an animated permanent: its types with "Creature", its base power and
 * toughness, and the keywords it gained (Haste). Anything else is the card's own.
 */
export function animatedInfo(
  info: CompactCard | undefined,
  anim: AnimatedView | undefined,
): CompactCard | undefined {
  if (!info || !anim) return info;
  const add = anim.types.filter((t) => t !== "Land" || !/\bLand\b/.test(info.type));
  const kw = [...info.kw, ...anim.keywords.map(cap).filter((k) => !info.kw.includes(k))];
  const front = info.faces?.[0];
  return {
    ...info,
    type: withTypes(info.type.split(" // ")[0] ?? info.type, add),
    kw,
    ...(anim.power !== null ? { pow: String(anim.power) } : {}),
    ...(anim.toughness !== null ? { tou: String(anim.toughness) } : {}),
    ...(front && info.faces
      ? { faces: [{ ...front, type: withTypes(front.type, add) }, ...info.faces.slice(1)] }
      : {}),
  };
}

/**
 * Power and toughness of an animated permanent: its base plus +1/+1 and -1/-1 counters (CR 613.4b, 122.1b).
 * Always shown: a land prints no power and toughness box.
 */
export function animatedPT(card: CardView, anim: AnimatedView | undefined): string {
  if (!anim || anim.power === null || anim.toughness === null) return "";
  const d = (card.counters["+1/+1"] ?? 0) - (card.counters["-1/-1"] ?? 0);
  return `${anim.power + d}/${anim.toughness + d}`;
}

/** What the "make it a creature" form holds. */
export interface AnimateForm {
  power: number;
  toughness: number;
  haste: boolean;
  counters: number;
  /** Until it leaves the battlefield, or until end of turn. */
  until: "leaves" | "turn";
  /** Earthbend: it returns to the battlefield tapped when it dies or is exiled (CR 701.66a). */
  returns: boolean;
}

/** Earthbend's defaults: a 0/0 with haste that stays a creature and comes back when it dies or is exiled. */
export const EARTHBEND_FORM: AnimateForm = {
  power: 0,
  toughness: 0,
  haste: true,
  counters: 0,
  until: "leaves",
  returns: true,
};

const whole = (n: number, max: number): number =>
  Number.isFinite(n) ? Math.min(max, Math.max(0, Math.floor(n))) : 0;

/** The engine intent for the form (T-193 `animate`), with the numbers kept in range. */
export function animateIntent(card: number, f: AnimateForm): Record<string, unknown> {
  return {
    type: "animate",
    card,
    power: whole(f.power, 99),
    toughness: whole(f.toughness, 99),
    haste: f.haste,
    ...(whole(f.counters, 99) > 0 ? { counters: whole(f.counters, 99) } : {}),
    until: f.until,
    ...(f.returns && f.until === "leaves" ? { returns: true } : {}),
  };
}

/**
 * Pure helpers for the dedicated decision screens (T-184): scry and surveil piles, the library search list,
 * "you may" quotes, modes and mana. No DOM; the components only draw what these return, and every answer is
 * the engine's `{ effect: … }` shape (core `EffectAnswer`).
 */
import type { CompactCard, engine } from "@edh-lab/core";
import { type CardView, cardImageSrc, cardName } from "./model";

export type EffectDecision = Extract<engine.Decision, { kind: "effect" }>;
export type EffectPrompt = engine.EffectPrompt;

/** What the frame of a screen shows about the card that asks. */
export interface Frame {
  title: string;
  kicker: string;
  cr: string;
  thumb: { name: string; type: string; src: string | undefined } | null;
}

export type Send = (answer: unknown) => Promise<void>;

export const isEffect = (d: engine.Decision | undefined): d is EffectDecision => d?.kind === "effect";

/** What the screen needs to show one card: its name, type line, cost, rules text and art. */
export interface CardRow {
  id: number;
  name: string;
  oracleId: string;
  type: string;
  text: string;
  cost: string;
  src?: string | undefined;
}

/** Looks cards up by id: the table's card views and the card data by oracle id. */
export function cardRows(
  ids: readonly number[],
  byId: ReadonlyMap<number, { card: CardView }>,
  info: (card: CardView) => CompactCard | undefined,
): CardRow[] {
  return ids.map((id) => {
    const card = byId.get(id)?.card;
    const data = card ? info(card) : undefined;
    return {
      id,
      name: card ? cardName(card) : "A card",
      oracleId: card?.face?.oracleId ?? `?${id}`,
      type: data?.faces?.[0]?.type ?? data?.type ?? "",
      text: data?.faces?.[0]?.text ?? data?.text ?? "",
      cost: data?.faces?.[0]?.mc ?? data?.mc ?? "",
      src: card ? cardImageSrc(card, data) : undefined,
    };
  });
}

/* ---------- scry, surveil (CR 701.22a, 701.25a) ---------- */

export interface Piles {
  /** Cards that stay on top of the library, top first. */
  top: number[];
  /** Cards that go to the bottom (scry) or the graveyard (surveil), in the order they were looked at. */
  out: number[];
}

/** Moves one card earlier (-1) or later (+1) among the cards kept on top. */
export function moveCard(top: readonly number[], id: number, by: -1 | 1): number[] {
  const i = top.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= top.length) return [...top];
  const next = [...top];
  [next[i], next[j]] = [next[j] as number, next[i] as number];
  return next;
}

/** `order`: the cards as they were looked at, top of the library first. */
export function sendOut(p: Piles, id: number, order: readonly number[]): Piles {
  if (!p.top.includes(id)) return p;
  return { top: p.top.filter((x) => x !== id), out: order.filter((x) => x === id || p.out.includes(x)) };
}

/** A card put back goes to the end of the top pile (it is the one the player just decided to keep). */
export function backToTop(p: Piles, id: number, order: readonly number[]): Piles {
  if (!p.out.includes(id)) return p;
  return { top: [...p.top, id], out: order.filter((x) => p.out.includes(x) && x !== id) };
}

export const scryAnswer = (top: readonly number[]): engine.DecisionAnswer => ({ effect: { top: [...top] } });

/* ---------- search, look at the top, choose (CR 701.23, 608.2d) ---------- */

/** Cards with the same name are one row with a count; `ids` are the table cards behind it. */
export interface RowGroup {
  key: string;
  name: string;
  type: string;
  text: string;
  cost: string;
  src?: string | undefined;
  ids: number[];
}

/** `sorted` false keeps the order the cards came in (the top of the library first). */
export function groupRows(rows: readonly CardRow[], sorted = true): RowGroup[] {
  const out = new Map<string, RowGroup>();
  for (const r of rows) {
    const g = out.get(r.oracleId);
    if (g) g.ids.push(r.id);
    else
      out.set(r.oracleId, {
        key: r.oracleId,
        name: r.name,
        type: r.type,
        text: r.text,
        cost: r.cost,
        src: r.src,
        ids: [r.id],
      });
  }
  const groups = [...out.values()];
  return sorted ? groups.sort((a, b) => a.name.localeCompare(b.name) || a.key.localeCompare(b.key)) : groups;
}

const TYPES = ["Land", "Creature", "Artifact", "Enchantment", "Instant", "Sorcery", "Planeswalker", "Battle"];
const typesOf = (type: string): string[] => {
  const main = type.split(/\s[—-]\s/)[0] ?? "";
  return TYPES.filter((t) => new RegExp(`\\b${t}\\b`).test(main));
};

/** The card types present in the rows with how many cards have each, most first. */
export function typeFacets(groups: readonly RowGroup[]): { type: string; count: number }[] {
  const n = new Map<string, number>();
  for (const g of groups) for (const t of typesOf(g.type)) n.set(t, (n.get(t) ?? 0) + g.ids.length);
  return [...n]
    .map(([type, count]) => ({ type, count }))
    .sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}

/** Rows whose name, type line or rules text hold every word of the query, and have any of the chosen types. */
export function filterRows(groups: readonly RowGroup[], query: string, types: readonly string[]): RowGroup[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  return groups.filter((g) => {
    if (types.length > 0 && !typesOf(g.type).some((t) => types.includes(t))) return false;
    const hay = `${g.name} ${g.type} ${g.text}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

export const countCards = (groups: readonly RowGroup[]): number =>
  groups.reduce((n, g) => n + g.ids.length, 0);

/** One more card of this row. One allowed: it replaces the choice. At the limit nothing changes. */
export function addPick(chosen: readonly number[], g: RowGroup, max: number): number[] {
  const next = g.ids.find((id) => !chosen.includes(id));
  if (next === undefined) return [...chosen];
  if (max === 1) return [next];
  if (chosen.length >= max) return [...chosen];
  return [...chosen, next];
}

/** One card fewer of this row (the last one chosen). */
export function removePick(chosen: readonly number[], g: RowGroup): number[] {
  const last = [...chosen].reverse().find((id) => g.ids.includes(id));
  return last === undefined ? [...chosen] : chosen.filter((id) => id !== last);
}

export const countIn = (chosen: readonly number[], g: RowGroup): number =>
  g.ids.filter((id) => chosen.includes(id)).length;

export const pickAnswer = (chosen: readonly number[]): engine.DecisionAnswer => ({
  effect: { chosen: [...chosen] },
});

const VERBS: Record<string, (s: string) => string> = {
  hand: (s) => `Take ${s}`,
  split: (s) => `Take ${s}`,
  battlefield: (s) => `Put ${s} onto the battlefield`,
  PutOntoBattlefield: (s) => `Put ${s} onto the battlefield`,
  graveyard: (s) => `Put ${s} into your graveyard`,
  top: (s) => `Put ${s} on top of your library`,
  exile: (s) => `Exile ${s}`,
  Exile: (s) => `Exile ${s}`,
  Sacrifice: (s) => `Sacrifice ${s}`,
  Discard: (s) => `Discard ${s}`,
  Bounce: (s) => `Return ${s} to hand`,
  Tap: (s) => `Tap ${s}`,
  Proliferate: (s) => `Proliferate ${s}`,
};

/** The button that takes the choice: "Take Sol Ring", "Put Forest onto the battlefield", "Sacrifice 2 cards". */
export function pickLabel(purpose: string | undefined, names: readonly string[], max: number): string {
  if (names.length === 0) return max === 1 ? "Choose a card" : `Choose up to ${max} cards`;
  const unique = [...new Set(names)];
  const summary =
    names.length === 1
      ? (names[0] as string)
      : unique.length <= 2
        ? unique.join(" and ")
        : `${names.length} cards`;
  return (VERBS[purpose ?? ""] ?? ((s: string) => `Choose ${s}`))(summary);
}

/** The card's words without the engine's own trailing instruction ("Choose up to 1 (you may find nothing).") */
export const quoteOf = (text: string): string =>
  text.replace(/\s*Choose (?:up to |exactly )?\d+(?: \(you may find nothing\))?\.$/, "").trim();

/** Where found cards go, in words. */
export function purposeText(purpose: string | undefined): string {
  switch (purpose) {
    case "hand":
      return "into your hand";
    case "battlefield":
      return "onto the battlefield";
    case "graveyard":
      return "into your graveyard";
    case "top":
      return "on top of your library";
    case "exile":
      return "into exile";
    case "split":
      return "one onto the battlefield, the rest into your hand";
    default:
      return "";
  }
}

/* ---------- modes (CR 700.2) ---------- */

export function toggleMode(chosen: readonly number[], mode: number, max: number): number[] {
  if (chosen.includes(mode)) return chosen.filter((m) => m !== mode);
  if (max === 1) return [mode];
  return chosen.length >= max ? [...chosen] : [...chosen, mode];
}

export const modeAnswer = (modes: readonly number[]): engine.DecisionAnswer => ({
  effect: { modes: [...modes].sort((a, b) => a - b) },
});

/* ---------- mana (CR 106.1) ---------- */

export const manaAnswer = (symbols: readonly string[]): engine.DecisionAnswer => ({
  effect: { mana: symbols.map((s) => `{${s.replace(/[{}]/g, "")}}`).join("") },
});

/* ---------- you may (CR 608.2d), unless (118.12a) ---------- */

/** The rules text cut into sentences; the ones that offer a choice ("may") are marked. */
export function mayParts(text: string): { text: string; may: boolean }[] {
  return text
    .split(/(?<=[.!?])(?=\s)/)
    .filter((s) => s !== "")
    .map((s) => ({ text: s, may: /\bmay\b/i.test(s) }));
}

export const yesAnswer = (yes: boolean): engine.DecisionAnswer => ({ effect: { yes } });

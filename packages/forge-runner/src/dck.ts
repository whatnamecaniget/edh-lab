/**
 * Our deck model → Forge's `.dck` text (Commander format).
 *
 * Forge reads `[metadata]` (Name=...), `[Commander]`, `[Main]` and `[Sideboard]` sections; each card line is
 * `qty Name` or `qty Name|SET`. Forge treats a companion as a sideboard card. Verified against Forge 2.0.16
 * (see docs/forge-notes.md).
 */
import type { CompactCard } from "@edh-lab/core";

export interface DckCard {
  name: string;
  qty: number;
  /** Set code; written upper-case after `|`. Omit (or "") to let Forge pick a printing. */
  set?: string;
}

export interface DckDeck {
  name: string;
  commanders: string[];
  companion?: string;
  cards: DckCard[];
}

/** Scryfall layouts whose Forge card is named after its front face only. */
const FRONT_FACE_LAYOUTS = new Set([
  "transform",
  "modal_dfc",
  "flip",
  "adventure",
  "meld",
  "reversible_card",
]);

/**
 * Forge's name for a card. Forge keys double-faced, adventure, flip and meld cards by the front face, and split
 * cards (incl. aftermath, fuse and rooms) by both halves joined with " // ", the same as Scryfall.
 */
export function forgeName(card: Pick<CompactCard, "name" | "layout">): string {
  if (card.layout === "split") return card.name;
  if (FRONT_FACE_LAYOUTS.has(card.layout) || card.name.includes(" // ")) {
    return card.name.split(" // ")[0] ?? card.name;
  }
  return card.name;
}

const checkName = (name: string): string => {
  if (name.trim() === "" || /[|\r\n]/.test(name)) {
    throw new Error(`card name cannot be used in a .dck line: ${JSON.stringify(name)}`);
  }
  return name;
};

const line = (qty: number, name: string, set?: string): string => {
  if (!Number.isInteger(qty) || qty < 1)
    throw new Error(`qty must be a positive integer for ${name}: ${qty}`);
  const s = set?.trim();
  return s ? `${qty} ${checkName(name)}|${s.toUpperCase()}` : `${qty} ${checkName(name)}`;
};

export function writeDck(deck: DckDeck): string {
  if (deck.commanders.length === 0) throw new Error(`deck ${deck.name} has no commander`);
  const out: string[] = ["[metadata]", `Name=${deck.name.replace(/[\r\n]+/g, " ").trim()}`, "[Commander]"];
  for (const c of deck.commanders) out.push(line(1, c));
  out.push("[Main]");
  for (const c of deck.cards) out.push(line(c.qty, c.name, c.set));
  if (deck.companion) out.push("[Sideboard]", line(1, deck.companion));
  return `${out.join("\n")}\n`;
}

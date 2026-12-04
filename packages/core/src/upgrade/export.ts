/**
 * Exports of a buy list: Cardmarket Wants text and CSV.
 *
 * Cardmarket Wants import (Buying > Wants > add cards from a decklist): plain text, one card per line.
 * Quantity first, then the name; "1 Sol Ring" and "1x Sol Ring" are both read by decklist importers, and
 * Cardmarket's help pages only say "paste a decklist, one card per line". Those pages do not state a
 * double-faced rule, so we write the full "Front // Back" name (the form Scryfall and Cardmarket listings
 * use). This was checked from help pages and search results only, not by a live import: try one
 * double-faced card in a new Wants list before relying on it.
 */
import type { UpgradeSuggestion } from "./upgrade.ts";

interface Wanted {
  card: { name: string };
  qty?: number;
}

const qtyOf = (w: Wanted): number => Math.max(1, Math.floor(w.qty ?? 1));

/** Cardmarket Wants list: one `<qty> <Card Name>` line per card, trailing newline. */
export function toCardmarketWants(list: readonly Wanted[]): string {
  return list.map((w) => `${qtyOf(w)} ${w.card.name}`).join("\n") + (list.length > 0 ? "\n" : "");
}

const csvField = (s: string): string => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);

/** CSV with a header: quantity, name, eur, replaces, valueScore, inclusion. Fields quoted per RFC 4180. */
export function toCsv(list: readonly UpgradeSuggestion[]): string {
  const head = ["quantity", "name", "eur", "replaces", "valueScore", "inclusion"].join(",");
  const rows = list.map((s) =>
    [
      "1",
      csvField(s.card.name),
      s.eur.toFixed(2),
      csvField(s.replaces?.name ?? ""),
      String(s.valueScore),
      String(s.inclusion),
    ].join(","),
  );
  return `${[head, ...rows].join("\r\n")}\r\n`;
}

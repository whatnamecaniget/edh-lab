import type { BuildPick, BuiltDeck } from "@edh-lab/core";
import { mainType, ROLE_LABEL } from "./model";

export type ExportFormat = "text" | "moxfield" | "archidekt";

export const EXPORT_FORMATS: readonly { id: ExportFormat; label: string; hint: string }[] = [
  {
    id: "text",
    label: "Plain text",
    hint: "One card per line under Commander and Deck headings. Works almost anywhere.",
  },
  {
    id: "moxfield",
    label: "Moxfield",
    hint: "Paste into Moxfield's bulk edit. The commanders come first, then a blank line.",
  },
  {
    id: "archidekt",
    label: "Archidekt",
    hint: "Paste into Archidekt's text import. The category brackets follow Archidekt's documented syntax but are untested there.",
  },
];

const byName = (a: BuildPick, b: BuildPick): number => a.card.name.localeCompare(b.card.name);

/** Cards in decklist order: spells by name, then lands by name. */
const ordered = (picks: readonly BuildPick[]): BuildPick[] => [
  ...picks.filter((p) => !p.land).sort(byName),
  ...picks.filter((p) => p.land).sort(byName),
];

function category(p: BuildPick): string {
  const role = p.roles[0];
  return role ? ROLE_LABEL[role] : mainType(p);
}

/** The deck as text in the chosen format. Every line starts with the quantity and the card name. */
export function exportDeck(deck: Pick<BuiltDeck, "commanders" | "picks">, format: ExportFormat): string {
  const lines: string[] = [];
  const picks = ordered(deck.picks);
  if (format === "text") {
    lines.push("Commander", ...deck.commanders.map((c) => `1 ${c.name}`), "", "Deck");
    for (const p of picks) lines.push(`${p.qty} ${p.card.name}`);
  } else if (format === "moxfield") {
    for (const c of deck.commanders) lines.push(`1 ${c.name} (${c.set.toUpperCase()})`);
    lines.push("");
    for (const p of picks) lines.push(`${p.qty} ${p.card.name} (${p.card.set.toUpperCase()})`);
  } else {
    for (const c of deck.commanders) lines.push(`1x ${c.name} (${c.set}) [Commander{top}]`);
    for (const p of picks) lines.push(`${p.qty}x ${p.card.name} (${p.card.set}) [${category(p)}]`);
  }
  return `${lines.join("\n")}\n`;
}

export const exportFileName = (deck: Pick<BuiltDeck, "commanders">, format: ExportFormat): string => {
  const name = deck.commanders
    .map((c) => c.name)
    .join(" ")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${name || "deck"}-${format}.txt`;
};

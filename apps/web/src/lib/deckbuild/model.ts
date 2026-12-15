import {
  BRACKET_NAMES,
  type Bracket,
  type BuildPick,
  type BuildRole,
  type BuiltDeck,
  frontType,
} from "@edh-lab/core";

/** The five Commander brackets for a picker: "3 · Clash" (official names, pod/bracket.ts). */
export const BRACKET_OPTIONS: { value: string; label: string }[] = ([1, 2, 3, 4, 5] as const).map((b) => ({
  value: String(b),
  label: `${b} · ${BRACKET_NAMES[b]}`,
}));

/** The bracket the builder uses unless one is picked (T-173): 3, Clash. */
export const DEFAULT_BRACKET = "3";

/** A picked bracket as the core takes it; anything else is the default. */
export const toBracket = (v: string): Bracket => {
  const n = Number(v);
  return n === 1 || n === 2 || n === 3 || n === 4 || n === 5 ? n : 3;
};

export const ROLE_LABEL: Record<BuildRole, string> = {
  ramp: "Ramp",
  draw: "Card draw",
  removal: "Removal",
  wipe: "Board wipes",
  tutor: "Tutors",
  protection: "Protection",
  wincon: "Win conditions",
};

export const ROLE_ORDER: readonly BuildRole[] = [
  "ramp",
  "draw",
  "removal",
  "wipe",
  "tutor",
  "protection",
  "wincon",
];

const TYPE_ORDER = [
  "Creature",
  "Planeswalker",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Battle",
  "Land",
] as const;

export type GroupBy = "role" | "type";

export interface CardGroup {
  key: string;
  label: string;
  /** Copies, basics counted by quantity. */
  count: number;
  picks: BuildPick[];
}

/** One word for a card's main type, in the order players sort a decklist. */
export function mainType(pick: BuildPick): string {
  const t = frontType(pick.card);
  if (pick.land || /\bLand\b/.test(t)) return "Land";
  for (const name of TYPE_ORDER) if (new RegExp(`\\b${name}\\b`).test(t)) return name;
  return "Other";
}

const byName = (a: BuildPick, b: BuildPick): number => a.card.name.localeCompare(b.card.name);

function plural(s: string): string {
  if (s === "Sorcery") return "Sorceries";
  if (s === "Other" || s === "Lands" || s === "Other spells") return s;
  return `${s}s`;
}

/** Groups the picks by their first role (then other spells, lands), or by main type. */
export function groupPicks(deck: BuiltDeck, by: GroupBy): CardGroup[] {
  const groups = new Map<string, CardGroup>();
  for (const pick of deck.picks) {
    const key =
      by === "type"
        ? mainType(pick)
        : pick.land
          ? "Lands"
          : (ROLE_ORDER.find((r) => pick.roles.includes(r)) ?? "Other spells");
    let g = groups.get(key);
    if (!g) {
      g = { key, label: key in ROLE_LABEL ? ROLE_LABEL[key as BuildRole] : plural(key), count: 0, picks: [] };
      groups.set(key, g);
    }
    g.picks.push(pick);
    g.count += pick.qty;
  }
  const order: string[] = by === "type" ? [...TYPE_ORDER, "Other"] : [...ROLE_ORDER, "Other spells", "Lands"];
  const out = [...groups.values()].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key));
  for (const g of out) g.picks.sort(byName);
  return out;
}

export const eur = (n: number): string =>
  new Intl.NumberFormat("en-IE", { style: "currency", currency: "EUR" }).format(n);

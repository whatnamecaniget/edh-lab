import {
  type Bracket,
  type CompactCard,
  canBeCommander,
  type EdhrecInput,
  estimateBracket,
} from "@edh-lab/core";

/** Cards of the EDHREC list used to estimate a commander's bracket before any deck is built. */
const PICK_SAMPLE = 99;

export interface PickOptions {
  /** How many commanders. Default 30. */
  count?: number;
  /** Fewest EDHREC decks for a commander to be considered. Default 2000. */
  minDecks?: number;
}

export interface Archetype {
  oid: string;
  name: string;
  /** WUBRG order, "" = colourless. */
  identity: string;
  /** Broad play style derived from the theme. */
  archetype: string;
  /** The EDHREC theme this pick stands for. */
  theme: string;
  /** Estimate from the commander plus the top of its EDHREC list; the built deck gets its own. */
  bracket: Bracket;
  deckCount: number;
  /** Plain sentence: why the commander is in the gauntlet. */
  reason: string;
}

/** Theme -> broad archetype tag. Themes not listed are "midrange". */
const ARCHETYPE_OF: Readonly<Record<string, string>> = {
  aggro: "aggro",
  voltron: "aggro",
  tokens: "go-wide",
  "go-wide": "go-wide",
  "+1/+1 counters": "go-wide",
  control: "control",
  stax: "control",
  "pillow-fort": "control",
  spellslinger: "spells",
  storm: "spells",
  wheels: "spells",
  combo: "combo",
  infinite: "combo",
  reanimator: "graveyard",
  graveyard: "graveyard",
  aristocrats: "graveyard",
  sacrifice: "graveyard",
  ramp: "ramp",
  landfall: "ramp",
  lands: "ramp",
  "big mana": "ramp",
  tribal: "tribal",
  elves: "tribal",
  goblins: "tribal",
  vampires: "tribal",
  dragons: "tribal",
  dinosaurs: "tribal",
  eldrazi: "tribal",
  "group-hug": "politics",
  "group-slug": "politics",
  politics: "politics",
  "lands-matter": "ramp",
  "plus-1-plus-1-counters": "go-wide",
  ninjutsu: "aggro",
  infect: "aggro",
  proliferate: "combo",
  dredge: "graveyard",
  artifacts: "artifacts",
  vehicles: "artifacts",
  enchantress: "enchantments",
  auras: "enchantments",
};

export const archetypeOfTheme = (theme: string): string => ARCHETYPE_OF[theme.toLowerCase()] ?? "midrange";

interface Candidate {
  oid: string;
  card: CompactCard;
  identity: string;
  deckCount: number;
  themes: readonly string[];
  bracket: Bracket;
}

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
const colourKey = (identity: string): "C" | "mono" | "two" | "three+" =>
  identity.length === 0 ? "C" : identity.length === 1 ? "mono" : identity.length === 2 ? "two" : "three+";

function candidatesOf(
  edhrec: EdhrecInput,
  cards: ReadonlyMap<string, CompactCard>,
  minDecks: number,
): Candidate[] {
  const out: Candidate[] = [];
  for (const [oid, page] of Object.entries(edhrec.commanders)) {
    const card = cards.get(oid);
    if (!card || page.deckCount < minDecks || !canBeCommander(card) || card.leg.commander !== "legal")
      continue;
    const entries = [{ card, qty: 1 }];
    for (const [id] of page.cards) {
      const c = cards.get(id);
      if (c && c.oid !== oid && entries.length <= PICK_SAMPLE) entries.push({ card: c, qty: 1 });
    }
    out.push({
      oid,
      card,
      identity: card.ci,
      deckCount: page.deckCount,
      themes: page.themes,
      bracket: estimateBracket({ entries }).bracket,
    });
  }
  return out.sort((a, b) => b.deckCount - a.deckCount || cmp(a.oid, b.oid));
}

/**
 * Picks a diverse set of commanders: colourless, every mono colour, >= 6 two-colour and >= 3 three-plus
 * colour (when the data has them), themes spread, brackets 2-4 all present when the data has them.
 * Deterministic: ties go to the deck count, then the oracle id.
 */
export function pickArchetypes(
  edhrec: EdhrecInput,
  cards: ReadonlyMap<string, CompactCard> | readonly CompactCard[],
  opts: PickOptions = {},
): Archetype[] {
  const count = opts.count ?? 30;
  const pool: ReadonlyMap<string, CompactCard> = Array.isArray(cards)
    ? new Map((cards as readonly CompactCard[]).map((c) => [c.oid, c]))
    : (cards as ReadonlyMap<string, CompactCard>);
  const all = candidatesOf(edhrec, pool, opts.minDecks ?? 2000);
  const chosen: { c: Candidate; theme: string; why: string }[] = [];
  const left = new Set(all);
  const usedThemes = new Set<string>();
  const bracketCount = new Map<number, number>();
  const identityCount = new Map<string, number>();

  const freshTheme = (c: Candidate): string | undefined => c.themes.find((t) => !usedThemes.has(t));
  const score = (c: Candidate): number => {
    let s = Math.log10(c.deckCount);
    if (freshTheme(c)) s += 2;
    if (c.bracket >= 2 && c.bracket <= 4 && !bracketCount.get(c.bracket)) s += 3;
    s -= 0.7 * (identityCount.get(c.identity) ?? 0);
    return s;
  };
  const take = (c: Candidate, why: string): void => {
    const theme = freshTheme(c) ?? c.themes[0] ?? "unthemed";
    chosen.push({ c, theme, why });
    left.delete(c);
    usedThemes.add(theme);
    bracketCount.set(c.bracket, (bracketCount.get(c.bracket) ?? 0) + 1);
    identityCount.set(c.identity, (identityCount.get(c.identity) ?? 0) + 1);
  };
  const best = (ok: (c: Candidate) => boolean): Candidate | undefined => {
    let top: Candidate | undefined;
    let topScore = Number.NEGATIVE_INFINITY;
    for (const c of all) {
      if (!left.has(c) || !ok(c)) continue;
      const s = score(c);
      // `all` is sorted by deck count then oid, so the first best score wins ties.
      if (s > topScore) {
        top = c;
        topScore = s;
      }
    }
    return top;
  };

  const required: { label: string; ok: (c: Candidate) => boolean }[] = [
    { label: "colourless", ok: (c) => c.identity === "" },
    ...[..."WUBRG"].map((k) => ({ label: `mono-${k}`, ok: (c: Candidate) => c.identity === k })),
    ...Array.from({ length: 6 }, () => ({
      label: "two-colour",
      ok: (c: Candidate) => colourKey(c.identity) === "two",
    })),
    ...Array.from({ length: 3 }, () => ({
      label: "three-or-more-colour",
      ok: (c: Candidate) => colourKey(c.identity) === "three+",
    })),
  ];
  for (const r of required) {
    if (chosen.length >= count) break;
    const c = best(r.ok);
    if (c) take(c, `Covers ${r.label}`);
  }
  while (chosen.length < count) {
    const c = best(() => true);
    if (!c) break;
    take(c, "Adds theme and bracket spread");
  }

  return chosen
    .map(({ c, theme, why }) => ({
      oid: c.oid,
      name: c.card.name,
      identity: c.identity,
      archetype: archetypeOfTheme(theme),
      theme,
      bracket: c.bracket,
      deckCount: c.deckCount,
      reason: `${why}; theme ${theme}; bracket ${c.bracket}; ${c.deckCount} EDHREC decks.`,
    }))
    .sort(
      (a, b) => a.identity.length - b.identity.length || cmp(a.identity, b.identity) || cmp(a.name, b.name),
    );
}

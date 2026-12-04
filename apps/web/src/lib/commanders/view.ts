import type { RankedCommander } from "@edh-lab/core";

export type SortKey = "score" | "cheapest" | "owned";

export interface View {
  /** WUBRG letters; a commander is shown when its identity fits inside them. Empty = every commander. */
  colours: string[];
  /** Most EUR to finish the deck; null = no limit. */
  maxBuyEur: number | null;
  ownedOnly: boolean;
  playableOnly: boolean;
  query: string;
  sort: SortKey;
}

export const noView = (): View => ({
  colours: [],
  maxBuyEur: null,
  ownedOnly: false,
  playableOnly: false,
  query: "",
  sort: "score",
});

export const isFiltered = (v: View): boolean =>
  v.colours.length > 0 || v.maxBuyEur !== null || v.ownedOnly || v.playableOnly || v.query.trim() !== "";

const fits = (identity: string, colours: readonly string[]): boolean =>
  colours.length === 0 || [...identity].every((c) => colours.includes(c));

const norm = (s: string): string =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, "'").toLowerCase();

/** Filter, then sort. Ranks are the ranker's own, so a filtered list keeps its original numbers. */
export function applyView(list: readonly RankedCommander[], v: View): RankedCommander[] {
  const q = norm(v.query.trim());
  const out = list.filter(
    (r) =>
      fits(r.colourIdentity, v.colours) &&
      (v.maxBuyEur === null || r.breakdown.cost.buyEur <= v.maxBuyEur) &&
      (!v.ownedOnly || r.commander.owned) &&
      (!v.playableOnly || r.breakdown.viability.viable) &&
      (q === "" || norm(r.name).includes(q)),
  );
  if (v.sort === "cheapest") {
    out.sort((a, b) => a.breakdown.cost.buyEur - b.breakdown.cost.buyEur || a.rank - b.rank);
  } else if (v.sort === "owned") {
    out.sort((a, b) => b.components.staples - a.components.staples || a.rank - b.rank);
  } else {
    out.sort((a, b) => a.rank - b.rank);
  }
  return out;
}

/** Where "Build this deck" goes. A partner pair adds `&partner=` (the lead is the first commander). */
export const builderHref = (base: string, oid: string, partner?: string): string =>
  `${base}/decks/build/?commander=${encodeURIComponent(oid)}${
    partner ? `&partner=${encodeURIComponent(partner)}` : ""
  }`;

/** The builder link for a ranked entry: one commander, or both of a partner pair. */
export const builderHrefFor = (base: string, r: Pick<RankedCommander, "oid" | "pair">): string =>
  r.pair && r.pair.length === 2
    ? builderHref(base, r.pair[0]?.oid ?? r.oid, r.pair[1]?.oid)
    : builderHref(base, r.oid);

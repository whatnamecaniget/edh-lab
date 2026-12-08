/**
 * Compact card record shared by the data pipeline (writer) and the app/core (readers).
 * One record per Scryfall oracle_id. Produced nightly into `cards.json.gz` on the `data` branch, and into
 * `cards.v2.json.gz` with `leg` as a short string (card-wire.ts), which the app downloads.
 * Installed apps keep reading `cards.json.gz`: a breaking change needs a new file name, and
 * CARD_SCHEMA_VERSION goes up only when old apps must refuse the data altogether.
 */
export const CARD_SCHEMA_VERSION = 1;

export type Legality = "legal" | "not_legal" | "banned" | "restricted";
/** Colour letters always in WUBRG order, e.g. "WUB". Empty string = colourless. */
export type ColourString = string;

export interface CardFace {
  name: string;
  /** Mana cost as printed, e.g. "{2}{G}{G}". Empty string if none. */
  mc: string;
  type: string;
  /** Oracle text of this face (may contain reminder text in parentheses). */
  text: string;
  colors?: ColourString;
  /** Colour indicator, if the face has one. */
  ind?: ColourString;
}

export interface CompactCard {
  /** Scryfall oracle_id */
  oid: string;
  /** Full name; multi-face names joined with " // " */
  name: string;
  /** Scryfall layout, e.g. "normal", "transform", "modal_dfc", "adventure", "split", "meld" */
  layout: string;
  /** Mana cost of the card (front face for DFCs); "" if none */
  mc: string;
  /** Mana value (Scryfall cmc) */
  mv: number;
  type: string;
  /** Oracle text; multi-face text joined with "\n//\n" */
  text: string;
  /** Scryfall colour identity, WUBRG order */
  ci: ColourString;
  colors: ColourString;
  /** Colour indicator (single-faced cards with one) */
  ind?: ColourString;
  kw: string[];
  /** Legalities for: commander, brawl, standardbrawl, oathbreaker, duel, paupercommander, predh, vintage, legacy, modern, pioneer, standard, pauper */
  leg: Record<string, Legality>;
  faces?: CardFace[];
  pow?: string;
  tou?: string;
  loy?: string;
  /** On the Commander Game Changers list */
  gc?: boolean;
  /** EDHREC popularity rank (lower = more played) */
  rank?: number;
  /** Cheapest non-foil EUR price across playable paper printings (Cardmarket trend via Scryfall), null if unknown */
  eur: number | null;
  /** Image URL (Scryfall "normal") of the default printing's front face */
  img: string;
  /** Default printing set code */
  set: string;
}

/** One printing, for matching collection CSVs (set + collector number) and per-printing prices. */
export interface CompactPrint {
  /** Scryfall card (printing) id */
  id: string;
  oid: string;
  set: string;
  cn: string;
  lang: string;
  eur: number | null;
  eurFoil: number | null;
}

export type ImportFormat = "manabox" | "delver" | "dragonshield" | "moxfield" | "archidekt" | "text";

/** One normalised line of a collection export. `lang` is a Scryfall-style code where known. */
export interface CollectionRow {
  name: string;
  set?: string;
  cn?: string;
  scryfallId?: string;
  qty: number;
  foil: boolean;
  lang?: string;
  condition?: string;
  source: ImportFormat;
}

export interface ParseResult {
  rows: CollectionRow[];
  warnings: string[];
}

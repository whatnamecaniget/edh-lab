/** The subset of Scryfall's card object (bulk JSON shape) that the pipeline reads. */
export interface ScryfallImageUris {
  normal?: string;
}

export interface ScryfallPrices {
  eur?: string | null;
  eur_foil?: string | null;
}

export interface ScryfallFace {
  name: string;
  oracle_id?: string;
  mana_cost?: string;
  type_line?: string;
  oracle_text?: string;
  colors?: string[];
  color_indicator?: string[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  image_uris?: ScryfallImageUris;
}

export interface ScryfallCard {
  object?: string;
  id: string;
  oracle_id?: string;
  name: string;
  layout: string;
  set: string;
  collector_number: string;
  lang: string;
  mana_cost?: string;
  cmc?: number;
  type_line?: string;
  oracle_text?: string;
  colors?: string[];
  color_identity?: string[];
  color_indicator?: string[];
  keywords?: string[];
  legalities?: Record<string, string>;
  card_faces?: ScryfallFace[];
  power?: string;
  toughness?: string;
  loyalty?: string;
  game_changer?: boolean;
  edhrec_rank?: number;
  image_uris?: ScryfallImageUris;
  prices?: ScryfallPrices;
  set_type?: string;
  border_color?: string;
  oversized?: boolean;
  digital?: boolean;
  games?: string[];
}

import { createReadStream } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { createGunzip, gzipSync } from "node:zlib";
import {
  CARD_SCHEMA_VERSION,
  type CardFace,
  COMPACT_CARDS_FILE,
  type CompactCard,
  type CompactPrint,
  encodeLegality,
  LEGALITY_FORMATS,
  type Legality,
} from "@edh-lab/core";
import type { ScryfallCard, ScryfallFace } from "./types.ts";

export { LEGALITY_FORMATS };

/** Layouts that are not real, deck-buildable cards. */
export const SKIPPED_LAYOUTS: ReadonlySet<string> = new Set([
  "token",
  "double_faced_token",
  "emblem",
  "art_series",
  "front_card",
  "vanguard",
  "planar",
  "scheme",
]);

/**
 * Oracle id of a printing. `reversible_card` printings carry no top-level `oracle_id`
 * (each face has its own); the first face is taken as the card's identity.
 */
export function oracleIdOf(c: ScryfallCard): string | undefined {
  return c.oracle_id || c.card_faces?.[0]?.oracle_id || undefined;
}

export function isGameCard(c: ScryfallCard): boolean {
  if (c.object !== undefined && c.object !== "card") return false;
  if (SKIPPED_LAYOUTS.has(c.layout)) return false;
  return true;
}

/**
 * Sets whose printings never set a card's price. `sum` (Summer Magic) is tournament legal but a rare
 * misprint run with meaningless EUR prices (Badlands 0.02, Grizzly Bears 1100). The others are
 * not tournament legal; they are listed in case their `set_type` ever stops saying so.
 */
const UNPRICED_SETS: ReadonlySet<string> = new Set(["sum", "ced", "cei", "30a", "ptc"]);

/**
 * True if this printing may set the card's price: a normal paper card you can play with.
 * Excludes digital, oversized, gold-bordered and memorabilia printings (World Championship decks,
 * Collectors' Editions, 30th Anniversary). Art series are already dropped by `isGameCard`.
 */
export function setsPrice(c: ScryfallCard): boolean {
  if (c.digital === true || c.oversized === true) return false;
  if (c.games !== undefined && !c.games.includes("paper")) return false;
  if (c.border_color === "gold" || c.set_type === "memorabilia") return false;
  return !UNPRICED_SETS.has(c.set);
}

/**
 * Streams the cards of a Scryfall bulk file one at a time (constant memory).
 * Format is JSON Lines, one card per line; a `.gz` path is gunzipped while streaming.
 */
export async function* streamCards(path: string): AsyncGenerator<ScryfallCard> {
  const raw = createReadStream(path);
  const source = path.endsWith(".gz") ? raw.pipe(createGunzip()) : raw;
  raw.on("error", (e) => source.destroy(e));
  const lines = createInterface({ input: source, crlfDelay: Number.POSITIVE_INFINITY });
  for await (const line of lines) {
    const text = line.trim();
    if (text === "") continue;
    yield JSON.parse(text) as ScryfallCard;
  }
}

const WUBRG = "WUBRG";
export function colourString(colours: readonly string[] | undefined): string {
  const set = new Set(colours ?? []);
  return [...WUBRG].filter((c) => set.has(c)).join("");
}

export function parsePrice(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function mapLegalities(src: Record<string, string> | undefined) {
  const out: Record<string, Legality> = {};
  for (const f of LEGALITY_FORMATS) {
    const v = src?.[f];
    out[f] = v === "legal" || v === "banned" || v === "restricted" ? v : "not_legal";
  }
  return out;
}

function mapFace(f: ScryfallFace): CardFace {
  const face: CardFace = {
    name: f.name,
    mc: f.mana_cost ?? "",
    type: f.type_line ?? "",
    text: f.oracle_text ?? "",
  };
  if (f.colors) face.colors = colourString(f.colors);
  if (f.color_indicator) face.ind = colourString(f.color_indicator);
  return face;
}

export function compactCard(c: ScryfallCard, eur: number | null): CompactCard | null {
  const oid = oracleIdOf(c);
  if (!oid || !isGameCard(c)) return null;
  const faces = c.card_faces;
  const front = faces?.[0];

  const card: CompactCard = {
    oid,
    name: c.name,
    layout: c.layout,
    mc: c.mana_cost || front?.mana_cost || "",
    mv: c.cmc ?? 0,
    type: c.type_line ?? front?.type_line ?? "",
    text: c.oracle_text ?? faces?.map((f) => f.oracle_text ?? "").join("\n//\n") ?? "",
    ci: colourString(c.color_identity),
    colors: colourString(c.colors ?? front?.colors),
    kw: c.keywords ?? [],
    leg: mapLegalities(c.legalities),
    eur,
    img: c.image_uris?.normal ?? front?.image_uris?.normal ?? "",
    set: c.set,
  };
  if (c.color_indicator) card.ind = colourString(c.color_indicator);
  if (faces && faces.length > 0) card.faces = faces.map(mapFace);
  const pow = c.power ?? front?.power;
  const tou = c.toughness ?? front?.toughness;
  const loy = c.loyalty ?? front?.loyalty;
  if (pow !== undefined) card.pow = pow;
  if (tou !== undefined) card.tou = tou;
  if (loy !== undefined) card.loy = loy;
  // Only `true` is emitted; a missing `gc` means false (keeps cards.json.gz small).
  if (c.game_changer === true) card.gc = true;
  if (typeof c.edhrec_rank === "number") card.rank = c.edhrec_rank;
  return card;
}

export function compactPrint(c: ScryfallCard): CompactPrint | null {
  const oid = oracleIdOf(c);
  if (!oid || !isGameCard(c)) return null;
  return {
    id: c.id,
    oid,
    set: c.set,
    cn: c.collector_number,
    lang: c.lang,
    eur: parsePrice(c.prices?.eur),
    eurFoil: parsePrice(c.prices?.eur_foil),
  };
}

export interface CompactInput {
  oraclePath: string;
  defaultPath: string;
  scryfallUpdatedAt: { oracle: string; default: string };
  /** Optional diagnostic sink (the CLI passes console.log). */
  log?: (message: string) => void;
}

export interface CompactResult {
  cards: CompactCard[];
  prints: CompactPrint[];
  /** Game-card printings dropped for lacking any oracle id, counted per layout. Expected empty. */
  dropped: Record<string, number>;
}

/** Streams both bulk files and builds the compact records. */
export async function compact(input: CompactInput): Promise<CompactResult> {
  const prints: CompactPrint[] = [];
  const dropped: Record<string, number> = {};
  const cheapest = new Map<string, number>();
  for await (const raw of streamCards(input.defaultPath)) {
    const p = compactPrint(raw);
    if (!p) {
      if (isGameCard(raw) && !oracleIdOf(raw)) dropped[raw.layout] = (dropped[raw.layout] ?? 0) + 1;
      continue;
    }
    prints.push(p);
    if (p.eur !== null && setsPrice(raw)) {
      const prev = cheapest.get(p.oid);
      if (prev === undefined || p.eur < prev) cheapest.set(p.oid, p.eur);
    }
  }

  const cards: CompactCard[] = [];
  const seen = new Set<string>();
  for await (const raw of streamCards(input.oraclePath)) {
    const oid = oracleIdOf(raw);
    if (!oid || seen.has(oid)) continue;
    const card = compactCard(raw, cheapest.get(oid) ?? null);
    if (!card) continue;
    seen.add(oid);
    cards.push(card);
  }
  const droppedTotal = Object.values(dropped).reduce((a, b) => a + b, 0);
  input.log?.(
    droppedTotal === 0
      ? "dropped 0 game-card printings without an oracle_id"
      : `dropped ${droppedTotal} game-card printings without an oracle_id: ${JSON.stringify(dropped)}`,
  );
  return { cards, prints, dropped };
}

export interface Meta {
  schemaVersion: number;
  builtAt: string;
  scryfallUpdatedAt: { oracle: string; default: string };
  counts: { cards: number; prints: number };
  /** The card file the app should download. Older builds have no such field: `cards.json.gz`. */
  cardsFile: string;
}

/**
 * Runs the compaction and writes cards.json.gz, cards.v2.json.gz, prints.json.gz and meta.json into outDir.
 * cards.json.gz keeps its shape for installed apps and the scripts; cards.v2.json.gz is the smaller one.
 */
export async function writeOutputs(
  input: CompactInput,
  outDir: string,
  now: () => Date = () => new Date(),
): Promise<Meta> {
  const { cards, prints } = await compact(input);
  const meta: Meta = {
    schemaVersion: CARD_SCHEMA_VERSION,
    builtAt: now().toISOString(),
    scryfallUpdatedAt: input.scryfallUpdatedAt,
    counts: { cards: cards.length, prints: prints.length },
    cardsFile: COMPACT_CARDS_FILE,
  };
  await mkdir(outDir, { recursive: true });
  const gz = (v: unknown) => gzipSync(JSON.stringify(v), { level: 9 });
  await writeFile(join(outDir, "cards.json.gz"), gz(cards));
  const wire = cards.map((c) => ({ ...c, leg: encodeLegality(c.leg) }));
  await writeFile(join(outDir, COMPACT_CARDS_FILE), gz(wire));
  await writeFile(join(outDir, "prints.json.gz"), gz(prints));
  await writeFile(join(outDir, "meta.json"), `${JSON.stringify(meta, null, 2)}\n`);
  return meta;
}

import { buildIndex, type CardIndex, type CompactCard, type CompactPrint } from "@edh-lab/core";

export interface Parsed {
  cards: CompactCard[];
  prints: CompactPrint[];
  index: CardIndex;
}

async function gunzipJson<T>(bytes: ArrayBuffer): Promise<T> {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  return JSON.parse(await new Response(stream).text()) as T;
}

/** Decompress, parse and index. Runs inside the worker (and in-thread as a fallback). */
export async function parseFiles(files: { cards: ArrayBuffer; prints: ArrayBuffer }): Promise<Parsed> {
  const cards = await gunzipJson<CompactCard[]>(files.cards);
  const prints = await gunzipJson<CompactPrint[]>(files.prints);
  return { cards, prints, index: buildIndex(cards, prints) };
}

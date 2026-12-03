import { buildIndex, type CardIndex, type CompactCard, type CompactPrint } from "@edh-lab/core";

export interface Parsed {
  cards: CompactCard[];
  prints: CompactPrint[];
  index: CardIndex;
}

/**
 * Some hosts serve .gz with `Content-Encoding: gzip`, so fetch hands back already-decoded bytes.
 * Sniff the gzip magic number and only decompress when it is present.
 */
async function gunzipJson<T>(bytes: ArrayBuffer): Promise<T> {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] === 0x1f && head[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return JSON.parse(await new Response(stream).text()) as T;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

/** Decompress, parse and index. Runs inside the worker (and in-thread as a fallback). */
export async function parseFiles(files: { cards: ArrayBuffer; prints: ArrayBuffer }): Promise<Parsed> {
  const cards = await gunzipJson<CompactCard[]>(files.cards);
  const prints = await gunzipJson<CompactPrint[]>(files.prints);
  return { cards, prints, index: buildIndex(cards, prints) };
}

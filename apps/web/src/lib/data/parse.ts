import { type CompactCard, decodeCards } from "@edh-lab/core";

/** Either card file (cards.json.gz or cards.v2.json.gz). Throws, giving no cards, if any record is unreadable. */
export async function parseCardsFile(bytes: ArrayBuffer): Promise<CompactCard[]> {
  return decodeCards(await parseFile<unknown>(bytes));
}

/**
 * Some hosts serve .gz with `Content-Encoding: gzip`, so fetch hands back already-decoded bytes.
 * Sniff the gzip magic number and only decompress when it is present.
 */
export async function parseFile<T>(bytes: ArrayBuffer): Promise<T[]> {
  const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
  if (head[0] === 0x1f && head[1] === 0x8b) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return JSON.parse(await new Response(stream).text()) as T[];
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as T[];
}

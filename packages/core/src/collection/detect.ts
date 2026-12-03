import { headerCell, isSemicolonHeader, parseCsv } from "./csv.ts";
import { parseCsvFormat } from "./formats.ts";
import { parseText } from "./text.ts";
import type { ImportFormat, ParseResult } from "./types.ts";

/** Guess the format from the header row (case-insensitive). Anything without a CSV header is plain text. */
export function detectFormat(text: string): ImportFormat {
  const body = text.replace(/^﻿/, "");
  if (/^sep=./i.test(body)) return "dragonshield";
  const firstLine = body.split(/\r\n|\r|\n/).find((l) => l.trim() !== "") ?? "";
  const semi = isSemicolonHeader(firstLine);
  if (!semi && !firstLine.includes(",")) return "text";
  const h = new Set((parseCsv(firstLine, semi ? ";" : ",")[0] ?? []).map(headerCell));
  if (h.has("folder name") || (h.has("card name") && h.has("printing"))) return "dragonshield";
  if (h.has("manabox id") || (h.has("set code") && h.has("scryfall id") && h.has("name") && h.has("foil")))
    return "manabox";
  if (h.has("tradelist count") || (h.has("count") && h.has("edition") && h.has("name"))) return "moxfield";
  if (h.has("finish") && h.has("name")) return "archidekt";
  if (h.has("card name") || h.has("edition code") || h.has("collector's number")) return "delver";
  // A plain-text line such as "1x Sol Ring, Foil" is not a header: require a known name column.
  if (h.has("name") && (h.has("quantity") || h.has("qty"))) return "archidekt";
  return "text";
}

export function parseCollection(text: string, format?: ImportFormat): ParseResult {
  const f = format ?? detectFormat(text);
  if (f === "text") return parseText(text);
  return parseCsvFormat(text, f);
}

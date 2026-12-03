import { isSemicolonHeader, parseCsv } from "./csv.ts";
import type { CollectionRow, ImportFormat, ParseResult } from "./types.ts";

/** Lower-cased header aliases per logical field. First alias present in the header wins. */
interface ColumnMap {
  name: string[];
  set: string[];
  cn: string[];
  id: string[];
  qty: string[];
  foil: string[];
  lang: string[];
  cond: string[];
}

const LANGS: Record<string, string> = {
  english: "en",
  german: "de",
  french: "fr",
  italian: "it",
  spanish: "es",
  portuguese: "pt",
  japanese: "ja",
  korean: "ko",
  russian: "ru",
  "chinese simplified": "zhs",
  "simplified chinese": "zhs",
  "chinese traditional": "zht",
  "traditional chinese": "zht",
  chinese: "zhs",
  phyrexian: "ph",
};

export function normaliseLang(v: string): string | undefined {
  const s = v.trim().toLowerCase();
  if (!s) return undefined;
  return LANGS[s] ?? s;
}

export function isFoilValue(v: string | undefined): boolean {
  if (!v) return false;
  const s = v.trim().toLowerCase();
  return !(
    s === "" ||
    s === "normal" ||
    s === "nonfoil" ||
    s === "non-foil" ||
    s === "false" ||
    s === "0" ||
    s === "no"
  );
}

const MAPS: Record<Exclude<ImportFormat, "text">, ColumnMap> = {
  manabox: {
    name: ["name"],
    set: ["set code"],
    cn: ["collector number"],
    id: ["scryfall id"],
    qty: ["quantity"],
    foil: ["foil"],
    lang: ["language"],
    cond: ["condition"],
  },
  dragonshield: {
    name: ["card name", "name"],
    set: ["set code"],
    cn: ["card number", "collector number"],
    id: [],
    qty: ["quantity"],
    foil: ["printing", "finish", "foil"],
    lang: ["language"],
    cond: ["condition"],
  },
  moxfield: {
    name: ["name"],
    set: ["edition"],
    cn: ["collector number"],
    id: [],
    qty: ["count", "quantity"],
    foil: ["foil"],
    lang: ["language"],
    cond: ["condition"],
  },
  delver: {
    name: ["card name", "name", "card"],
    set: ["edition code", "set code", "set", "edition"],
    cn: ["collector's number", "collector number", "card number"],
    id: ["scryfall id"],
    qty: ["quantity", "qty", "count"],
    foil: ["foil"],
    lang: ["language", "lang"],
    cond: ["condition"],
  },
  archidekt: {
    name: ["name"],
    set: ["edition code", "set code"],
    cn: ["collector number"],
    id: ["scryfall id"],
    qty: ["quantity"],
    foil: ["finish", "foil"],
    lang: ["language"],
    cond: ["condition"],
  },
};

function findCol(header: string[], aliases: string[]): number {
  for (const a of aliases) {
    const i = header.indexOf(a);
    if (i >= 0) return i;
  }
  return -1;
}

const norm = (h: string): string => h.trim().toLowerCase().replace(/\s+/g, " ");

/** Parse a CSV export of one app. `text` may start with a `sep=,` line (Dragon Shield). */
export function parseCsvFormat(text: string, format: Exclude<ImportFormat, "text">): ParseResult {
  const warnings: string[] = [];
  const rows: CollectionRow[] = [];
  let body = text.replace(/^﻿/, "");
  let delimiter = ",";
  const sep = /^sep=(.)\s*(?:\r\n|\r|\n)/i.exec(body);
  if (sep) {
    delimiter = sep[1] as string;
    body = body.slice(sep[0].length);
  } else if (isSemicolonHeader(body.split(/\r\n|\r|\n/).find((l) => l.trim() !== "") ?? "")) {
    delimiter = ";";
  }
  const records = parseCsv(body, delimiter);
  const head = records.shift();
  if (!head) return { rows, warnings: ["empty file"] };
  const header = head.map(norm);
  const map = MAPS[format];
  const col = {
    name: findCol(header, map.name),
    set: findCol(header, map.set),
    cn: findCol(header, map.cn),
    id: findCol(header, map.id),
    qty: findCol(header, map.qty),
    foil: findCol(header, map.foil),
    lang: findCol(header, map.lang),
    cond: findCol(header, map.cond),
  };
  if (col.name < 0) return { rows, warnings: [`${format}: no card name column in header`] };

  const get = (r: string[], i: number): string => (i >= 0 ? (r[i] ?? "").trim() : "");
  records.forEach((r, idx) => {
    const name = get(r, col.name);
    if (!name) {
      warnings.push(`row ${idx + 2}: missing name`);
      return;
    }
    const qtyRaw = get(r, col.qty);
    const qty = qtyRaw === "" ? 1 : Number.parseInt(qtyRaw, 10);
    if (!Number.isFinite(qty) || qty < 1) {
      warnings.push(`row ${idx + 2}: bad quantity "${qtyRaw}" for ${name}`);
      return;
    }
    const row: CollectionRow = { name, qty, foil: isFoilValue(get(r, col.foil)), source: format };
    const set = get(r, col.set).toLowerCase();
    if (set) row.set = set;
    const cn = get(r, col.cn);
    if (cn) row.cn = cn;
    const id = get(r, col.id).toLowerCase();
    if (id) row.scryfallId = id;
    const lang = normaliseLang(get(r, col.lang));
    if (lang) row.lang = lang;
    const cond = get(r, col.cond);
    if (cond) row.condition = cond;
    rows.push(row);
  });
  return { rows, warnings };
}

export const parseManabox = (t: string): ParseResult => parseCsvFormat(t, "manabox");
export const parseDragonShield = (t: string): ParseResult => parseCsvFormat(t, "dragonshield");
export const parseMoxfield = (t: string): ParseResult => parseCsvFormat(t, "moxfield");
export const parseDelver = (t: string): ParseResult => parseCsvFormat(t, "delver");
export const parseArchidekt = (t: string): ParseResult => parseCsvFormat(t, "archidekt");

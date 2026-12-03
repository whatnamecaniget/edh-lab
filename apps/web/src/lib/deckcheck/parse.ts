/**
 * Decklist text → lines with quantity, name and section. Reads plain text, Moxfield and Archidekt exports.
 * Does no card lookup; see check.ts.
 */
export type Section = "commander" | "main" | "companion" | "other";

export interface ListLine {
  name: string;
  qty: number;
  section: Section;
  /** 1-based line number in the pasted text. */
  line: number;
  /** Blank-line separated block, counted from 0. Only meaningful before any section header. */
  block: number;
}

export interface ParsedList {
  lines: ListLine[];
  /** True when a Commander header or an Archidekt `[Commander]` category was seen. */
  hasCommanderSection: boolean;
  warnings: string[];
}

const HEADERS: Record<string, Section> = {
  commander: "commander",
  commanders: "commander",
  deck: "main",
  mainboard: "main",
  main: "main",
  companion: "companion",
  sideboard: "other",
  maybeboard: "other",
  considering: "other",
  tokens: "other",
  about: "other",
  name: "other",
};

const sectionFor = (raw: string): Section | undefined => HEADERS[raw.replace(/[:\s]+$/, "").toLowerCase()];

/** Moxfield/MTGO "SB: 1 Name" prefix. */
const SB_PREFIX = /^SB:\s*/i;
const QTY = /^(\d+)\s*[xX]?\s+(.+)$/;
const SET_CN = /\s+\([A-Za-z0-9]{2,6}\)(?:\s+[\w★-]+)?\s*$/;

/** Strips Archidekt/Moxfield decoration from a card name and reports an Archidekt category. */
function cleanName(raw: string): { name: string; category?: string } {
  let s = raw;
  let category: string | undefined;
  s = s.replace(/\^[^^]*\^/g, " ");
  s = s.replace(/\[([^\]]*)\]/g, (_m, c: string) => {
    category ??= c;
    return " ";
  });
  s = s.replace(/\s+\*[A-Za-z]\*/g, " ");
  s = s.replace(/\s+#\S+/g, " ");
  s = s.trim().replace(SET_CN, "");
  const name = s.replace(/\s+/g, " ").trim();
  return category === undefined ? { name } : { name, category };
}

export function parseDeckList(text: string): ParsedList {
  const lines: ListLine[] = [];
  const warnings: string[] = [];
  let section: Section = "main";
  let headerSeen = false;
  let block = 0;
  let pendingBreak = false;
  let hasCommanderSection = false;

  text
    .replace(/^﻿/, "")
    .split(/\r\n|\r|\n/)
    .forEach((rawLine, idx) => {
      const line = rawLine.trim();
      if (line === "") {
        pendingBreak = true;
        return;
      }
      if (line.startsWith("#") || line.startsWith("//")) return;
      const header = sectionFor(line);
      if (header) {
        section = header;
        headerSeen = true;
        if (header === "commander") hasCommanderSection = true;
        pendingBreak = false;
        return;
      }
      if (pendingBreak) {
        block += 1;
        pendingBreak = false;
      }
      let body = line;
      let lineSection = section;
      if (SB_PREFIX.test(body)) {
        body = body.replace(SB_PREFIX, "");
        lineSection = "other";
      }
      const m = QTY.exec(body);
      const qty = m?.[1] ? Number.parseInt(m[1], 10) : 1;
      const { name, category } = cleanName(m?.[2] ?? body);
      if (name === "") {
        warnings.push(`line ${idx + 1}: cannot read "${line}"`);
        return;
      }
      if (qty < 1) {
        warnings.push(`line ${idx + 1}: quantity below 1`);
        return;
      }
      if (category !== undefined) {
        const c = category.toLowerCase();
        if (c.startsWith("commander")) {
          lineSection = "commander";
          hasCommanderSection = true;
        } else if (/^(sideboard|maybeboard|considering)/.test(c)) lineSection = "other";
      }
      lines.push({ name, qty, section: lineSection, line: idx + 1, block: headerSeen ? 0 : block });
    });
  return { lines, hasCommanderSection, warnings };
}

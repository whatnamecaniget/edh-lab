/**
 * Small RFC-4180 CSV parser: quoted fields, escaped quotes (""), CRLF/LF/CR line ends,
 * embedded newlines inside quotes, leading BOM. Fully empty records are skipped.
 */
export function parseCsv(input: string, delimiter = ","): string[][] {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const records: string[][] = [];
  let record: string[] = [];
  let field = "";
  let inQuotes = false;
  let touched = false; // any char seen in current record
  const n = text.length;

  const endRecord = (): void => {
    record.push(field);
    if (touched && !(record.length === 1 && record[0] === "")) records.push(record);
    record = [];
    field = "";
    touched = false;
  };

  for (let i = 0; i < n; i++) {
    const c = text[i] as string;
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else field += c;
      continue;
    }
    if (c === '"') {
      inQuotes = true;
      touched = true;
    } else if (c === delimiter) {
      record.push(field);
      field = "";
      touched = true;
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      endRecord();
    } else {
      field += c;
      touched = true;
    }
  }
  if (touched || field !== "" || record.length > 0) endRecord();
  return records;
}

const KNOWN_COLUMNS = new Set([
  "name",
  "card name",
  "quantity",
  "qty",
  "count",
  "tradelist count",
  "edition",
  "edition code",
  "set code",
  "set name",
  "printing",
  "folder name",
  "foil",
  "finish",
  "scryfall id",
  "manabox id",
  "collector number",
  "collector's number",
  "language",
  "condition",
]);

/** Normalise a header cell for column-name comparison. */
export const headerCell = (c: string): string => c.trim().toLowerCase().replace(/\s+/g, " ");

/**
 * Sniff a `;` delimiter for a CSV with no `sep=` line (European Excel exports).
 * True when the first line split on `;` has at least 2 known column names,
 * so a text line such as "Sol Ring; foil" stays plain text.
 */
export function isSemicolonHeader(firstLine: string): boolean {
  if (!firstLine.includes(";")) return false;
  const cells = parseCsv(firstLine, ";")[0] ?? [];
  return cells.filter((c) => KNOWN_COLUMNS.has(headerCell(c))).length >= 2;
}

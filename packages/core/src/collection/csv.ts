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

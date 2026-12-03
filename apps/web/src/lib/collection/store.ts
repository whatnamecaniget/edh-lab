import type { MatchedEntry } from "@edh-lab/core";
import Dexie, { type EntityTable } from "dexie";

export const BACKUP_SCHEMA_VERSION = 1;

/** One owned card line. Key = oracle_id | printing id | foil | lang. */
export interface OwnedCard {
  key: string;
  oid: string;
  printId: string;
  foil: boolean;
  lang: string;
  qty: number;
  /** Name cache so the collection can be listed before card data loads. */
  name: string;
}

/** What callers hand to the store; `lang` defaults to "en", `name` to "". */
export interface OwnedInput {
  oid: string;
  printId?: string;
  foil: boolean;
  lang?: string;
  qty: number;
  name?: string;
}

export interface CollectionTotals {
  /** Distinct lines (key count). */
  lines: number;
  /** Distinct cards by oracle id. */
  unique: number;
  /** Sum of quantities. */
  cards: number;
}

export interface Backup {
  app: "edh-lab";
  kind: "collection";
  schema: number;
  exportedAt: string;
  rows: OwnedCard[];
}

type CollectionDb = Dexie & { collection: EntityTable<OwnedCard, "key"> };

export const ownedKey = (i: Pick<OwnedInput, "oid" | "printId" | "foil" | "lang">): string =>
  `${i.oid}|${i.printId ?? ""}|${i.foil ? 1 : 0}|${i.lang ?? "en"}`;

/** Collapse inputs with the same key, summing qty. Rows with qty <= 0 are dropped. */
function normalise(inputs: readonly OwnedInput[]): Map<string, OwnedCard> {
  const out = new Map<string, OwnedCard>();
  for (const i of inputs) {
    if (!Number.isFinite(i.qty) || i.qty <= 0) continue;
    const key = ownedKey(i);
    const prev = out.get(key);
    if (prev) {
      prev.qty += i.qty;
      if (!prev.name && i.name) prev.name = i.name;
    } else {
      out.set(key, {
        key,
        oid: i.oid,
        printId: i.printId ?? "",
        foil: i.foil,
        lang: i.lang ?? "en",
        qty: i.qty,
        name: i.name ?? "",
      });
    }
  }
  return out;
}

/** Adapt T-014 matcher output; looks up lang and name through the supplied callbacks. */
export function fromMatched(
  entries: readonly MatchedEntry[],
  lookup: { lang?: (printId: string) => string | undefined; name?: (oid: string) => string | undefined } = {},
): OwnedInput[] {
  return entries.map((e) => {
    const input: OwnedInput = { oid: e.oid, foil: e.foil, qty: e.qty };
    if (e.printId) {
      input.printId = e.printId;
      const lang = lookup.lang?.(e.printId);
      if (lang) input.lang = lang;
    }
    const name = lookup.name?.(e.oid);
    if (name) input.name = name;
    return input;
  });
}

export class BackupError extends Error {}

const isRow = (r: unknown): r is OwnedCard => {
  if (typeof r !== "object" || r === null) return false;
  const o = r as Record<string, unknown>;
  return (
    typeof o.oid === "string" &&
    o.oid !== "" &&
    typeof o.printId === "string" &&
    typeof o.foil === "boolean" &&
    typeof o.lang === "string" &&
    typeof o.qty === "number" &&
    Number.isInteger(o.qty) &&
    o.qty > 0 &&
    typeof o.name === "string"
  );
};

export function parseBackup(text: string): Backup {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    throw new BackupError("This file is not valid JSON.");
  }
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  if (o.app !== "edh-lab" || o.kind !== "collection")
    throw new BackupError("This is not an EDH Lab collection backup.");
  if (typeof o.schema !== "number" || o.schema > BACKUP_SCHEMA_VERSION)
    throw new BackupError(`Backup schema ${String(o.schema)} is newer than this app understands.`);
  if (!Array.isArray(o.rows)) throw new BackupError("Backup has no rows.");
  const bad = o.rows.findIndex((r) => !isRow(r));
  if (bad >= 0) throw new BackupError(`Backup row ${bad + 1} is malformed. Nothing was restored.`);
  return o as unknown as Backup;
}

export class CollectionStore {
  private db: CollectionDb;

  constructor(dbName = "edh-lab-collection") {
    const db = new Dexie(dbName) as CollectionDb;
    db.version(1).stores({ collection: "key, oid" });
    this.db = db;
  }

  /** Add one line, summing onto an existing one. */
  async add(input: OwnedInput): Promise<void> {
    await this.merge([input]);
  }

  /** Sum quantities onto the stored collection. Returns the number of lines touched. */
  async merge(inputs: readonly OwnedInput[]): Promise<number> {
    const rows = normalise(inputs);
    if (rows.size === 0) return 0;
    await this.db.transaction("rw", this.db.collection, async () => {
      const existing = await this.db.collection.bulkGet([...rows.keys()]);
      let i = 0;
      for (const row of rows.values()) {
        const prev = existing[i++];
        if (prev) {
          row.qty += prev.qty;
          if (!row.name) row.name = prev.name;
        }
      }
      await this.db.collection.bulkPut([...rows.values()]);
    });
    return rows.size;
  }

  /** Clear, then write, in one transaction: a failure leaves the old collection untouched. */
  async replace(inputs: readonly OwnedInput[]): Promise<number> {
    const rows = normalise(inputs);
    await this.db.transaction("rw", this.db.collection, async () => {
      await this.db.collection.clear();
      await this.db.collection.bulkPut([...rows.values()]);
    });
    return rows.size;
  }

  async remove(key: string): Promise<void> {
    await this.db.collection.delete(key);
  }

  async clear(): Promise<void> {
    await this.db.collection.clear();
  }

  all(): Promise<OwnedCard[]> {
    return this.db.collection.toArray();
  }

  async totals(): Promise<CollectionTotals> {
    let cards = 0;
    let lines = 0;
    const oids = new Set<string>();
    await this.db.collection.each((r) => {
      lines++;
      cards += r.qty;
      oids.add(r.oid);
    });
    return { lines, unique: oids.size, cards };
  }

  async backup(now: Date = new Date()): Promise<Backup> {
    return {
      app: "edh-lab",
      kind: "collection",
      schema: BACKUP_SCHEMA_VERSION,
      exportedAt: now.toISOString(),
      rows: await this.all(),
    };
  }

  /** Replace the collection with a backup's rows. Throws BackupError before touching anything if invalid. */
  async restore(text: string): Promise<number> {
    return this.replace(parseBackup(text).rows);
  }

  close(): void {
    this.db.close();
  }
}

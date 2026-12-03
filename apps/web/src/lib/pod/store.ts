import Dexie, { type EntityTable } from "dexie";

/** One friend's deck as the user added it. Checks are recomputed from `text` against current card data. */
export interface PodRecord {
  id: string;
  name: string;
  text: string;
  source: "paste" | "archidekt";
  /** Archidekt link, when the deck came from one. */
  url?: string;
  /** Commander oids picked by hand, for lists that name no commander. */
  picks: string[];
  addedAt: number;
}

type PodDb = Dexie & { pod: EntityTable<PodRecord, "id"> };

export const newId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class PodStore {
  private db: PodDb;

  constructor(dbName = "edh-lab-pod") {
    const db = new Dexie(dbName) as PodDb;
    db.version(1).stores({ pod: "id, addedAt" });
    this.db = db;
  }

  /** Decks in the order they were added. */
  async all(): Promise<PodRecord[]> {
    return this.db.pod.orderBy("addedAt").toArray();
  }

  async put(rec: PodRecord): Promise<void> {
    await this.db.pod.put(rec);
  }

  async putMany(recs: readonly PodRecord[]): Promise<void> {
    await this.db.pod.bulkPut([...recs]);
  }

  async remove(id: string): Promise<void> {
    await this.db.pod.delete(id);
  }

  async clear(): Promise<void> {
    await this.db.pod.clear();
  }

  close(): void {
    this.db.close();
  }
}

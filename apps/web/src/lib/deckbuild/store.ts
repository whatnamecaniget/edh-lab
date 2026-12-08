import Dexie, { type EntityTable } from "dexie";

/** One card of a saved deck. The card itself is looked up by oracle id in the current card data. */
export interface SavedPick {
  oid: string;
  qty: number;
  source: "owned" | "buy" | "basic";
  why: string;
  reason: string;
  eur: number | null;
  inclusion?: number;
  synergy?: number;
}

export interface SavedDeck {
  id: string;
  name: string;
  /** Commander oracle id (the first commander of a partner pair). */
  commander: string;
  /** Oracle id of the second commander of a partner pair (CR 702.124); absent for a single commander. */
  partner?: string;
  seed: number;
  variety: number;
  budgetEur: number;
  picks: SavedPick[];
  savedAt: number;
}

type DeckDb = Dexie & { decks: EntityTable<SavedDeck, "id"> };

export const newDeckId = (): string =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class DeckStore {
  private db: DeckDb;

  constructor(dbName = "edh-lab-decks") {
    const db = new Dexie(dbName) as DeckDb;
    db.version(1).stores({ decks: "id, savedAt" });
    this.db = db;
  }

  /** Newest first. */
  async all(): Promise<SavedDeck[]> {
    return this.db.decks.orderBy("savedAt").reverse().toArray();
  }

  async get(id: string): Promise<SavedDeck | undefined> {
    return this.db.decks.get(id);
  }

  async put(deck: SavedDeck): Promise<void> {
    await this.db.decks.put(deck);
  }

  /** Changes only the name, so the deck keeps its place in the list. False for a blank name or unknown id. */
  async rename(id: string, name: string): Promise<boolean> {
    const next = name.trim();
    if (!next) return false;
    return (await this.db.decks.update(id, { name: next })) > 0;
  }

  async remove(id: string): Promise<void> {
    await this.db.decks.delete(id);
  }

  close(): void {
    this.db.close();
  }
}

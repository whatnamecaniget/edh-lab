/**
 * The host's save: everything needed to carry on after a reload (game state with hidden cards, seat tokens,
 * the host key). Kept in this browser only (IndexedDB), one record per room.
 */
import Dexie, { type EntityTable } from "dexie";
import type { HostKey } from "./auth";
import type { DeckVerdict } from "./game";
import type { Ack, ChatLine, LogLine, Phase, RequestKind } from "./protocol";
import type { JsonValue } from "./wire";

export interface SavedSeat {
  token: string;
  name: string;
  deck: DeckVerdict<JsonValue> | null;
  ready: boolean;
  /** Recent answers by message id, oldest first: a message delivered again after a reload is not applied twice. */
  acks: [string, Ack][];
}

export interface SavedRequest {
  id: string;
  by: number;
  kind: RequestKind;
  intent: JsonValue;
  label: string;
  votes: [number, boolean][];
}

export interface SavedHost {
  v: 1;
  roomId: string;
  savedAt: number;
  kind: string;
  phase: Phase;
  trusted: boolean;
  allowIllegal: boolean;
  key: HostKey;
  seats: SavedSeat[];
  game: JsonValue | null;
  chat: ChatLine[];
  log: LogLine[];
  /** Next line number for chat and log. */
  lines: number;
  request: SavedRequest | null;
}

export interface HostStore {
  load(roomId: string): Promise<SavedHost | null>;
  save(saved: SavedHost): Promise<void>;
  remove(roomId: string): Promise<void>;
}

/** For tests, and a host that does not want to keep the game. */
export class MemoryHostStore implements HostStore {
  readonly saves = new Map<string, string>();
  async load(roomId: string): Promise<SavedHost | null> {
    const text = this.saves.get(roomId);
    return text === undefined ? null : (JSON.parse(text) as SavedHost);
  }
  async save(saved: SavedHost): Promise<void> {
    this.saves.set(saved.roomId, JSON.stringify(saved));
  }
  async remove(roomId: string): Promise<void> {
    this.saves.delete(roomId);
  }
}

type TableDb = Dexie & { games: EntityTable<SavedHost, "roomId"> };

/** Games this browser hosts. Its own database (like the pod and deck stores), so no other store migrates. */
export class DexieHostStore implements HostStore {
  private db: TableDb;

  constructor(dbName = "edh-lab-table") {
    const db = new Dexie(dbName) as TableDb;
    db.version(1).stores({ games: "roomId, savedAt" });
    this.db = db;
  }

  async load(roomId: string): Promise<SavedHost | null> {
    const saved = await this.db.games.get(roomId);
    return saved?.v === 1 ? saved : null;
  }

  async save(saved: SavedHost): Promise<void> {
    await this.db.games.put(saved);
  }

  async remove(roomId: string): Promise<void> {
    await this.db.games.delete(roomId);
  }

  /** Room ids, newest first, for a "carry on" list. */
  async rooms(): Promise<{ roomId: string; savedAt: number; phase: Phase }[]> {
    const all = await this.db.games.orderBy("savedAt").reverse().toArray();
    return all.map((s) => ({ roomId: s.roomId, savedAt: s.savedAt, phase: s.phase }));
  }

  close(): void {
    this.db.close();
  }
}

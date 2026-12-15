/**
 * The host's save: everything needed to carry on after a reload (game state with hidden cards, seat tokens,
 * the host key). Kept in this browser only (IndexedDB), one record per room; the last few games are kept.
 */
import Dexie, { type EntityTable } from "dexie";
import type { HostKey } from "./auth";
import type { DeckVerdict } from "./game";
import type { Ack, ChatLine, LogLine, Phase, RequestKind } from "./protocol";
import type { JsonValue } from "./wire";

export const SAVE_VERSION = 2;
/** Games kept in this browser; older ones are dropped when a table opens. */
export const KEEP_GAMES = 5;

export interface SavedSeat {
  token: string;
  name: string;
  deck: DeckVerdict<JsonValue> | null;
  ready: boolean;
  /** Bad messages from this seat so far: a seat past the limit cannot sign in again until the host pardons it. */
  strikes: number;
  /** Recent answers by message id, oldest first: a message delivered again after a reload is not applied twice. */
  acks: [string, Ack][];
  /** Bot level of a seat the host filled with a bot (missing: a person). */
  bot?: string | null;
}

export interface SavedRequest {
  id: string;
  by: number;
  kind: RequestKind;
  intent: JsonValue;
  label: string;
  votes: [number, boolean][];
  /** The game's own vote (mirrored, not the session's). */
  game?: boolean;
}

export interface SavedHost {
  v: typeof SAVE_VERSION;
  roomId: string;
  savedAt: number;
  kind: string;
  /** `GameKind.version` of `game`. */
  gameVersion: number;
  phase: Phase;
  trusted: boolean;
  allowIllegal: boolean;
  /** Rule mode picked in the lobby (games that have them). */
  ruleMode?: string | null;
  /** Bot level that plays for a player who is away; null: nobody does. */
  standIn?: string | null;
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
  /** Keeps `current` and the `keep - 1` most recent other games; drops the rest. */
  prune(keep: number, current: string): Promise<void>;
}

/** For tests, and a host that does not want to keep the game. Keeps structured clones, as IndexedDB does. */
export class MemoryHostStore implements HostStore {
  readonly saves = new Map<string, SavedHost>();
  async load(roomId: string): Promise<SavedHost | null> {
    const saved = this.saves.get(roomId);
    return saved?.v === SAVE_VERSION ? structuredClone(saved) : null;
  }
  async save(saved: SavedHost): Promise<void> {
    this.saves.set(saved.roomId, structuredClone(saved));
  }
  async remove(roomId: string): Promise<void> {
    this.saves.delete(roomId);
  }
  async prune(keep: number, current: string): Promise<void> {
    const others = [...this.saves.values()].filter((s) => s.roomId !== current);
    const old = others.sort((a, b) => b.savedAt - a.savedAt).slice(Math.max(0, keep - 1));
    for (const s of old) this.saves.delete(s.roomId);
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
    return saved?.v === SAVE_VERSION ? saved : null;
  }

  async save(saved: SavedHost): Promise<void> {
    await this.db.games.put(saved);
  }

  async remove(roomId: string): Promise<void> {
    await this.db.games.delete(roomId);
  }

  async prune(keep: number, current: string): Promise<void> {
    const ids = await this.db.games.orderBy("savedAt").reverse().primaryKeys();
    const old = ids.filter((id) => id !== current).slice(Math.max(0, keep - 1));
    await this.db.games.bulkDelete(old);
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

import Dexie, { type EntityTable } from "dexie";
import type { CachedFile, FileCache } from "./loader";

type DataDb = Dexie & { datafiles: EntityTable<CachedFile, "name"> };

/** IndexedDB table `datafiles`: one row per downloaded data file, keyed by file name. */
export class DexieFileCache implements FileCache {
  private db: DataDb;

  constructor(dbName = "edh-lab-data") {
    const db = new Dexie(dbName) as DataDb;
    db.version(1).stores({ datafiles: "name" });
    this.db = db;
  }

  get(name: string): Promise<CachedFile | undefined> {
    return this.db.datafiles.get(name);
  }

  async put(file: CachedFile): Promise<void> {
    await this.db.datafiles.put(file);
  }

  async delete(name: string): Promise<void> {
    await this.db.datafiles.delete(name);
  }
}

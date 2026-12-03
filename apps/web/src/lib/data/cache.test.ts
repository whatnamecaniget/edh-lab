import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { DexieFileCache } from "./cache";

describe("DexieFileCache", () => {
  it("round trips a file through IndexedDB", async () => {
    const c = new DexieFileCache("test-db");
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    await c.put({ name: "cards.json.gz", builtAt: "t1", bytes });
    const got = await c.get("cards.json.gz");
    expect(got?.builtAt).toBe("t1");
    expect(Array.from(new Uint8Array(got?.bytes as ArrayBuffer))).toEqual([1, 2, 3]);
    expect(await c.get("missing")).toBeUndefined();
  });
});

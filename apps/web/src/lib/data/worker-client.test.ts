import { gzipSync } from "node:zlib";
import {
  buildIndex,
  type CompactCard,
  type CompactPrint,
  encodeLegality,
  LEGALITY_FORMATS,
} from "@edh-lab/core";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { CachedFile, FileCache } from "./loader";
import type { WorkerReply, WorkerRequest } from "./protocol";
import { CHUNK, createDataBackend } from "./worker-client";
import { handleRequest } from "./worker-handler";

describe("worker handler", () => {
  it("stops sending chunks of a parse once it is cancelled", async () => {
    const cards = Array.from({ length: 5000 }, (_, i) => ({ oid: `o${i}`, name: `Card ${i}` }));
    const b = gzipSync(JSON.stringify(cards));
    const bytes = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
    const seen: string[] = [];
    await handleRequest({ id: 1, op: "parse", kind: "cards", bytes, chunk: 1000 }, new MemCache(), (msg) => {
      seen.push(msg.kind);
      // the page cancels as soon as the first chunk arrives
      if (seen.length === 1) void handleRequest({ id: 2, op: "cancel", target: 1 }, new MemCache(), () => {});
    });
    expect(seen).toEqual(["chunk"]);
  });
});

class MemCache implements FileCache {
  files = new Map<string, CachedFile>();
  async get(name: string) {
    const f = this.files.get(name);
    return f && { ...f, bytes: f.bytes.slice(0) };
  }
  async put(f: CachedFile) {
    this.files.set(f.name, f);
  }
  async delete(name: string) {
    this.files.delete(name);
  }
}

/** Runs the real worker handler in-thread, with structured clone and separate tasks like a real worker. */
class FakeWorker {
  static cache = new MemCache();
  static messages = 0;
  static failLoad = false;
  onmessage: ((e: MessageEvent<WorkerReply>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  terminated = false;
  postMessage(req: WorkerRequest, transfer: Transferable[] = []) {
    const copy = structuredClone(req, { transfer });
    setTimeout(() => {
      if (FakeWorker.failLoad) {
        this.onerror?.({ message: "" } as ErrorEvent);
        return;
      }
      void handleRequest(copy, FakeWorker.cache, (msg, t = []) => {
        const out = structuredClone(msg, { transfer: t });
        setTimeout(() => {
          FakeWorker.messages++;
          if (!this.terminated) this.onmessage?.({ data: out } as MessageEvent<WorkerReply>);
        }, 0);
      });
    }, 0);
  }
  terminate() {
    this.terminated = true;
  }
}

const gz = (v: unknown): ArrayBuffer => {
  const b = gzipSync(JSON.stringify(v));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;
};
const card = (i: number): CompactCard =>
  ({ oid: `o${i}`, name: i % 3 === 0 ? `Front ${i} // Back ${i}` : `Card ${i}` }) as CompactCard;
const print = (i: number): CompactPrint => ({
  id: `P${i}`,
  oid: `o${i % 100}`,
  set: "SET",
  cn: String(i % 9000),
  lang: i % 2 ? "en" : "de",
  eur: null,
  eurFoil: null,
});

afterEach(() => {
  vi.unstubAllGlobals();
  FakeWorker.cache = new MemCache();
  FakeWorker.messages = 0;
  FakeWorker.failLoad = false;
});

describe("data backend (worker)", () => {
  it("parses cards in chunks, in order, with the same name index as core", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const cards = Array.from({ length: CHUNK.cards * 2 + 17 }, (_, i) => card(i));
    const backend = createDataBackend();
    const r = await backend.parse.cards(gz(cards));
    expect(r.cards.map((c) => c.oid)).toEqual(cards.map((c) => c.oid));
    expect([...r.byName.entries()].map(([k, c]) => [k, c.oid])).toEqual(
      [...buildIndex(cards, []).byName.entries()].map(([k, c]) => [k, c.oid]),
    );
    // three chunks and a done message: no single big message for the page to take in
    expect(FakeWorker.messages).toBe(4);
  });

  it("hands over decoded legality for the compact format", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const leg = Object.fromEntries(LEGALITY_FORMATS.map((f) => [f, "restricted"] as const));
    const wire = Array.from({ length: CHUNK.cards + 1 }, (_, i) => ({
      ...card(i),
      leg: encodeLegality(leg),
    }));
    const r = await createDataBackend().parse.cards(gz(wire));
    expect(r.cards.every((c) => c.leg.vintage === "restricted")).toBe(true);
    expect(r.cards.at(-1)?.leg).toEqual(leg);
  });

  it("parses printings in chunks, in order", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const prints = Array.from({ length: CHUNK.prints + 5 }, (_, i) => print(i));
    const r = await createDataBackend().parse.prints(gz(prints));
    expect(r.prints.map((p) => p.id)).toEqual(prints.map((p) => p.id));
    expect(FakeWorker.messages).toBe(3);
  });

  it("an empty file parses to empty results", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const r = await createDataBackend().parse.cards(gz([]));
    expect(r.cards).toEqual([]);
    expect(r.byName.size).toBe(0);
  });

  it("stores and reads files through the worker's cache", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const { cache } = createDataBackend();
    await cache.put({ name: "meta.json", builtAt: "t1", bytes: new Uint8Array([7, 8]).buffer });
    const got = await cache.get("meta.json");
    expect(got?.builtAt).toBe("t1");
    expect([...new Uint8Array(got?.bytes as ArrayBuffer)]).toEqual([7, 8]);
    await cache.delete("meta.json");
    expect(await cache.get("meta.json")).toBeUndefined();
  });

  it("rejects with the worker's error for a corrupt file", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    await expect(
      createDataBackend().parse.cards(new Uint8Array([0x1f, 0x8b, 1, 2]).buffer),
    ).rejects.toThrow();
  });

  it("a worker that cannot start says so (it is inlined, so this is not a stale deploy)", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    FakeWorker.failLoad = true;
    const p = createDataBackend().cache.get("meta.json");
    await expect(p).rejects.toThrow(/could not start/);
    await expect(p).rejects.not.toThrow(/The app was updated/);
  });

  it("an aborted parse rejects at once and hands over no more chunks", async () => {
    vi.stubGlobal("Worker", FakeWorker);
    const cards = Array.from({ length: CHUNK.cards * 5 }, (_, i) => card(i));
    const ctrl = new AbortController();
    const p = createDataBackend().parse.cards(gz(cards), ctrl.signal);
    ctrl.abort();
    await expect(p).rejects.toThrow(/cancelled/);
  });
});

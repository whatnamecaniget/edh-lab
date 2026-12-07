import type { CompactCard, CompactPrint } from "@edh-lab/core";
import { loadChunk } from "../stale";
// Inlined (a Blob URL at runtime): starting the worker costs no network round trip, which on a cold
// visit was the slowest step before cached card data could be read (T-133).
import DataWorker from "./data.worker.ts?worker&inline";
import { NameIndexBuilder } from "./index-builder";
import type { CachedFile, FileCache, ParsedCards, ParsedPrints, Parser } from "./loader";
import type { FileKind, WorkerReply, WorkerRequest } from "./protocol";

/**
 * Items per message from the worker; each message is one task on the page. Sized so that taking one in
 * stays well under the 50 ms long-task mark on a 4x-throttled mobile CPU (measured ~15-25 ms).
 */
export const CHUNK: Record<FileKind, number> = { cards: 1000, prints: 3000 };

export interface DataBackend {
  cache: FileCache;
  parse: Parser;
  dispose(): void;
}

type Reply = Extract<WorkerReply, { kind: "chunk" }>;
type Pending = {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
  /** Takes each chunk as it arrives (in the same task), so nothing is left to do in one go at the end. */
  onChunk?: (msg: Reply) => void;
  finish?: () => unknown;
};
type WithoutId<T> = T extends unknown ? Omit<T, "id"> : never;
type Request = WithoutId<WorkerRequest>;

/**
 * Cache and parser backed by one Web Worker (data.worker.ts): IndexedDB, gunzip, JSON.parse and the
 * name keys run off the main thread; records come back in chunks and are indexed as they arrive.
 * Without Worker support everything runs in-thread.
 */
export function createDataBackend(): DataBackend {
  if (typeof Worker === "undefined") return inThread();
  let worker: Worker | null = null;
  let next = 0;
  const pending = new Map<number, Pending>();

  const failAll = (message: string) => {
    for (const p of pending.values()) p.reject(new Error(message));
    pending.clear();
    worker?.terminate();
    worker = null;
  };

  const start = (): Worker => {
    const w = new DataWorker();
    w.onmessage = (e: MessageEvent<WorkerReply>) => {
      const msg = e.data;
      const p = pending.get(msg.id);
      if (!p) return;
      if (msg.kind === "chunk") {
        p.onChunk?.(msg);
        return;
      }
      pending.delete(msg.id);
      if (msg.kind === "error") p.reject(new Error(msg.error));
      else p.resolve(p.finish ? p.finish() : msg.value);
    };
    w.onerror = (e) => failAll(e.message || "The card data worker could not start. Reload to try again.");
    return w;
  };

  const call = <T>(
    req: Request,
    transfer: Transferable[] = [],
    extra: Partial<Pending> = {},
    signal?: AbortSignal,
  ): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      if (signal?.aborted) return reject(new DOMException("Parse cancelled", "AbortError"));
      worker ??= start();
      const w = worker;
      const id = next++;
      pending.set(id, { resolve: resolve as (v: unknown) => void, reject, ...extra });
      signal?.addEventListener(
        "abort",
        () => {
          if (!pending.delete(id)) return;
          w.postMessage({ op: "cancel", target: id, id: next++ });
          reject(new DOMException("Parse cancelled", "AbortError"));
        },
        { once: true },
      );
      w.postMessage({ ...req, id }, transfer);
    });

  const cards = (bytes: ArrayBuffer, signal?: AbortSignal): Promise<ParsedCards> => {
    const all: CompactCard[] = [];
    const names = new NameIndexBuilder();
    return call<ParsedCards>(
      { op: "parse", kind: "cards", bytes, chunk: CHUNK.cards },
      [bytes],
      {
        onChunk: (m) => {
          const items = m.items as CompactCard[];
          for (const c of items) all.push(c);
          names.add(items, m.names);
        },
        finish: () => ({ cards: all, byName: names.finish() }),
      },
      signal,
    );
  };

  const prints = (bytes: ArrayBuffer, signal?: AbortSignal): Promise<ParsedPrints> => {
    const all: CompactPrint[] = [];
    return call<ParsedPrints>(
      { op: "parse", kind: "prints", bytes, chunk: CHUNK.prints },
      [bytes],
      {
        onChunk: (m) => {
          for (const p of m.items as CompactPrint[]) all.push(p);
        },
        finish: () => ({ prints: all }),
      },
      signal,
    );
  };

  return {
    cache: {
      get: (name) => call<CachedFile | undefined>({ op: "get", name }),
      put: (file) => call<void>({ op: "put", file }, [file.bytes]),
      delete: (name) => call<void>({ op: "delete", name }),
    },
    parse: { cards, prints },
    dispose: () => {
      worker?.terminate();
      worker = null;
    },
  };
}

function inThread(): DataBackend {
  const mods = () =>
    loadChunk(() => Promise.all([import("./cache"), import("./parse"), import("./index-builder")]));
  let cache: FileCache | null = null;
  const getCache = async (): Promise<FileCache> => {
    cache ??= new (await mods())[0].DexieFileCache();
    return cache;
  };
  return {
    cache: {
      get: async (name) => (await getCache()).get(name),
      put: async (file) => (await getCache()).put(file),
      delete: async (name) => (await getCache()).delete(name),
    },
    parse: {
      cards: async (bytes) => {
        const [, { parseFile }, { buildNameIndex, yieldToMain }] = await mods();
        const cards = await parseFile<CompactCard>(bytes);
        return { cards, byName: await buildNameIndex(cards, yieldToMain) };
      },
      prints: async (bytes) => ({ prints: await (await mods())[1].parseFile<CompactPrint>(bytes) }),
    },
    dispose: () => {},
  };
}

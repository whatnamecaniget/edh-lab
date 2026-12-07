import type { CompactCard } from "@edh-lab/core";
import { nameKeys, yieldToMain } from "./index-builder";
import type { FileCache } from "./loader";
import { parseCardsFile, parseFile } from "./parse";
import type { WorkerReply, WorkerRequest } from "./protocol";

export type Post = (msg: WorkerReply, transfer?: Transferable[]) => void;

/** Parses the page no longer wants (see the "cancel" request). */
const cancelled = new Set<number>();

/** What the data worker does with one request. Separate from data.worker.ts so tests can run it in-thread. */
export async function handleRequest(req: WorkerRequest, cache: FileCache, post: Post): Promise<void> {
  try {
    switch (req.op) {
      case "get": {
        const file = await cache.get(req.name);
        post({ id: req.id, kind: "done", value: file }, file ? [file.bytes] : []);
        return;
      }
      case "put":
        await cache.put(req.file);
        post({ id: req.id, kind: "done" });
        return;
      case "delete":
        await cache.delete(req.name);
        post({ id: req.id, kind: "done" });
        return;
      case "cancel":
        cancelled.add(req.target);
        return;
      case "parse": {
        const read = req.kind === "cards" ? parseCardsFile : parseFile<unknown>;
        const items: unknown[] = await read(req.bytes);
        for (let i = 0; i < items.length; i += req.chunk) {
          // Let a cancel request in between chunks; stop sending once the page no longer wants them.
          if (i > 0) await yieldToMain();
          if (cancelled.delete(req.id)) return;
          const slice = items.slice(i, i + req.chunk);
          const names = req.kind === "cards" ? nameKeys(slice as CompactCard[]) : undefined;
          post({ id: req.id, kind: "chunk", items: slice, names });
        }
        post({ id: req.id, kind: "done" });
        return;
      }
    }
  } catch (err) {
    post({ id: req.id, kind: "error", error: err instanceof Error ? err.message : String(err) });
  }
}

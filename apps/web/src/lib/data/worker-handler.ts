import type { CompactCard } from "@edh-lab/core";
import { nameKeys } from "./index-builder";
import type { FileCache } from "./loader";
import { parseFile } from "./parse";
import type { WorkerReply, WorkerRequest } from "./protocol";

export type Post = (msg: WorkerReply, transfer?: Transferable[]) => void;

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
      case "parse": {
        const items = await parseFile<unknown>(req.bytes);
        for (let i = 0; i < items.length; i += req.chunk) {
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

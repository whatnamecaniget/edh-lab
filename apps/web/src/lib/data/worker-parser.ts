import { loadChunk, staleMessage } from "../stale";
import type { Parser } from "./loader";
import type { Parsed } from "./parse";

/** Parse in a Web Worker so the UI thread stays free; falls back to in-thread parsing without Worker. */
export function createWorkerParser(): Parser {
  return async (files) => {
    if (typeof Worker === "undefined") return (await loadChunk(() => import("./parse"))).parseFiles(files);
    const worker = new Worker(new URL("./parse.worker.ts", import.meta.url), { type: "module" });
    try {
      return await new Promise<Parsed>((resolve, reject) => {
        worker.onmessage = (e: MessageEvent<{ ok: boolean; value?: Parsed; error?: string }>) =>
          e.data.ok && e.data.value
            ? resolve(e.data.value)
            : reject(new Error(e.data.error ?? "Worker failed"));
        worker.onerror = (e) => reject(new Error(staleMessage(e.message)));
        worker.postMessage(files);
      });
    } finally {
      worker.terminate();
    }
  };
}

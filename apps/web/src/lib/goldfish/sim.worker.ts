/// <reference lib="webworker" />
import { type DeckCache, handleBatch } from "./batch";
import type { WorkerRequest } from "./protocol";

let cache: DeckCache | null = null;

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const r = handleBatch(cache, e.data);
  cache = r.cache;
  self.postMessage(r.response);
};

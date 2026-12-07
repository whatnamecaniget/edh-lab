import { DexieFileCache } from "./cache";
import type { WorkerRequest } from "./protocol";
import { handleRequest } from "./worker-handler";

// IndexedDB reads/writes of the multi-MB files, gunzip, JSON.parse and the name keys all happen here,
// off the page's main thread.
const cache = new DexieFileCache();

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  void handleRequest(e.data, cache, (msg, transfer = []) => self.postMessage(msg, { transfer }));
};

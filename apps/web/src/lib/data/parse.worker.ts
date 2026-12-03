import { parseFiles } from "./parse";

self.onmessage = async (e: MessageEvent<{ cards: ArrayBuffer; prints: ArrayBuffer }>) => {
  try {
    self.postMessage({ ok: true, value: await parseFiles(e.data) });
  } catch (err) {
    self.postMessage({ ok: false, error: err instanceof Error ? err.message : String(err) });
  }
};

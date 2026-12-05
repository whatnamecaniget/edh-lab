/// <reference lib="webworker" />
import { type CompiledDeck, runBatch } from "@edh-lab/core";
import type { WorkerRequest, WorkerResponse } from "./protocol";

let cached: { runId: number; deck: CompiledDeck } | null = null;

self.onmessage = (e: MessageEvent<WorkerRequest>) => {
  const m = e.data;
  const reply = (r: WorkerResponse) => self.postMessage(r);
  try {
    if (m.deck) cached = { runId: m.runId, deck: m.deck };
    if (!cached || cached.runId !== m.runId) throw new Error("deck not loaded for this run");
    const t0 = performance.now();
    const acc = runBatch(cached.deck, m.opts, m.batchIndex, m.games);
    reply({ type: "done", runId: m.runId, batchIndex: m.batchIndex, acc, ms: performance.now() - t0 });
  } catch (err) {
    reply({
      type: "error",
      runId: m.runId,
      batchIndex: m.batchIndex,
      message: err instanceof Error ? err.message : String(err),
    });
  }
};

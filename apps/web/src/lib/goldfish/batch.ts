import { type CompiledDeck, runBatch } from "@edh-lab/core";
import type { WorkerRequest, WorkerResponse } from "./protocol";

/** The deck a worker holds for the run it is serving. */
export interface DeckCache {
  runId: number;
  deck: CompiledDeck;
}

/**
 * Plays one batch request. The single handler behind both the Web Worker (`sim.worker.ts`) and the same-thread
 * fallback (`InlineWorker` in `runner.ts`). A request that carries the deck replaces the cache; one without it
 * needs a cache of the same run. Never throws: a failure comes back as an `error` response.
 */
export function handleBatch(
  cache: DeckCache | null,
  m: WorkerRequest,
): { response: WorkerResponse; cache: DeckCache | null } {
  const next = m.deck ? { runId: m.runId, deck: m.deck } : cache;
  try {
    if (!next || next.runId !== m.runId) throw new Error("deck not loaded for this run");
    const t0 = performance.now();
    const acc = runBatch(next.deck, m.opts, m.batchIndex, m.games, m.policy);
    const ms = performance.now() - t0;
    return { response: { type: "done", runId: m.runId, batchIndex: m.batchIndex, acc, ms }, cache: next };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { response: { type: "error", runId: m.runId, batchIndex: m.batchIndex, message }, cache: next };
  }
}
